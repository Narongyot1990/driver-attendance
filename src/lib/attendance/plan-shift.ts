import { bangkokMidnight } from "@/lib/date";
import { shiftAttendanceDate } from "./month";
import { isValidDtcSession, type AlcoholScan, type DrivingSession } from "./compute";
import { isShiftPlanCode, type ShiftPlanCode } from "@/lib/shift-planner";

// Anchors each planned Day/Night shift to its own nominal clock window
// (07:00-19:00 / 19:00-07:00+1, per Operations) and matches the closest
// TENKO touchpoints to it, instead of grouping evidence by the calendar
// date it happened to land on. This is what actually resolves night
// shifts correctly: a touchpoint near midnight no longer gets stuck
// attributed to "whichever day its timestamp falls on" — it's matched to
// whichever planned shift's window it's actually closest to.
const RETRY_MERGE_MS = 60 * 60 * 1000; // same retry-collapse window as the rest of the app
const MATCH_TOLERANCE_MS = 2 * 3600 * 1000; // how early/late a test may still count for its shift

export type PlannedShiftMatch = {
  date: string; // the plan's own date — the operational work date for this shift
  code: ShiftPlanCode;
  preTestAt: Date | null;
  postTestAt: Date | null;
  dtcTotalMinutes: number | null;
  dtcSessionsCount: number;
  missingPreTest: boolean;
  missingPostTest: boolean;
};

function clusterTouchpoints(tests: AlcoholScan[]): AlcoholScan[] {
  const sorted = [...tests].sort((a, b) => +a.checkinAt - +b.checkinAt);
  const clusters: AlcoholScan[][] = [];
  for (const t of sorted) {
    const last = clusters.at(-1);
    if (last && +t.checkinAt - +last.at(-1)!.checkinAt <= RETRY_MERGE_MS) last.push(t);
    else clusters.push([t]);
  }
  return clusters.map((c) => c[0]); // the first blow of each retry cluster
}

function nominalWindow(date: string, code: ShiftPlanCode): { start: Date; end: Date } | null {
  const dayStart = +bangkokMidnight(date);
  if (code === "DS") return { start: new Date(dayStart + 7 * 3600_000), end: new Date(dayStart + 19 * 3600_000) };
  if (code === "NS") return { start: new Date(dayStart + 19 * 3600_000), end: new Date(+bangkokMidnight(shiftAttendanceDate(date, 1)) + 7 * 3600_000) };
  return null; // OFF / leave codes have no shift window to anchor to
}

// One pass over the month's plan, earliest date first, so a touchpoint is
// never claimed by a later shift before an earlier one gets to consider it.
export function matchPlannedShifts(
  plan: Record<string, string>, // "YYYY-MM-DD" -> code, as stored (not yet validated)
  tests: AlcoholScan[],
  sessions: DrivingSession[],
): Map<string, PlannedShiftMatch> {
  const touchpoints = clusterTouchpoints(tests);
  const used = new Set<number>();

  function closestWithin(target: Date) {
    let bestIndex = -1, bestDiff = Infinity;
    touchpoints.forEach((t, i) => {
      if (used.has(i)) return;
      const diff = Math.abs(+t.checkinAt - +target);
      if (diff <= MATCH_TOLERANCE_MS && diff < bestDiff) { bestDiff = diff; bestIndex = i; }
    });
    return bestIndex;
  }

  const entries = Object.entries(plan)
    .filter((entry): entry is [string, ShiftPlanCode] => isShiftPlanCode(entry[1]))
    .sort(([a], [b]) => a.localeCompare(b));

  const result = new Map<string, PlannedShiftMatch>();
  for (const [date, code] of entries) {
    const window = nominalWindow(date, code);
    if (!window) continue;
    const preIndex = closestWithin(window.start);
    const postIndex = closestWithin(window.end);
    if (preIndex >= 0) used.add(preIndex);
    if (postIndex >= 0 && postIndex !== preIndex) used.add(postIndex);
    const preTestAt = preIndex >= 0 ? touchpoints[preIndex].checkinAt : null;
    const postTestAt = postIndex >= 0 && postIndex !== preIndex ? touchpoints[postIndex].checkinAt : null;
    const validSessions = sessions.filter(isValidDtcSession)
      .filter((s) => +s.startTime >= +window.start - MATCH_TOLERANCE_MS && +s.startTime <= +window.end + MATCH_TOLERANCE_MS);
    result.set(date, {
      date, code, preTestAt, postTestAt,
      dtcTotalMinutes: validSessions.length ? Math.round(validSessions.reduce((sum, s) => sum + (+s.endTime - +s.startTime), 0) / 60_000) : null,
      dtcSessionsCount: validSessions.length,
      missingPreTest: !preTestAt,
      missingPostTest: !postTestAt,
    });
  }
  return result;
}
