import { prisma } from "@/lib/prisma";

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

// One row per active employee: today's status plus this-month counts.
// This is what replaces the old mock-data.ts driverSummaries.
export async function getOverviewDrivers(): Promise<OverviewDriver[]> {
  const employees = await prisma.employee.findMany({ where: { active: true }, orderBy: { id: "asc" } });

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const { start: monthStart, end: monthEnd } = monthRange(now.getFullYear(), now.getMonth() + 1);

  const results: OverviewDriver[] = [];
  for (const e of employees) {
    const [todayRow, monthRows] = await Promise.all([
      prisma.attendanceDay.findFirst({ where: { employeeId: e.id, date: today } }),
      prisma.attendanceDay.findMany({ where: { employeeId: e.id, date: { gte: monthStart, lt: monthEnd } } }),
    ]);

    const status: OverviewDriver["status"] =
      todayRow?.status === "COMPLETE"
        ? "OK"
        : todayRow?.status === "IN_PROGRESS"
          ? "ON_SHIFT"
          : todayRow?.status === "NEEDS_REVIEW"
            ? "NEEDS_REVIEW"
            : "NO_DATA";

    results.push({
      id: e.id,
      name: `${e.firstName} ${e.lastName}`.trim(),
      site: e.siteCode,
      status,
      lastCheckIn: fmtTime(todayRow?.checkInAt ?? null),
      lastCheckOut: fmtTime(todayRow?.checkOutAt ?? null),
      monthComplete: monthRows.filter((r) => r.status === "COMPLETE" || r.status === "IN_PROGRESS").length,
      monthReview: monthRows.filter((r) => r.status === "NEEDS_REVIEW").length,
      monthAbsent: monthRows.filter((r) => r.status === "ABSENT").length,
    });
  }

  return results;
}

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
