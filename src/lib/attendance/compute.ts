import type { GpsDriverSession } from "@prisma/client";
import { toDateStr } from "@/lib/date";
import { inferShiftType, type ShiftType } from "./shift";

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
  dtcTotalMinutes: number | null;
  vehiclesUsed: string[];
  flagReason: string | null;
  gpsFirstStart: Date | null;
  // Raw-evidence fields (before clustering/pairing) — for the "Alcohol Test
  // Overview"-style columns that show what the source actually reported,
  // separate from the inferred check-in/out.
  testsCount: number;
  rawFirstAt: Date | null;
  rawLastAt: Date | null;
  dtcSessionsCount: number;
  dtcDayBlocks: number;
  dtcNightBlocks: number;
  dtcUnknownBlocks: number;
  dtcTendency: ShiftType | null;
  startGapMinutes: number | null;
  // Set only when the day has exactly one alcohol-test touchpoint: which
  // side of the shift is missing, inferred from whether driving happened
  // before or after that single touchpoint.
  missingPreTest: boolean;
  missingPostTest: boolean;
};

export function getAttendanceMinutes(day: ComputedDay | undefined): number | null {
  if (day?.status !== "COMPLETE" || !day.checkInAt || !day.checkOutAt || day.checkOutAt < day.checkInAt) return null;
  return Math.floor(+day.checkOutAt / 60_000) - Math.floor(+day.checkInAt / 60_000);
}

export function getDtcEndGapMinutes(lastTenkoAt: Date | null, lastDtcEndAt: Date | null): number | null {
  if (!lastTenkoAt || !lastDtcEndAt || lastTenkoAt < lastDtcEndAt || toDateStr(lastTenkoAt) !== toDateStr(lastDtcEndAt)) return null;
  return (+lastTenkoAt - +lastDtcEndAt) / 60_000;
}

type DtcSessionTimes = Pick<DrivingSession, "startTime" | "endTime">;

export function isValidDtcSession({ startTime, endTime }: DtcSessionTimes) {
  return Number.isFinite(+startTime) && Number.isFinite(+endTime) && endTime > startTime;
}

export function summarizeDtcSessions(sessions: DtcSessionTimes[]) {
  const valid = sessions
    .filter(isValidDtcSession)
    .sort((left, right) => +left.startTime - +right.startTime);
  const first = valid[0];

  // DTC "tendency": the same soft Day/Night/Unknown start-time heuristic
  // used for TENKO shift inference, applied to each session's start time
  // and tallied — a pattern reading, never a confirmed schedule.
  let dtcDayBlocks = 0, dtcNightBlocks = 0, dtcUnknownBlocks = 0;
  for (const session of valid) {
    const type = inferShiftType(session.startTime);
    if (type === "DAY") dtcDayBlocks++;
    else if (type === "NIGHT") dtcNightBlocks++;
    else dtcUnknownBlocks++;
  }
  const dtcTendency: ShiftType | null = valid.length === 0 ? null
    : dtcDayBlocks > dtcNightBlocks && dtcDayBlocks > dtcUnknownBlocks ? "DAY"
    : dtcNightBlocks > dtcDayBlocks && dtcNightBlocks > dtcUnknownBlocks ? "NIGHT"
    : "UNKNOWN";

  if (!first) return { gpsFirstStart: null, dtcTotalMinutes: null, dtcSessionsCount: 0, dtcDayBlocks, dtcNightBlocks, dtcUnknownBlocks, dtcTendency };

  let start = first.startTime;
  let end = first.endTime;
  let durationMs = 0;
  for (const session of valid.slice(1)) {
    if (session.startTime > end) {
      durationMs += +end - +start;
      start = session.startTime;
      end = session.endTime;
    } else if (session.endTime > end) {
      end = session.endTime;
    }
  }
  return {
    gpsFirstStart: first.startTime,
    dtcTotalMinutes: (durationMs + (+end - +start)) / 60_000,
    dtcSessionsCount: valid.length,
    dtcDayBlocks, dtcNightBlocks, dtcUnknownBlocks, dtcTendency,
  };
}

// The core join: TENKO touchpoints decide check-in/check-out, DTC driver
// sessions decide how much driving happened and in which vehicles.
export function computeAttendanceDay(
  tests: AlcoholScan[],
  sessions: DrivingSession[],
  isToday: boolean,
): ComputedDay {
  const clusters = clusterAlcoholTests(tests);
  const vehiclesUsed = Array.from(new Set(sessions.map((s) => s.truckLicense || s.truckName)));
  const gps = summarizeDtcSessions(sessions);
  const rawTimes = tests.map((t) => t.checkinAt).sort((a, b) => +a - +b);
  const raw = {
    testsCount: tests.length,
    rawFirstAt: rawTimes[0] ?? null,
    rawLastAt: rawTimes.at(-1) ?? null,
  };

  function startGap(checkInAt: Date | null) {
    if (!checkInAt || !gps.gpsFirstStart || toDateStr(checkInAt) !== toDateStr(gps.gpsFirstStart)) return null;
    return (+gps.gpsFirstStart - +checkInAt) / 60_000;
  }

  if (clusters.length === 0 && sessions.length === 0) {
    return {
      status: "ABSENT", checkInAt: null, checkOutAt: null, vehiclesUsed: [], flagReason: null,
      missingPreTest: false, missingPostTest: false, startGapMinutes: null, ...raw, ...gps,
    };
  }

  if (clusters.length > MAX_TOUCHPOINTS_PER_DAY) {
    return {
      status: "NEEDS_REVIEW",
      checkInAt: clusters[0][0].checkinAt,
      checkOutAt: clusters[clusters.length - 1][0].checkinAt,
      vehiclesUsed,
      flagReason: `${clusters.length} alcohol-test touchpoints logged (threshold is ${MAX_TOUCHPOINTS_PER_DAY}/day) — needs manual review.`,
      missingPreTest: false, missingPostTest: false, startGapMinutes: null, ...raw, ...gps,
    };
  }

  if (clusters.length === 1) {
    const checkIn = clusters[0][0].checkinAt;
    // A single touchpoint with driving activity after it is a check-in
    // missing its check-out; driving before it (and none after) is a
    // check-out missing its check-in. No driving either side is left
    // ambiguous (default to "missing post-test", the far more common
    // real-world case: a crew forgets to blow out at end of shift).
    const drivingAfter = sessions.some((s) => s.startTime > checkIn);
    const drivingBefore = sessions.some((s) => s.endTime < checkIn);
    const missingPreTest = drivingBefore && !drivingAfter;
    const missingPostTest = !missingPreTest;
    if (isToday) {
      return {
        status: "IN_PROGRESS", checkInAt: checkIn, checkOutAt: null, vehiclesUsed, flagReason: null,
        missingPreTest: false, missingPostTest: false, startGapMinutes: startGap(checkIn), ...raw, ...gps,
      };
    }
    return {
      status: "NEEDS_REVIEW",
      checkInAt: checkIn,
      checkOutAt: null,
      vehiclesUsed,
      flagReason: "Only one alcohol-test touchpoint this day — missing a check-in or check-out scan.",
      missingPreTest, missingPostTest, startGapMinutes: startGap(checkIn), ...raw, ...gps,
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
        vehiclesUsed,
        flagReason: "Driving detected outside the check-in/check-out window — confirm who was driving.",
        missingPreTest: false, missingPostTest: false, startGapMinutes: startGap(checkInAt), ...raw, ...gps,
      };
    }

    return {
      status: "COMPLETE", checkInAt, checkOutAt, vehiclesUsed, flagReason: null,
      missingPreTest: false, missingPostTest: false, startGapMinutes: startGap(checkInAt), ...raw, ...gps,
    };
  }

  // 0 alcohol clusters but driving happened, or some other odd shape.
  if (clusters.length === 0) {
    return {
      status: "NEEDS_REVIEW",
      checkInAt: null,
      checkOutAt: null,
      vehiclesUsed,
      flagReason: "Driving detected with no alcohol-test record at all this day.",
      missingPreTest: true, missingPostTest: true, startGapMinutes: null, ...raw, ...gps,
    };
  }

  return {
    status: "NEEDS_REVIEW",
    checkInAt: clusters[0][0].checkinAt,
    checkOutAt: clusters[clusters.length - 1][0].checkinAt,
    vehiclesUsed,
    flagReason: `${clusters.length} touchpoints logged — needs manual review.`,
    missingPreTest: false, missingPostTest: false, startGapMinutes: startGap(clusters[0][0].checkinAt), ...raw, ...gps,
  };
}
