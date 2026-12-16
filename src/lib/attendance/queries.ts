import { prisma } from "@/lib/prisma";
import { parseBangkok, toDateStr, toTimeStr } from "@/lib/date";
import { fetchAlcoholReport } from "@/lib/tenko/reports";
import { computeAttendanceDay, getAttendanceMinutes, type AlcoholScan, type ComputedDay, type DrivingSession } from "./compute";
import type { AttendanceMonth } from "./month";

export type LiveAttendanceDay = ComputedDay & { date: string };
type EmployeeScan = AlcoholScan & { employeeCode: string };

export type OverviewDriver = {
  id: string;
  name: string;
  site: string | null;
  status: "OK" | "ON_SHIFT" | "NEEDS_REVIEW" | "NO_DATA";
  activityDate: string | null;
  lastCheckIn: string | null;
  lastCheckOut: string | null;
  gpsFirst: string | null;
  gpsLast: string | null;
  attendanceMinutes: number | null;
  monthComplete: number;
  monthReview: number;
  monthAbsent: number;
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

async function getLiveScans(month: AttendanceMonth): Promise<EmployeeScan[] | null> {
  try {
    const report = await fetchAlcoholReport(month.startDate, month.endDate);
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

function buildAttendanceDays(scans: AlcoholScan[], sessions: DrivingSession[], today: string): LiveAttendanceDay[] {
  const scansByDay = groupBy(scans, (scan) => toDateStr(scan.checkinAt));
  const sessionsByDay = groupBy(sessions, (session) => toDateStr(session.startTime));
  const days = [...new Set([...scansByDay.keys(), ...sessionsByDay.keys()])].sort();
  return days.map((date) => ({
    date,
    ...computeAttendanceDay(scansByDay.get(date) ?? [], sessionsByDay.get(date) ?? [], date === today),
  }));
}

export async function getOverviewDrivers(month: AttendanceMonth): Promise<OverviewDriver[] | null> {
  const [employees, scans, sessions] = await Promise.all([
    prisma.employee.findMany({
      where: { active: true },
      orderBy: { id: "asc" },
      select: { id: true, firstName: true, lastName: true, siteCode: true, nationalId: true },
    }),
    getLiveScans(month),
    prisma.gpsDriverSession.findMany({
      where: { startTime: { gte: month.start, lt: month.end } },
      select: gpsFields,
    }),
  ]);
  if (!scans) return null;

  const scansByEmployee = groupBy(scans, (scan) => scan.employeeCode);
  const sessionsByPerson = groupBy(sessions, (session) => session.driverPersonalCard);

  return employees.map((employee) => {
    const days = buildAttendanceDays(
      scansByEmployee.get(employee.id) ?? [],
      sessionsByPerson.get(employee.nationalId ?? "") ?? [],
      month.today,
    );
    const row = month.isCurrent ? days.find(({ date }) => date === month.today) : days.at(-1);
    const status = row?.status === "COMPLETE" ? "OK"
      : row?.status === "IN_PROGRESS" ? "ON_SHIFT"
      : row?.status === "NEEDS_REVIEW" ? "NEEDS_REVIEW"
      : "NO_DATA";
    return {
      id: employee.id,
      name: `${employee.firstName} ${employee.lastName}`.trim(),
      site: employee.siteCode,
      status,
      activityDate: row?.date ?? null,
      lastCheckIn: row?.checkInAt ? toTimeStr(row.checkInAt) : null,
      lastCheckOut: row?.checkOutAt ? toTimeStr(row.checkOutAt) : null,
      gpsFirst: row?.gpsFirstStart ? toTimeStr(row.gpsFirstStart) : null,
      gpsLast: row?.gpsLastEnd ? toTimeStr(row.gpsLastEnd) : null,
      attendanceMinutes: getAttendanceMinutes(row),
      monthComplete: days.filter((day) => day.status === "COMPLETE").length,
      monthReview: days.filter((day) => day.status === "NEEDS_REVIEW").length,
      // buildAttendanceDays only ever produces a row for a date that has
      // at least one scan or GPS session, so it never emits "ABSENT"
      // itself — a day with no row at all (and not still upcoming) is
      // the actual "no data" day.
      monthAbsent: Number(month.endDate.slice(-2)) - days.length,
    };
  });
}

export async function getDriverMonthAttendance(employeeId: string, nationalId: string | null, month: AttendanceMonth) {
  const [scans, gpsSessions] = await Promise.all([
    getLiveScans(month),
    nationalId ? prisma.gpsDriverSession.findMany({
      where: { driverPersonalCard: nationalId, startTime: { gte: month.start, lt: month.end } },
      select: gpsFields,
    }) : [],
  ]);
  if (!scans) return null;
  const alcoholTests = scans.filter((scan) => scan.employeeCode === employeeId);
  const attendanceDays = buildAttendanceDays(alcoholTests, gpsSessions, month.today);
  return { attendanceDays, alcoholTests, gpsSessions };
}
