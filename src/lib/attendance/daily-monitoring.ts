import { getAttendanceOverview, type AttendanceOverviewData } from "./queries";
import { resolveAttendanceMonth, shiftAttendanceDate } from "./month";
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

function dayEvidenceOf(overview: AttendanceOverviewData, employeeId: string, date: string): Day {
  return overview.dailyDrivers.find((driver) => driver.id === employeeId)?.days[date];
}

function buildDayRow(identity: Identity, planned: "DS" | "NS", day: Day): MonitoringRow {
  const status: MonitoringStatus = planned === "NS" && !hasTenko(day) && !hasDtc(day)
    ? "scheduled"
    : classify(hasTenko(day), hasDtc(day));
  return {
    id: identity.id, name: identity.name, site: identity.site, planned,
    pre: day?.lastCheckIn ?? null, dtcFirst: day?.dtcFirst ?? null, dtcLast: day?.dtcLast ?? null, post: day?.lastCheckOut ?? null,
    startGapMinutes: day?.startGapMinutes ?? null, endGapMinutes: day?.endGapMinutes ?? null, dtcTotalMinutes: day?.dtcTotalMinutes ?? null,
    testsCount: day?.testsCount ?? 0, dtcSessionsCount: day?.dtcSessionsCount ?? 0,
    status,
  };
}

// Night-shift evidence spans two calendar dates (evening start, next-morning
// end), but each attendance event is still attributed to the single date it
// occurred on. Merging yesterday's record (pre-test, first DTC) with today's
// (post-test, last DTC) is an approximation — exact cross-midnight session
// pairing is a separate, not-yet-built fix — but it is enough to flag an
// unresolved previous night rather than silently missing it.
function buildPreviousNightRow(identity: Identity, previousDay: Day, todayDay: Day): MonitoringRow {
  const pre = hasTenko(previousDay);
  const dtc = hasDtc(previousDay) || hasDtc(todayDay);
  // A shift that crosses midnight leaves its post-test as *today's* own
  // check-in (today is always "in progress" on its own, so it never gets a
  // same-day checkOutAt) — but a short night shift that never crossed
  // midnight at all closes out entirely within previousDay instead. Either
  // one counts as a post-test having happened.
  const post = hasTenko(todayDay) || !!previousDay?.lastCheckOut;
  return {
    id: identity.id, name: identity.name, site: identity.site, planned: "NS",
    pre: previousDay?.lastCheckIn ?? null,
    dtcFirst: previousDay?.dtcFirst ?? todayDay?.dtcFirst ?? null,
    dtcLast: todayDay?.dtcLast ?? previousDay?.dtcLast ?? null,
    post: todayDay?.lastCheckIn ?? previousDay?.lastCheckOut ?? todayDay?.lastCheckOut ?? null,
    startGapMinutes: previousDay?.startGapMinutes ?? null,
    endGapMinutes: todayDay?.endGapMinutes ?? null,
    dtcTotalMinutes: (previousDay?.dtcTotalMinutes ?? 0) + (todayDay?.dtcTotalMinutes ?? 0) || null,
    testsCount: (previousDay?.testsCount ?? 0) + (todayDay?.testsCount ?? 0),
    dtcSessionsCount: (previousDay?.dtcSessionsCount ?? 0) + (todayDay?.dtcSessionsCount ?? 0),
    status: classify(pre, dtc, post),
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

  for (const driver of overview.dailyDrivers) {
    const identity: Identity = { id: driver.id, name: driver.name, site: driver.site };
    const plannedToday = entries[driver.id]?.[date];
    if (plannedToday === "DS") day.push(buildDayRow(identity, "DS", dayEvidenceOf(overview, driver.id, date)));
    if (plannedToday === "NS") night.push(buildDayRow(identity, "NS", dayEvidenceOf(overview, driver.id, date)));
    if (entries[driver.id]?.[previousDate] === "NS") {
      previousNight.push(buildPreviousNightRow(
        identity,
        dayEvidenceOf(previousOverviewData, driver.id, previousDate),
        dayEvidenceOf(overview, driver.id, date),
      ));
    }
  }

  return {
    date, previousDate, day, night, previousNight,
    siteCodes: sites.map(({ code }) => code),
    tenkoAvailable: overview.tenkoAvailable,
  };
}
