import { toDateStr } from "@/lib/date";
import { shiftAttendanceDate } from "./month";
import { isValidDtcSession, type AlcoholScan, type DrivingSession } from "./compute";
import { isShiftPlanCode, type ShiftPlanCode } from "@/lib/shift-planner";

// Anchors each planned Day/Night shift to its own calendar date(s) per
// Operations' rule, instead of grouping evidence by the calendar date a
// timestamp happens to fall on:
//   DS on date D:  pre = first test on D,        post = last test on D
//   NS on date D:  pre = last test on D,         post = first test on D+1
// Early/late arrival is normal (no clock-time tolerance needed — "last
// test of today" and "first test of tomorrow" already flex with that);
// either boundary test can simply be missing. Touchpoints are consumed
// in plan order so a shared boundary date is never double-claimed by
// two adjacent shifts (e.g. yesterday's Night-shift post-test and
// today's Day-shift pre-test can't both be "the first test today").
const RETRY_MERGE_MS = 60 * 60 * 1000; // same retry-collapse window as the rest of the app
const FALLBACK_SPAN_MS = 16 * 3600 * 1000; // cap on how far past a known boundary to still count DTC, when the other boundary is missing

export type PlannedShiftMatch = {
  date: string; // the plan's own date — the operational work date for this shift
  code: ShiftPlanCode;
  preTestAt: Date | null;
  postTestAt: Date | null;
  dtcTotalMinutes: number | null;
  dtcSessionsCount: number;
  missingPreTest: boolean;
  missingPostTest: boolean;
  // The resolved evidence window for this shift — wider than "this
  // calendar date" for a Night shift, and the basis for its own Evidence
  // timeline, not just whatever happened to land on this date's stamp.
  windowStart: Date | null;
  windowEnd: Date | null;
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

export function matchPlannedShifts(
  plan: Record<string, string>, // "YYYY-MM-DD" -> code, as stored (not yet validated)
  tests: AlcoholScan[],
  sessions: DrivingSession[],
): Map<string, PlannedShiftMatch> {
  const touchpoints = clusterTouchpoints(tests);
  const claimed = new Set<number>();
  const byDate = new Map<string, number[]>(); // date -> ascending touchpoint indices
  touchpoints.forEach((t, i) => {
    const date = toDateStr(t.checkinAt);
    (byDate.get(date) ?? byDate.set(date, []).get(date)!).push(i);
  });

  function firstUnclaimed(date: string) {
    for (const i of byDate.get(date) ?? []) if (!claimed.has(i)) return i;
    return -1;
  }
  function lastUnclaimed(date: string) {
    const indices = byDate.get(date) ?? [];
    for (let k = indices.length - 1; k >= 0; k--) if (!claimed.has(indices[k])) return indices[k];
    return -1;
  }

  const entries = Object.entries(plan)
    .filter((entry): entry is [string, ShiftPlanCode] => isShiftPlanCode(entry[1]))
    .sort(([a], [b]) => a.localeCompare(b));

  const result = new Map<string, PlannedShiftMatch>();
  const validSessions = sessions.filter(isValidDtcSession);

  for (const [date, code] of entries) {
    let preIndex = -1, postIndex = -1;
    if (code === "DS") {
      preIndex = firstUnclaimed(date);
      postIndex = lastUnclaimed(date);
      if (postIndex === preIndex) postIndex = -1; // one lone touchpoint can't be both ends
    } else if (code === "NS") {
      const nextDate = shiftAttendanceDate(date, 1);
      preIndex = lastUnclaimed(date);
      postIndex = firstUnclaimed(nextDate);
      // "First test of tomorrow" is only a real post-test if it's close
      // enough to actually be the tail of tonight's shift — otherwise it's
      // tomorrow's own Night shift starting (which happens to be the first
      // touchpoint we see because tonight's real post-test is simply
      // missing). Reject and leave it unclaimed for that next shift to use.
      if (preIndex >= 0 && postIndex >= 0 && +touchpoints[postIndex].checkinAt - +touchpoints[preIndex].checkinAt > FALLBACK_SPAN_MS) {
        postIndex = -1;
      }
    } else {
      continue; // OFF / leave — no shift window
    }
    if (preIndex >= 0) claimed.add(preIndex);
    if (postIndex >= 0) claimed.add(postIndex);
    const preTestAt = preIndex >= 0 ? touchpoints[preIndex].checkinAt : null;
    const postTestAt = postIndex >= 0 ? touchpoints[postIndex].checkinAt : null;

    const rangeStart = preTestAt ?? (postTestAt ? new Date(+postTestAt - FALLBACK_SPAN_MS) : null);
    const rangeEnd = postTestAt ?? (preTestAt ? new Date(+preTestAt + FALLBACK_SPAN_MS) : null);
    const inRange = rangeStart && rangeEnd ? validSessions.filter((s) => s.startTime >= rangeStart && s.startTime <= rangeEnd) : [];

    result.set(date, {
      date, code, preTestAt, postTestAt,
      dtcTotalMinutes: inRange.length ? Math.round(inRange.reduce((sum, s) => sum + (+s.endTime - +s.startTime), 0) / 60_000) : null,
      dtcSessionsCount: inRange.length,
      missingPreTest: !preTestAt,
      missingPostTest: !postTestAt,
      windowStart: rangeStart, windowEnd: rangeEnd,
    });
  }
  return result;
}
