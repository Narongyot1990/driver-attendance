import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncTenkoRange } from "@/lib/sync/tenko";
import { syncDtcRange } from "@/lib/sync/dtc";
import { recomputeAttendanceRange } from "@/lib/attendance/compute";
import { toDateStr } from "@/lib/date";

// Vercel hard-caps a serverless function's run time per plan (Hobby: 60s,
// regardless of this setting). DTC's own pacing (~21s/day, see
// lib/sync/dtc.ts) means this route can only safely cover a couple of
// days per call. For a real historical backfill (a month, say), run
// `scripts/backfill.ts` locally instead — it talks to the same DB and
// APIs directly, with no HTTP request/response time limit in the way.
export const maxDuration = 60;
const MAX_DAYS_PER_CALL = 2;

function todayISO() {
  return toDateStr(new Date());
}

async function runWithConcurrency<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

// Manual trigger for now:
//   POST /api/sync                                  -> just today
//   POST /api/sync?date=2026-12-15                  -> just that day
//   POST /api/sync?start=2026-12-14&end=2026-12-15   -> a short range
// Capped at MAX_DAYS_PER_CALL days — this is what a Vercel Cron job will
// call daily once one is wired up (see SyncState in prisma/schema.prisma
// for the "last run" bookkeeping already in place for that).
export async function POST(req: NextRequest) {
  const single = req.nextUrl.searchParams.get("date");
  const rawStart = req.nextUrl.searchParams.get("start") ?? single ?? todayISO();
  const rawEnd = req.nextUrl.searchParams.get("end") ?? single ?? todayISO();

  const start = new Date(`${rawStart}T00:00:00`);
  const requestedEnd = new Date(`${rawEnd}T00:00:00`);
  const cappedEnd = new Date(start);
  cappedEnd.setDate(cappedEnd.getDate() + (MAX_DAYS_PER_CALL - 1));
  const end = requestedEnd < cappedEnd ? requestedEnd : cappedEnd;

  const startDate = toDateStr(start);
  const endDate = toDateStr(end);
  const truncated = end < requestedEnd;

  try {
    const [tenko, dtc] = await Promise.all([syncTenkoRange(startDate, endDate), syncDtcRange(startDate, endDate)]);

    const employees = await prisma.employee.findMany({ where: { active: true } });
    await runWithConcurrency(
      employees.map((e) => () => recomputeAttendanceRange(e.id, e.id, e.nationalId, start, end)),
      5,
    );

    return NextResponse.json({
      ok: true,
      startDate,
      endDate,
      tenko,
      dtc,
      employeesRecomputed: employees.length,
      ...(truncated && {
        note: `Requested up to ${rawEnd}, but one call only processes ${MAX_DAYS_PER_CALL} day(s) (DTC is too slow for a wide multi-day, multi-driver range in one request — see lib/sync/dtc.ts). Call again with start=${(() => {
          const next = new Date(end);
          next.setDate(next.getDate() + 1);
          return toDateStr(next);
        })()} to continue, or run scripts/backfill.ts locally for a full historical range.`,
      }),
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
