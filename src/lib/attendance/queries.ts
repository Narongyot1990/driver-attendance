import { prisma } from "@/lib/prisma";
import type { AttendanceDay } from "@prisma/client";

function monthRange(year: number, month: number) {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 1);
  return { start, end };
}

export type OverviewDriver = {
  id: string;
  name: string;
  site: string | null;
  status: "OK" | "ON_SHIFT" | "NEEDS_REVIEW" | "NO_DATA";
  lastCheckIn: string | null;
  lastCheckOut: string | null;
  monthComplete: number;
  monthReview: number;
  monthAbsent: number;
};

function fmtTime(d: Date | null) {
  if (!d) return null;
  return d.toTimeString().slice(0, 5);
}

function isSameDate(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// One row per active employee: today's status plus this-month counts.
// Deliberately 2 queries total, not 2-per-employee — this page is read by
// everyone every time it loads, so it has to stay flat as headcount grows.
export async function getOverviewDrivers(): Promise<OverviewDriver[]> {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const { start: monthStart, end: monthEnd } = monthRange(now.getFullYear(), now.getMonth() + 1);

  const [employees, monthRows] = await Promise.all([
    prisma.employee.findMany({ where: { active: true }, orderBy: { id: "asc" } }),
    prisma.attendanceDay.findMany({ where: { date: { gte: monthStart, lt: monthEnd } } }),
  ]);

  const byEmployee = new Map<string, AttendanceDay[]>();
  for (const row of monthRows) {
    const list = byEmployee.get(row.employeeId);
    if (list) list.push(row);
    else byEmployee.set(row.employeeId, [row]);
  }

  return employees.map((e) => {
    const rows = byEmployee.get(e.id) ?? [];
    const todayRow = rows.find((r) => isSameDate(r.date, today));

    const status: OverviewDriver["status"] =
      todayRow?.status === "COMPLETE"
        ? "OK"
        : todayRow?.status === "IN_PROGRESS"
          ? "ON_SHIFT"
          : todayRow?.status === "NEEDS_REVIEW"
            ? "NEEDS_REVIEW"
            : "NO_DATA";

    return {
      id: e.id,
      name: `${e.firstName} ${e.lastName}`.trim(),
      site: e.siteCode,
      status,
      lastCheckIn: fmtTime(todayRow?.checkInAt ?? null),
      lastCheckOut: fmtTime(todayRow?.checkOutAt ?? null),
      monthComplete: rows.filter((r) => r.status === "COMPLETE" || r.status === "IN_PROGRESS").length,
      monthReview: rows.filter((r) => r.status === "NEEDS_REVIEW").length,
      monthAbsent: rows.filter((r) => r.status === "ABSENT").length,
    };
  });
}

// One driver's month: still just 3 queries (parallel), which is fine here
// since this page only ever loads one employee's data, not the whole roster.
export async function getDriverMonthData(employeeId: string, year: number, month: number) {
  const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!employee) return null;

  const { start, end } = monthRange(year, month);

  const [attendanceDays, alcoholTests, gpsSessions] = await Promise.all([
    prisma.attendanceDay.findMany({ where: { employeeId, date: { gte: start, lt: end } } }),
    prisma.alcoholTest.findMany({ where: { employeeCode: employeeId, checkinAt: { gte: start, lt: end } } }),
    employee.nationalId
      ? prisma.gpsDriverSession.findMany({ where: { driverPersonalCard: employee.nationalId, startTime: { gte: start, lt: end } } })
      : Promise.resolve([]),
  ]);

  return { employee, attendanceDays, alcoholTests, gpsSessions };
}
