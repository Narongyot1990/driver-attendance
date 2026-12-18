import { prisma } from "@/lib/prisma";
import { parseBangkok, toDateStr, toDateTimeDMY, toDateTimeDMYSec } from "@/lib/date";
import { readAttendanceReport } from "@/lib/tenko/attendance-report";
import { readIncentiveMonth } from "@/lib/incentive-import";
import { sumIncentiveUnits, type IncentiveUnits } from "@/lib/incentives";
import { computeAttendanceDay, getAttendanceMinutes, getDtcEndGapMinutes, isValidDtcSession, type AlcoholScan, type ComputedDay, type DrivingSession } from "./compute";
import type { AttendanceMonth } from "./month";
import { buildDriverAttendanceView, type DriverAttendanceViewData } from "./driver-view-data";
import { inferShiftType, resolveShiftStatus, type ShiftStatus, type ShiftType } from "./shift";
import { readShiftConfirmationsForMonth, toConfirmationRows, toConfirmationHistoryByDate, type ShiftConfirmationRow } from "./shift-confirmations";
import { isShiftPlanCode, type ShiftPlanCode } from "@/lib/shift-planner";

export type LiveAttendanceDay = ComputedDay & {
  date: string;
  lastTenkoAt: Date | null;
  lastDtcEndAt: Date | null;
  endGapMinutes: number | null;
  shift: ShiftStatus;
};
type EmployeeScan = AlcoholScan & { employeeCode: string; sourceId: string };

type DriverIdentity = {
  id: string;
  name: string;
  site: string | null;
  resignationDate: string | null;
};

type OverviewDay = {
  status: "OK" | "ON_SHIFT" | "NEEDS_REVIEW" | "NO_DATA" | "OUTSIDE_SCOPE";
  lastCheckIn: string | null;
  lastCheckOut: string | null;
  attendanceMinutes: number | null;
  dtcTotalMinutes: number | null;
  endGapMinutes: number | null;
  dtcFirst: string | null;
  dtcLast: string | null;
  incentives: IncentiveUnits | null;
  shift: ShiftStatus;
  pattern: ShiftType | null;
  testsCount: number;
  rawFirst: string | null;
  rawLast: string | null;
  dtcSessionsCount: number;
  startGapMinutes: number | null;
  missingPreTest: boolean;
  missingPostTest: boolean;
};

export type OverviewDriver = DriverIdentity & OverviewDay;

export type MonthlyOverviewDriver = DriverIdentity & {
  recordedDates: number | null;
  tenkoDates: number | null;
  dtcDates: number | null;
  dtcOnlyDates: number | null;
  dayShifts: number | null;
  nightShifts: number | null;
  unknownShifts: number | null;
  completeBoth: number | null;
  candidateWindows: number | null;
  testsCount: number | null;
  missingPreTest: number | null;
  missingPostTest: number | null;
  noDtcDates: number | null;
  noActivityDates: number | null;
  endGapOver3h: number | null;
  tendency: ShiftType | null;
  dtcDayBlocks: number | null;
  dtcNightBlocks: number | null;
  dtcUnknownBlocks: number | null;
  attendanceMinutesSum: number | null;
  dtcMinutesSum: number | null;
  statuses: ("ON_SHIFT" | "NEEDS_REVIEW" | "OUTSIDE_SCOPE")[];
  incentives: IncentiveUnits | null;
};

export type AttendanceOverviewData = {
  dailyDrivers: (DriverIdentity & { incentiveCoverageConfirmed: boolean; tenkoCoverageConfirmed: boolean | null; days: Record<string, OverviewDay> })[];
  monthlyDrivers: MonthlyOverviewDriver[];
  driverDetails: Record<string, DriverAttendanceViewData>;
  tenkoAvailable: boolean;
  loadedAt: number;
};

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

async function getLiveScans(month: AttendanceMonth, pull: boolean): Promise<EmployeeScan[] | null> {
  try {
    const report = await readAttendanceReport(month.startDate, month.endDate, pull);
    const unique = new Map(report.map((record) => [record.id, record]));
    return Array.from(unique.values(), (record) => {
      const checkinAt = parseBangkok(record.checkin_at);
      const alcoholValue = Number(record.alcohol);
      if (typeof record.employee_code !== "string" || !Number.isFinite(+checkinAt) || !Number.isFinite(alcoholValue)) {
        throw new Error("TENKO report contains an invalid scan");
      }
      return { employeeCode: record.employee_code, sourceId: String(record.id), checkinAt, alcState: record.alc_state, alcoholValue };
    }).filter(({ checkinAt }) => checkinAt >= month.start && checkinAt < month.end);
  } catch (error) {
    console.warn("Could not load TENKO report", month.key, error instanceof Error ? error.name : "Unknown error");
    return null;
  }
}

const gpsFields = { driverPersonalCard: true, startTime: true, endTime: true, truckLicense: true, truckName: true } as const;

function buildAttendanceDays(scans: AlcoholScan[], sessions: DrivingSession[], month: AttendanceMonth, confirmations: ShiftConfirmationRow[] = []): LiveAttendanceDay[] {
  const scansByDay = groupBy(scans, (scan) => toDateStr(scan.checkinAt));
  const sessionsByDay = groupBy(sessions.filter((session) => session.startTime >= month.start), (session) => toDateStr(session.startTime));
  const lastDtcEnds = new Map<string, Date>();
  for (const session of sessions) {
    if (!isValidDtcSession(session) || session.endTime < month.start || session.endTime >= month.end) continue;
    const date = toDateStr(session.endTime);
    const latest = lastDtcEnds.get(date);
    if (!latest || session.endTime > latest) lastDtcEnds.set(date, session.endTime);
  }
  const confirmationByDate = new Map(confirmations.map((row) => [row.date, row]));
  const days = [...new Set([...scansByDay.keys(), ...sessionsByDay.keys()])].sort();
  return days.map((date) => {
    const dayScans = scansByDay.get(date) ?? [];
    const lastTenkoAt = dayScans.reduce<Date | null>((latest, scan) =>
      !latest || scan.checkinAt > latest ? scan.checkinAt : latest, null);
    const lastDtcEndAt = lastDtcEnds.get(date) ?? null;
    const computed = computeAttendanceDay(dayScans, sessionsByDay.get(date) ?? [], date === month.today);
    return {
      date,
      ...computed,
      lastTenkoAt,
      lastDtcEndAt,
      endGapMinutes: getDtcEndGapMinutes(lastTenkoAt, lastDtcEndAt),
      shift: resolveShiftStatus(inferShiftType(computed.checkInAt), confirmationByDate.get(date)),
    };
  });
}

function dtcMonthRange(month: AttendanceMonth) {
  return {
    OR: [
      { startTime: { gte: month.start, lt: month.end } },
      { startTime: { lt: month.start }, endTime: { gte: month.start, lt: month.end } },
    ],
  };
}

export function getOverviewSources(month: AttendanceMonth, pull = false) {
  return Promise.all([
    prisma.employee.findMany({
      // Month-aware, not a blanket active:true — a driver who resigned
      // keeps showing up (with their real data) for every month up to and
      // including the one they left in; only later months exclude them.
      // On MongoDB, resignationDate: null only matches a document where the
      // field is explicitly null — most employees have it entirely unset
      // (added after they were created), which Prisma treats as a distinct
      // state (isSet: false) and that filter alone would silently exclude.
      where: { OR: [{ resignationDate: null }, { resignationDate: { isSet: false } }, { resignationDate: { gte: month.startDate } }] },
      orderBy: { id: "asc" },
      select: { id: true, firstName: true, lastName: true, siteCode: true, nationalId: true, resignationDate: true },
    }),
    getLiveScans(month, pull),
    prisma.gpsDriverSession.findMany({
      where: dtcMonthRange(month),
      select: { ...gpsFields, id: true, gpsId: true },
    }),
  ]);
}

export async function getAttendanceOverview(month: AttendanceMonth, pull = false): Promise<AttendanceOverviewData> {
  const [[employees, scans, sessions], incentiveReport, confirmationsByEmployee, shiftPlanRows] = await Promise.all([
    getOverviewSources(month, pull), readIncentiveMonth(month.key), readShiftConfirmationsForMonth(month.key),
    prisma.shiftPlanEntry.findMany({ where: { date: { startsWith: `${month.key}-` } }, select: { employeeId: true, date: true, code: true } }),
  ]);
  const incentivesByEmployee = groupBy(incentiveReport.rows, (row) => row.employeeId);
  const shiftPlanByEmployee = new Map<string, Record<string, ShiftPlanCode>>();
  for (const row of shiftPlanRows) {
    if (!isShiftPlanCode(row.code)) continue;
    (shiftPlanByEmployee.get(row.employeeId) ?? shiftPlanByEmployee.set(row.employeeId, {}).get(row.employeeId)!)[row.date] = row.code;
  }
  const scansByEmployee = groupBy(scans ?? [], (scan) => scan.employeeCode);
  const sessionsByPerson = groupBy(sessions, (session) => session.driverPersonalCard);
  const dailyDrivers: AttendanceOverviewData["dailyDrivers"] = [];
  const monthlyDrivers: MonthlyOverviewDriver[] = [];
  const driverDetails: AttendanceOverviewData["driverDetails"] = {};

  for (const employee of employees) {
    const incentiveCoverageConfirmed = incentiveReport.coverageForSite(employee.siteCode);
    const incentiveEntries = incentivesByEmployee.get(employee.id) ?? [];
    const incentivesByDate = groupBy(incentiveEntries, (row) => row.workDate);
    const employeeScans = scansByEmployee.get(employee.id) ?? [];
    const employeeSessions = sessionsByPerson.get(employee.nationalId ?? "") ?? [];
    const identity = {
      id: employee.id,
      name: `${employee.firstName} ${employee.lastName}`.trim(),
      site: employee.siteCode,
      resignationDate: employee.resignationDate,
    };
    const tenkoDates = new Set(employeeScans.map((scan) => toDateStr(scan.checkinAt)));
    const dtcDates = new Set(employeeSessions.filter((session) => session.startTime >= month.start).map((session) => toDateStr(session.startTime)));
    const recordedDates = new Set([...tenkoDates, ...dtcDates]);
    const statuses: MonthlyOverviewDriver["statuses"] = [];
    const confirmationEntries = confirmationsByEmployee.get(employee.id) ?? [];
    const confirmations = toConfirmationRows(confirmationEntries, employee.id);
    const confirmationByDate = new Map(confirmations.map((row) => [row.date, row]));
    const tenkoCoverageConfirmed = scans ? employeeScans.length > 0 : null;
    const days = buildAttendanceDays(employeeScans, employeeSessions, month, confirmations);
    driverDetails[employee.id] = buildDriverAttendanceView(month, employee, {
      attendanceDays: scans ? days : [],
      alcoholTests: employeeScans,
      gpsSessions: employeeSessions.filter((session) => session.startTime >= month.start),
      incentiveReport: { rows: incentiveEntries, coverageConfirmed: incentiveCoverageConfirmed },
      confirmationHistory: toConfirmationHistoryByDate(confirmationEntries),
      tenkoAvailable: scans !== null,
      shiftPlan: shiftPlanByEmployee.get(employee.id) ?? {},
    });
    if (scans) {
      if (days.some((day) => day.status === "IN_PROGRESS")) statuses.push("ON_SHIFT");
      if (days.some((day) => day.status === "NEEDS_REVIEW")) statuses.push("NEEDS_REVIEW");
    }
    if (tenkoCoverageConfirmed === false) statuses.push("OUTSIDE_SCOPE");
    const dayByDate = new Map(days.map((day) => [day.date, day]));
    const dates = new Set([...dayByDate.keys(), ...incentivesByDate.keys()]);
    dailyDrivers.push({
      ...identity,
      incentiveCoverageConfirmed,
      tenkoCoverageConfirmed,
      days: Object.fromEntries([...dates].map((date) => {
        const day = dayByDate.get(date);
        const status: OverviewDay["status"] = !scans ? "NO_DATA"
          : day?.status === "COMPLETE" ? "OK"
          : day?.status === "IN_PROGRESS" ? "ON_SHIFT"
          : day?.status === "NEEDS_REVIEW" ? "NEEDS_REVIEW"
          : tenkoCoverageConfirmed === false ? "OUTSIDE_SCOPE"
          : "NO_DATA";
        return [date, {
          status,
          lastCheckIn: day?.checkInAt ? toDateTimeDMY(day.checkInAt) : null,
          lastCheckOut: day?.checkOutAt ? toDateTimeDMY(day.checkOutAt) : null,
          attendanceMinutes: getAttendanceMinutes(day),
          dtcTotalMinutes: day?.dtcTotalMinutes ?? null,
          endGapMinutes: day?.endGapMinutes ?? null,
          dtcFirst: day?.gpsFirstStart ? toDateTimeDMYSec(day.gpsFirstStart) : null,
          dtcLast: day?.lastDtcEndAt ? toDateTimeDMYSec(day.lastDtcEndAt) : null,
          incentives: sumIncentiveUnits(incentivesByDate.get(date) ?? [], incentiveCoverageConfirmed),
          shift: day?.shift ?? resolveShiftStatus("UNKNOWN", confirmationByDate.get(date)),
          pattern: day?.dtcTendency ?? null,
          testsCount: day?.testsCount ?? 0,
          rawFirst: day?.rawFirstAt ? toDateTimeDMY(day.rawFirstAt) : null,
          rawLast: day?.rawLastAt ? toDateTimeDMY(day.rawLastAt) : null,
          dtcSessionsCount: day?.dtcSessionsCount ?? 0,
          startGapMinutes: day?.startGapMinutes ?? null,
          missingPreTest: day?.missingPreTest ?? false,
          missingPostTest: day?.missingPostTest ?? false,
        }];
      })),
    });
    const nonAbsentDays = scans ? days.filter((day) => day.status !== "ABSENT") : [];
    const dtcDayBlockSum = days.reduce((sum, day) => sum + day.dtcDayBlocks, 0);
    const dtcNightBlockSum = days.reduce((sum, day) => sum + day.dtcNightBlocks, 0);
    const dtcUnknownBlockSum = days.reduce((sum, day) => sum + day.dtcUnknownBlocks, 0);
    const monthTendency: ShiftType | null = days.length === 0 ? null
      : dtcDayBlockSum > dtcNightBlockSum && dtcDayBlockSum > dtcUnknownBlockSum ? "DAY"
      : dtcNightBlockSum > dtcDayBlockSum && dtcNightBlockSum > dtcUnknownBlockSum ? "NIGHT"
      : "UNKNOWN";
    const attendanceMinutesList = days.map((day) => getAttendanceMinutes(day)).filter((n): n is number => n !== null);
    const dtcMinutesList = days.map((day) => day.dtcTotalMinutes).filter((n): n is number => n !== null);
    const elapsedDays = Number(month.endDate.slice(-2));

    monthlyDrivers.push({
      ...identity,
      recordedDates: recordedDates.size || null,
      tenkoDates: tenkoDates.size || null,
      dtcDates: dtcDates.size || null,
      dtcOnlyDates: scans?.length && dtcDates.size ? [...dtcDates].filter((date) => !tenkoDates.has(date)).length : null,
      dayShifts: scans ? days.filter((day) => day.shift.effective === "DAY").length || null : null,
      nightShifts: scans ? days.filter((day) => day.shift.effective === "NIGHT").length || null : null,
      unknownShifts: scans ? days.filter((day) => day.shift.effective === "UNKNOWN").length || null : null,
      completeBoth: scans ? days.filter((day) => day.status === "COMPLETE").length || null : null,
      candidateWindows: scans ? nonAbsentDays.length || null : null,
      testsCount: scans ? days.reduce((sum, day) => sum + day.testsCount, 0) || null : null,
      missingPreTest: scans ? days.filter((day) => day.missingPreTest).length || null : null,
      missingPostTest: scans ? days.filter((day) => day.missingPostTest).length || null : null,
      noDtcDates: scans ? days.filter((day) => day.testsCount > 0 && day.dtcSessionsCount === 0).length || null : null,
      noActivityDates: scans ? (elapsedDays - recordedDates.size) || null : null,
      endGapOver3h: scans ? days.filter((day) => day.endGapMinutes !== null && day.endGapMinutes > 180).length || null : null,
      tendency: monthTendency,
      dtcDayBlocks: dtcDayBlockSum || null,
      dtcNightBlocks: dtcNightBlockSum || null,
      dtcUnknownBlocks: dtcUnknownBlockSum || null,
      attendanceMinutesSum: attendanceMinutesList.length ? attendanceMinutesList.reduce((a, b) => a + b, 0) : null,
      dtcMinutesSum: dtcMinutesList.length ? Math.round(dtcMinutesList.reduce((a, b) => a + b, 0)) : null,
      statuses,
      incentives: sumIncentiveUnits(incentiveEntries, incentiveCoverageConfirmed),
    });
  }

  return { dailyDrivers, monthlyDrivers, driverDetails, tenkoAvailable: scans !== null, loadedAt: Date.now() };
}

export async function getDriverMonthAttendance(employeeId: string, nationalId: string | null, month: AttendanceMonth, siteCode: string | null, pull = false) {
  const [scans, gpsSessions, incentiveReport, confirmationsByEmployee, shiftPlanRows] = await Promise.all([
    getLiveScans(month, pull),
    nationalId ? prisma.gpsDriverSession.findMany({
      where: { driverPersonalCard: nationalId, ...dtcMonthRange(month) },
      select: gpsFields,
    }) : [],
    readIncentiveMonth(month.key, employeeId),
    readShiftConfirmationsForMonth(month.key, employeeId),
    prisma.shiftPlanEntry.findMany({ where: { employeeId, date: { startsWith: `${month.key}-` } }, select: { date: true, code: true } }),
  ]);
  const confirmationEntries = confirmationsByEmployee.get(employeeId) ?? [];
  const alcoholTests = (scans ?? []).filter((scan) => scan.employeeCode === employeeId);
  const attendanceDays = scans ? buildAttendanceDays(alcoholTests, gpsSessions, month, toConfirmationRows(confirmationEntries, employeeId)) : [];
  const shiftPlan: Record<string, ShiftPlanCode> = {};
  for (const row of shiftPlanRows) if (isShiftPlanCode(row.code)) shiftPlan[row.date] = row.code;
  return {
    attendanceDays, alcoholTests, confirmationHistory: toConfirmationHistoryByDate(confirmationEntries),
    gpsSessions: gpsSessions.filter((session) => session.startTime >= month.start),
    incentiveReport: { rows: incentiveReport.rows, coverageConfirmed: incentiveReport.coverageForSite(siteCode) },
    tenkoAvailable: scans !== null,
    shiftPlan,
  };
}
