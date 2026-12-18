import { getAttendanceOverview, type AttendanceOverviewData } from "./queries";
import { resolveAttendanceMonth, shiftAttendanceDate } from "./month";
import { getDtcEndGapMinutes, isValidDtcSession, summarizeDtcSessions } from "./compute";
import type { TimelineEvent } from "./view-model";
import { bangkokMidnight, parseBangkok, toDateTimeDMYSec } from "@/lib/date";
import { readShiftPlanForDates } from "@/lib/shift-planner-data";
import { prisma } from "@/lib/prisma";

export type MonitoringStatus = "recorded" | "urgent" | "contact" | "verify" | "complete" | "post" | "scheduled";

export type MonitoringRow = {
  id: string;
  name: string;
  site: string | null;
  planned: "DS" | "NS";
  pre: string | null;
  dtcFirst: string | null;
  dtcLast: string | null;
  post: string | null;
  startGapMinutes: number | null;
  endGapMinutes: number | null;
  dtcTotalMinutes: number | null;
  testsCount: number;
  dtcSessionsCount: number;
  status: MonitoringStatus;
};

export type DailyMonitoringData = {
  date: string;
  previousDate: string;
  day: MonitoringRow[];
  night: MonitoringRow[];
  previousNight: MonitoringRow[];
  siteCodes: string[];
  tenkoAvailable: boolean;
};

type Identity = { id: string; name: string; site: string | null };
type Day = AttendanceOverviewData["dailyDrivers"][number]["days"][string] | undefined;

function hasTenko(day: Day) {
  return !!day && day.testsCount > 0;
}
function hasDtc(day: Day) {
  return !!day && day.dtcSessionsCount > 0;
}

function classify(pre: boolean, dtc: boolean, post?: boolean): MonitoringStatus {
  if (!pre && !dtc) return "contact";
  if (dtc && !pre) return "urgent";
  if (pre && !dtc) return "verify";
  if (post === undefined) return "recorded";
  return post ? "complete" : "post";
}

function buildDayRow(identity: Identity, day: Day): MonitoringRow {
  return {
    ...identity, planned: "DS",
    pre: day?.lastCheckIn ?? null, dtcFirst: day?.dtcFirst ?? null, dtcLast: day?.dtcLast ?? null,
    post: day?.endGapMinutes != null ? day.rawLast : day?.lastCheckOut ?? null,
    startGapMinutes: day?.startGapMinutes ?? null, endGapMinutes: day?.endGapMinutes ?? null, dtcTotalMinutes: day?.dtcTotalMinutes ?? null,
    testsCount: day?.testsCount ?? 0, dtcSessionsCount: day?.dtcSessionsCount ?? 0,
    status: classify(hasTenko(day), hasDtc(day)),
  };
}

function getTimeline(overview: AttendanceOverviewData, employeeId: string, date: string) {
  return overview.driverDetails[employeeId]?.detailsByDate[Number(date.slice(-2))]?.timeline ?? [];
}

function buildNightRow(identity: Identity, timeline: TimelineEvent[], start: Date, end: Date, completionReview: boolean): MonitoringRow {
  const events = timeline.filter((event) => event.start >= start && event.start <= end);
  const sessions = events.flatMap((event) => event.source === "DTC_GPS" && event.end
    ? [{ startTime: event.start, endTime: event.end }]
    : []).filter(isValidDtcSession);
  const dtc = summarizeDtcSessions(sessions);
  // A session that ends after the review window still counts as DTC activity.
  // While it has no end in the window, it cannot anchor a post-shift test.
  const lastDtc = sessions.reduce<Date | null>((last, session) =>
    !last || session.endTime > last ? session.endTime : last, null);
  const tests = events.filter((event) => event.source === "TENKO").map((event) => event.start);
  const firstTest = tests[0] ?? null;
  const lastTest = tests.at(-1) ?? null;
  const firstDtc = dtc.gpsFirstStart;
  const pre = firstTest && (!firstDtc || firstTest <= firstDtc) ? firstTest : null;
  const post = lastTest && lastDtc && lastDtc <= end && lastTest >= lastDtc ? lastTest : null;
  const hasDriving = dtc.dtcSessionsCount > 0;
  return {
    ...identity, planned: "NS",
    pre: pre ? toDateTimeDMYSec(pre) : null,
    dtcFirst: firstDtc ? toDateTimeDMYSec(firstDtc) : null,
    dtcLast: lastDtc ? toDateTimeDMYSec(lastDtc) : null,
    post: post ? toDateTimeDMYSec(post) : null,
    startGapMinutes: pre && firstDtc ? (+firstDtc - +pre) / 60_000 : null,
    endGapMinutes: getDtcEndGapMinutes(post, lastDtc),
    dtcTotalMinutes: dtc.dtcTotalMinutes,
    testsCount: tests.length,
    dtcSessionsCount: dtc.dtcSessionsCount,
    status: !completionReview && !tests.length && !hasDriving ? "scheduled"
      : classify(pre !== null, hasDriving, completionReview ? post !== null : undefined),
  };
}

export async function readDailyMonitoring(date: string, pull = false): Promise<DailyMonitoringData> {
  const previousDate = shiftAttendanceDate(date, -1);
  const month = resolveAttendanceMonth(date.slice(0, 7), date);
  const previousMonthKey = previousDate.slice(0, 7);
  const previousMonth = previousMonthKey === month.key ? month : resolveAttendanceMonth(previousMonthKey, date);

  const [overview, previousOverview, entries, sites] = await Promise.all([
    getAttendanceOverview(month, pull),
    previousMonth.key === month.key ? null : getAttendanceOverview(previousMonth, pull),
    readShiftPlanForDates([date, previousDate]),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { code: true } }),
  ]);
  const previousOverviewData = previousOverview ?? overview;

  const day: MonitoringRow[] = [];
  const night: MonitoringRow[] = [];
  const previousNight: MonitoringRow[] = [];
  // Include the usual early night-shift check-in before the planned 19:00 start.
  const previousNightStart = parseBangkok(`${previousDate} 17:00:00`);
  const previousNightEnd = parseBangkok(`${date} 07:00:00`);
  const tonightStart = parseBangkok(`${date} 17:00:00`);
  const tonightEnd = new Date(+bangkokMidnight(shiftAttendanceDate(date, 1)) - 1);

  for (const driver of overview.dailyDrivers) {
    const identity: Identity = { id: driver.id, name: driver.name, site: driver.site };
    const plannedToday = entries[driver.id]?.[date];
    if (plannedToday === "DS") day.push(buildDayRow(identity, driver.days[date]));
    if (plannedToday === "NS") {
      night.push(buildNightRow(identity, getTimeline(overview, driver.id, date), tonightStart, tonightEnd, false));
    }
    if (entries[driver.id]?.[previousDate] === "NS") {
      previousNight.push(buildNightRow(
        identity,
        [...getTimeline(previousOverviewData, driver.id, previousDate), ...getTimeline(overview, driver.id, date)],
        previousNightStart,
        previousNightEnd,
        true,
      ));
    }
  }

  return {
    date, previousDate, day, night, previousNight,
    siteCodes: sites.map(({ code }) => code),
    tenkoAvailable: overview.tenkoAvailable,
  };
}
