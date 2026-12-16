import type { GpsDriverSession } from "@prisma/client";

export type AlcoholScan = { checkinAt: Date; alcState: number; alcoholValue: number };
export type DrivingSession = Pick<GpsDriverSession, "startTime" | "endTime" | "truckLicense" | "truckName">;

const RETRY_MERGE_MS = 60 * 60 * 1000; // 1 hour — agreed clustering window
const MAX_TOUCHPOINTS_PER_DAY = 5;
// Collapses a day's raw alcohol-test blows into "touchpoints": consecutive
// scans less than an hour apart count as one real attempt (retries), per
// the retry window we agreed on. Returns touchpoints sorted by time.
function clusterAlcoholTests(tests: AlcoholScan[]): AlcoholScan[][] {
  const sorted = [...tests].sort((a, b) => a.checkinAt.getTime() - b.checkinAt.getTime());
  const clusters: AlcoholScan[][] = [];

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
  status: "COMPLETE" | "IN_PROGRESS" | "NEEDS_REVIEW" | "ABSENT";
  checkInAt: Date | null;
  checkOutAt: Date | null;
  drivingMinutes: number;
  vehiclesUsed: string[];
  flagReason: string | null;
  gpsFirstStart: Date | null;
  gpsLastEnd: Date | null;
};

export function getAttendanceMinutes(day: ComputedDay | undefined): number | null {
  if (day?.status !== "COMPLETE" || !day.checkInAt || !day.checkOutAt || day.checkOutAt < day.checkInAt) return null;
  return Math.floor(+day.checkOutAt / 60_000) - Math.floor(+day.checkInAt / 60_000);
}

// The core join: TENKO touchpoints decide check-in/check-out, DTC driver
// sessions decide how much driving happened and in which vehicles.
export function computeAttendanceDay(
  tests: AlcoholScan[],
  sessions: DrivingSession[],
  isToday: boolean,
): ComputedDay {
  const clusters = clusterAlcoholTests(tests);
  const drivingMinutes = sessions.reduce(
    (sum, s) => sum + Math.round((s.endTime.getTime() - s.startTime.getTime()) / 60000),
    0,
  );
  const vehiclesUsed = Array.from(new Set(sessions.map((s) => s.truckLicense || s.truckName)));
  const gpsFirstStart = sessions.length
    ? sessions.reduce((min, s) => (s.startTime < min ? s.startTime : min), sessions[0].startTime)
    : null;
  const gpsLastEnd = sessions.length
    ? sessions.reduce((max, s) => (s.endTime > max ? s.endTime : max), sessions[0].endTime)
    : null;
  const gps = { gpsFirstStart, gpsLastEnd };

  if (clusters.length === 0 && sessions.length === 0) {
    return { status: "ABSENT", checkInAt: null, checkOutAt: null, drivingMinutes: 0, vehiclesUsed: [], flagReason: null, ...gps };
  }

  if (clusters.length > MAX_TOUCHPOINTS_PER_DAY) {
    return {
      status: "NEEDS_REVIEW",
      checkInAt: clusters[0][0].checkinAt,
      checkOutAt: clusters[clusters.length - 1][0].checkinAt,
      drivingMinutes,
      vehiclesUsed,
      flagReason: `${clusters.length} alcohol-test touchpoints logged (threshold is ${MAX_TOUCHPOINTS_PER_DAY}/day) — needs manual review.`,
      ...gps,
    };
  }

  if (clusters.length === 1) {
    const checkIn = clusters[0][0].checkinAt;
    if (isToday) {
      return { status: "IN_PROGRESS", checkInAt: checkIn, checkOutAt: null, drivingMinutes, vehiclesUsed, flagReason: null, ...gps };
    }
    return {
      status: "NEEDS_REVIEW",
      checkInAt: checkIn,
      checkOutAt: null,
      drivingMinutes,
      vehiclesUsed,
      flagReason: "Only one alcohol-test touchpoint this day — missing a check-in or check-out scan.",
      ...gps,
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
        ...gps,
      };
    }

    return { status: "COMPLETE", checkInAt, checkOutAt, drivingMinutes, vehiclesUsed, flagReason: null, ...gps };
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
      ...gps,
    };
  }

  return {
    status: "NEEDS_REVIEW",
    checkInAt: clusters[0][0].checkinAt,
    checkOutAt: clusters[clusters.length - 1][0].checkinAt,
    drivingMinutes,
    vehiclesUsed,
    flagReason: `${clusters.length} touchpoints logged — needs manual review.`,
    ...gps,
  };
}
