import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncTenkoDay } from "@/lib/sync/tenko";
import { syncDtcDay } from "@/lib/sync/dtc";
import { recomputeAttendanceDay } from "@/lib/attendance/compute";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

// Manual trigger for now: POST /api/sync?date=2026-12-15 (defaults to
// today). Pulls TENKO + DTC for that date, then recomputes AttendanceDay
// for every employee. This is the body a Vercel Cron job will call once
// one is wired up — see prisma/schema.prisma's SyncState for where the
// "last run" bookkeeping already lives.
export async function POST(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date") ?? todayISO();

  try {
    const [tenko, dtc] = await Promise.all([syncTenkoDay(date), syncDtcDay(date)]);

    const employees = await prisma.employee.findMany({ where: { active: true } });
    for (const e of employees) {
      await recomputeAttendanceDay(e.id, e.id, e.nationalId, new Date(`${date}T00:00:00`));
    }

    return NextResponse.json({ ok: true, date, tenko, dtc, employeesRecomputed: employees.length });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
