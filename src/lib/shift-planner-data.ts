import { prisma } from "@/lib/prisma";
import { isShiftPlanCode, plannerEntryId, type ShiftPlanCode } from "./shift-planner";

export type ShiftPlannerEmployee = { id: string; name: string; site: string | null };
export type ShiftPlannerData = {
  month: string;
  employees: ShiftPlannerEmployee[];
  sites: { code: string; name: string }[];
  entries: Record<string, Record<string, ShiftPlanCode>>; // employeeId -> date -> code
};

export async function readShiftPlanMonth(month: string): Promise<ShiftPlannerData> {
  const [employees, sites, rows] = await Promise.all([
    prisma.employee.findMany({
      where: { active: true },
      orderBy: [{ siteCode: "asc" }, { sortIndex: "asc" }, { id: "asc" }],
      select: { id: true, firstName: true, lastName: true, siteCode: true },
    }),
    prisma.site.findMany({ orderBy: { code: "asc" } }),
    prisma.shiftPlanEntry.findMany({ where: { date: { startsWith: `${month}-` } } }),
  ]);

  const entries: ShiftPlannerData["entries"] = {};
  for (const row of rows) {
    if (!isShiftPlanCode(row.code)) continue;
    (entries[row.employeeId] ??= {})[row.date] = row.code;
  }

  return {
    month,
    employees: employees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`.trim(), site: e.siteCode })),
    sites: sites.map(({ code, name }) => ({ code, name })),
    entries,
  };
}

// Leaner than readShiftPlanMonth: only the exact dates asked for (Daily
// Monitoring needs just today + yesterday, not a whole month of rows).
export async function readShiftPlanForDates(dates: string[]): Promise<Record<string, Record<string, ShiftPlanCode>>> {
  const rows = await prisma.shiftPlanEntry.findMany({ where: { date: { in: dates } } });
  const entries: Record<string, Record<string, ShiftPlanCode>> = {};
  for (const row of rows) {
    if (!isShiftPlanCode(row.code)) continue;
    (entries[row.employeeId] ??= {})[row.date] = row.code;
  }
  return entries;
}

export type ShiftPlanCellInput = { employeeId: string; date: string; code: ShiftPlanCode | null };

// One batch write per drag/paint gesture — a whole selection commits
// together, not cell by cell, so a fast drag across many cells stays a
// single round trip.
export async function saveShiftPlanCells(cells: ShiftPlanCellInput[], operator: string): Promise<void> {
  const toSet = cells.filter((c): c is ShiftPlanCellInput & { code: ShiftPlanCode } => c.code !== null);
  const toClear = cells.filter((c) => c.code === null);

  await prisma.$transaction([
    ...toSet.map(({ employeeId, date, code }) =>
      prisma.shiftPlanEntry.upsert({
        where: { id: plannerEntryId(employeeId, date) },
        update: { code, updatedBy: operator },
        create: { id: plannerEntryId(employeeId, date), employeeId, date, code, updatedBy: operator },
      })),
    ...(toClear.length
      ? [prisma.shiftPlanEntry.deleteMany({ where: { id: { in: toClear.map((c) => plannerEntryId(c.employeeId, c.date)) } } })]
      : []),
  ]);
}
