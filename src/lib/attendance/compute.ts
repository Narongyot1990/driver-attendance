import { prisma } from "@/lib/prisma";
import type { AlcoholTest, GpsDriverSession } from "@prisma/client";
import { toDateStr, bangkokDayRange } from "@/lib/date";

const RETRY_MERGE_MS = 60 * 60 * 1000; // 1 hour — agreed clustering window
const MAX_TOUCHPOINTS_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

// `date` can be any instant — what matters is which Bangkok calendar day
// it falls on. Never use server-local setHours/getDate here: Thailand has
// no DST, so this is always exactly a 24h window.
function dayRange(date: Date) {
  return bangkokDayRange(toDateStr(date));
}

// Collapses a day's raw alcohol-test blows into "touchpoints": consecutive
// scans less than an hour apart count as one real attempt (retries), per
// the retry window we agreed on. Returns touchpoints sorted by time.
function clusterAlcoholTests(tests: AlcoholTest[]): AlcoholTest[][] {
  const sorted = [...tests].sort((a, b) => a.checkinAt.getTime() - b.checkinAt.getTime());
  const clusters: AlcoholTest[][] = [];

  for (const t of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && t.checkinAt.getTime() - last[last.length - 1].checkinAt.getTime() <= RETRY_MERGE_MS) {
      last.push(t);
    } else {
      clusters.push([t]);
    }
  }

  return clusters;
}

export type ComputedDay = {
  status: "COMPLETE" | "IN_PROGRESS" | "NEEDS_REVIEW" | "ABSENT" | "DAY_OFF";
  checkInAt: Date | null;
  checkOutAt: Date | null;
  drivingMinutes: number;
  vehiclesUsed: string[];
  flagReason: string | null;
};

// The core join: TENKO touchpoints decide check-in/check-out, DTC driver
// sessions decide how much driving happened and in which vehicles.
export function computeAttendanceDay(
  tests: AlcoholTest[],
  sessions: GpsDriverSession[],
  isToday: boolean,
): ComputedDay {
  const clusters = clusterAlcoholTests(tests);
  const drivingMinutes = sessions.reduce(
    (sum, s) => sum + Math.round((s.endTime.getTime() - s.startTime.getTime()) / 60000),
    0,
  );
  const vehiclesUsed = Array.from(new Set(sessions.map((s) => s.truckLicense || s.truckName)));

  if (clusters.length === 0 && sessions.length === 0) {
    return { status: "ABSENT", checkInAt: null, checkOutAt: null, drivingMinutes: 0, vehiclesUsed: [], flagReason: null };
  }

  if (clusters.length > MAX_TOUCHPOINTS_PER_DAY) {
    return {
      status: "NEEDS_REVIEW",
      checkInAt: clusters[0][0].checkinAt,
      checkOutAt: clusters[clusters.length - 1][0].checkinAt,
      drivingMinutes,
      vehiclesUsed,
      flagReason: `${clusters.length} alcohol-test touchpoints logged (threshold is ${MAX_TOUCHPOINTS_PER_DAY}/day) — needs manual review.`,
    };
  }

  if (clusters.length === 1) {
    const checkIn = clusters[0][0].checkinAt;
    if (isToday) {
      return { status: "IN_PROGRESS", checkInAt: checkIn, checkOutAt: null, drivingMinutes, vehiclesUsed, flagReason: null };
    }
    return {
      status: "NEEDS_REVIEW",
      checkInAt: checkIn,
      checkOutAt: null,
      drivingMinutes,
      vehiclesUsed,
      flagReason: "Only one alcohol-test touchpoint this day — missing a check-in or check-out scan.",
    };
  }

  if (clusters.length === 2) {
    const checkInAt = clusters[0][0].checkinAt;
    const checkOutAt = clusters[1][0].checkinAt;

    // Cross-check: driving that happened with no alcohol-test touchpoint
    // nearby (more than an hour before check-in or after check-out) means
    // someone drove without a logged test around it.
    const outsideWindow = sessions.some(
      (s) => s.startTime.getTime() < checkInAt.getTime() - RETRY_MERGE_MS || s.startTime.getTime() > checkOutAt.getTime() + RETRY_MERGE_MS,
    );
    if (outsideWindow) {
      return {
        status: "NEEDS_REVIEW",
        checkInAt,
        checkOutAt,
        drivingMinutes,
        vehiclesUsed,
        flagReason: "Driving detected outside the check-in/check-out window — confirm who was driving.",
      };
    }

    return { status: "COMPLETE", checkInAt, checkOutAt, drivingMinutes, vehiclesUsed, flagReason: null };
  }

  // 0 alcohol clusters but driving happened, or some other odd shape.
  if (clusters.length === 0) {
    return {
      status: "NEEDS_REVIEW",
      checkInAt: null,
      checkOutAt: null,
      drivingMinutes,
      vehiclesUsed,
      flagReason: "Driving detected with no alcohol-test record at all this day.",
    };
  }

  return {
    status: "NEEDS_REVIEW",
    checkInAt: clusters[0][0].checkinAt,
    checkOutAt: clusters[clusters.length - 1][0].checkinAt,
    drivingMinutes,
    vehiclesUsed,
    flagReason: `${clusters.length} touchpoints logged — needs manual review.`,
  };
}

function isSameCalendarDay(a: Date, b: Date) {
  return toDateStr(a) === toDateStr(b);
}

async function upsertComputedDay(employeeId: string, date: Date, computed: ComputedDay) {
  await prisma.attendanceDay.upsert({
    where: { employeeId_date: { employeeId, date } },
    update: {
      status: computed.status,
      checkInAt: computed.checkInAt,
      checkInSource: computed.checkInAt ? "TENKO" : null,
      checkOutAt: computed.checkOutAt,
      checkOutSource: computed.checkOutAt ? "TENKO" : null,
      drivingMinutes: computed.drivingMinutes,
      vehiclesUsed: computed.vehiclesUsed,
      flagReason: computed.flagReason,
      computedAt: new Date(),
    },
    create: {
      employeeId,
      date,
      status: computed.status,
      checkInAt: computed.checkInAt,
      checkInSource: computed.checkInAt ? "TENKO" : null,
      checkOutAt: computed.checkOutAt,
      checkOutSource: computed.checkOutAt ? "TENKO" : null,
      drivingMinutes: computed.drivingMinutes,
      vehiclesUsed: computed.vehiclesUsed,
      flagReason: computed.flagReason,
    },
  });
}

// Recomputes and upserts AttendanceDay for one employee on one date, from
// whatever AlcoholTest / GpsDriverSession rows are already in the DB.
export async function recomputeAttendanceDay(employeeId: string, employeeCode: string, nationalId: string | null, date: Date) {
  const { start, end } = dayRange(date);
  const isToday = isSameCalendarDay(start, new Date());

  const [tests, sessions] = await Promise.all([
    prisma.alcoholTest.findMany({ where: { employeeCode, checkinAt: { gte: start, lt: end } } }),
    nationalId
      ? prisma.gpsDriverSession.findMany({ where: { driverPersonalCard: nationalId, startTime: { gte: start, lt: end } } })
      : Promise.resolve([] as GpsDriverSession[]),
  ]);

  await upsertComputedDay(employeeId, start, computeAttendanceDay(tests, sessions, isToday));
}

// Same result as calling recomputeAttendanceDay once per day in
// [startDate, endDate], but only 2 reads total instead of 2-per-day —
// this is what the sync route uses for a month-wide backfill.
export async function recomputeAttendanceRange(
  employeeId: string,
  employeeCode: string,
  nationalId: string | null,
  startDate: Date,
  endDate: Date,
) {
  const { start: rangeStart } = dayRange(startDate);
  const { end: rangeEnd } = dayRange(endDate);
  const today = new Date();

  const [allTests, allSessions] = await Promise.all([
    prisma.alcoholTest.findMany({ where: { employeeCode, checkinAt: { gte: rangeStart, lt: rangeEnd } } }),
    nationalId
      ? prisma.gpsDriverSession.findMany({ where: { driverPersonalCard: nationalId, startTime: { gte: rangeStart, lt: rangeEnd } } })
      : Promise.resolve([] as GpsDriverSession[]),
  ]);

  for (let dayMs = rangeStart.getTime(); dayMs < rangeEnd.getTime(); dayMs += DAY_MS) {
    const start = new Date(dayMs);
    const end = new Date(dayMs + DAY_MS);
    const tests = allTests.filter((t) => t.checkinAt >= start && t.checkinAt < end);
    const sessions = allSessions.filter((s) => s.startTime >= start && s.startTime < end);
    const computed = computeAttendanceDay(tests, sessions, isSameCalendarDay(start, today));
    await upsertComputedDay(employeeId, start, computed);
  }
}
