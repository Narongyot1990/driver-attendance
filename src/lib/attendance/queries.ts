import { prisma } from "@/lib/prisma";
import { parseBangkok, toDateStr, toTimeStr } from "@/lib/date";
import { readAttendanceReport } from "@/lib/tenko/attendance-report";
import { readIncentiveMonth } from "@/lib/incentive-import";
import { sumIncentiveUnits, type IncentiveUnits } from "@/lib/incentives";
import { computeAttendanceDay, getAttendanceMinutes, getDtcEndGapMinutes, isValidDtcSession, type AlcoholScan, type ComputedDay, type DrivingSession } from "./compute";
import type { AttendanceMonth } from "./month";
import { buildDriverAttendanceView, type DriverAttendanceViewData } from "./driver-view-data";
import { inferShiftType, resolveShiftStatus, type ShiftStatus } from "./shift";
import { readShiftConfirmationsForMonth, toConfirmationRows, toConfirmationHistoryByDate, type ShiftConfirmationRow } from "./shift-confirmations";

export type LiveAttendanceDay = ComputedDay & {
  date: string;
  lastTenkoAt: Date | null;
  lastDtcEndAt: Date | null;
  endGapMinutes: number | null;
  shift: ShiftStatus;
};
type EmployeeScan = AlcoholScan & { employeeCode: string };

type DriverIdentity = {
  id: string;
  name: string;
  site: string | null;
};

type OverviewDay = {
  status: "OK" | "ON_SHIFT" | "NEEDS_REVIEW" | "NO_DATA" | "OUTSIDE_SCOPE";
  lastCheckIn: string | null;
  lastCheckOut: string | null;
  attendanceMinutes: number | null;
  dtcTotalMinutes: number | null;
  endGapMinutes: number | null;
  incentives: IncentiveUnits | null;
  shift: ShiftStatus;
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
      return { employeeCode: record.employee_code, checkinAt, alcState: record.alc_state, alcoholValue };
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

function getOverviewSources(month: AttendanceMonth, pull: boolean) {
  return Promise.all([
    prisma.employee.findMany({
      where: { active: true },
      orderBy: { id: "asc" },
      select: { id: true, firstName: true, lastName: true, siteCode: true, nationalId: true },
    }),
    getLiveScans(month, pull),
    prisma.gpsDriverSession.findMany({
      where: dtcMonthRange(month),
      select: gpsFields,
    }),
  ]);
}

export async function getAttendanceOverview(month: AttendanceMonth, pull = false): Promise<AttendanceOverviewData> {
  const [[employees, scans, sessions], incentiveReport, confirmationsByEmployee] = await Promise.all([
    getOverviewSources(month, pull), readIncentiveMonth(month.key), readShiftConfirmationsForMonth(month.key),
  ]);
  const incentivesByEmployee = groupBy(incentiveReport.rows, (row) => row.employeeId);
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
          lastCheckIn: day?.checkInAt ? toTimeStr(day.checkInAt) : null,
          lastCheckOut: day?.checkOutAt ? toTimeStr(day.checkOutAt) : null,
          attendanceMinutes: getAttendanceMinutes(day),
          dtcTotalMinutes: day?.dtcTotalMinutes ?? null,
          endGapMinutes: day?.endGapMinutes ?? null,
          incentives: sumIncentiveUnits(incentivesByDate.get(date) ?? [], incentiveCoverageConfirmed),
          shift: day?.shift ?? resolveShiftStatus("UNKNOWN", confirmationByDate.get(date)),
        }];
      })),
    });
    monthlyDrivers.push({
      ...identity,
      recordedDates: recordedDates.size || null,
      tenkoDates: tenkoDates.size || null,
      dtcDates: dtcDates.size || null,
      dtcOnlyDates: scans?.length && dtcDates.size ? [...dtcDates].filter((date) => !tenkoDates.has(date)).length : null,
      dayShifts: scans ? days.filter((day) => day.shift.effective === "DAY").length || null : null,
      nightShifts: scans ? days.filter((day) => day.shift.effective === "NIGHT").length || null : null,
      unknownShifts: scans ? days.filter((day) => day.shift.effective === "UNKNOWN").length || null : null,
      statuses,
      incentives: sumIncentiveUnits(incentiveEntries, incentiveCoverageConfirmed),
    });
  }

  return { dailyDrivers, monthlyDrivers, driverDetails, tenkoAvailable: scans !== null, loadedAt: Date.now() };
}

export async function getDriverMonthAttendance(employeeId: string, nationalId: string | null, month: AttendanceMonth, siteCode: string | null, pull = false) {
  const [scans, gpsSessions, incentiveReport, confirmationsByEmployee] = await Promise.all([
    getLiveScans(month, pull),
    nationalId ? prisma.gpsDriverSession.findMany({
      where: { driverPersonalCard: nationalId, ...dtcMonthRange(month) },
      select: gpsFields,
    }) : [],
    readIncentiveMonth(month.key, employeeId),
    readShiftConfirmationsForMonth(month.key, employeeId),
  ]);
  const confirmationEntries = confirmationsByEmployee.get(employeeId) ?? [];
  const alcoholTests = (scans ?? []).filter((scan) => scan.employeeCode === employeeId);
  const attendanceDays = scans ? buildAttendanceDays(alcoholTests, gpsSessions, month, toConfirmationRows(confirmationEntries, employeeId)) : [];
  return {
    attendanceDays, alcoholTests, confirmationHistory: toConfirmationHistoryByDate(confirmationEntries),
    gpsSessions: gpsSessions.filter((session) => session.startTime >= month.start),
    incentiveReport: { rows: incentiveReport.rows, coverageConfirmed: incentiveReport.coverageForSite(siteCode) },
    tenkoAvailable: scans !== null,
  };
}
