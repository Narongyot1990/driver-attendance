import { NextRequest, NextResponse } from "next/server";
import { syncDtcRange } from "@/lib/sync/dtc";
import { bangkokMidnight, toDateStr, todayBangkok } from "@/lib/date";

// Vercel hard-caps a serverless function's run time per plan (Hobby: 60s,
// regardless of this setting). DTC's own pacing (~21s/day, see
// lib/sync/dtc.ts) means this route can only safely cover a couple of
// days per call. For a real historical backfill (a month, say), run
// `scripts/backfill.ts` locally instead — it talks to the same DB and
// APIs directly, with no HTTP request/response time limit in the way.
export const maxDuration = 60;
const MAX_DAYS_PER_CALL = 2;

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = bangkokMidnight(value);
  return Number.isFinite(+day) && toDateStr(day) === value;
}

// Manual trigger for DTC. Attendance reads TENKO directly.
//   POST /api/sync                                  -> just today
//   POST /api/sync?date=2026-12-15                  -> just that day
//   POST /api/sync?start=2026-12-14&end=2026-12-15   -> a short range
// Capped at MAX_DAYS_PER_CALL days — this is what a Vercel Cron job will
// call daily once one is wired up (see SyncState in prisma/schema.prisma
// for the "last run" bookkeeping already in place for that).
export async function POST(req: NextRequest) {
  const single = req.nextUrl.searchParams.get("date");
  const today = todayBangkok();
  const rawStart = req.nextUrl.searchParams.get("start") ?? single ?? today;
  const rawEnd = req.nextUrl.searchParams.get("end") ?? single ?? today;
  if (!isDate(rawStart) || !isDate(rawEnd) || rawStart > rawEnd) {
    return NextResponse.json({ ok: false, error: "Expected a valid date or an ascending date range (YYYY-MM-DD)." }, { status: 400 });
  }

  const start = bangkokMidnight(rawStart);
  const requestedEnd = bangkokMidnight(rawEnd);
  const cappedEnd = new Date(start);
  cappedEnd.setUTCDate(cappedEnd.getUTCDate() + (MAX_DAYS_PER_CALL - 1));
  const end = requestedEnd < cappedEnd ? requestedEnd : cappedEnd;

  const startDate = toDateStr(start);
  const endDate = toDateStr(end);
  const truncated = end < requestedEnd;

  try {
    const dtc = await syncDtcRange(startDate, endDate);

    return NextResponse.json({
      ok: true,
      startDate,
      endDate,
      dtc,
      ...(truncated && {
        note: `Requested up to ${rawEnd}, but one call only processes ${MAX_DAYS_PER_CALL} day(s) (DTC is too slow for a wide multi-day, multi-driver range in one request — see lib/sync/dtc.ts). Call again with start=${(() => {
          const next = new Date(end);
          next.setUTCDate(next.getUTCDate() + 1);
          return toDateStr(next);
        })()} to continue, or run scripts/backfill.ts locally for a full historical range.`,
      }),
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
