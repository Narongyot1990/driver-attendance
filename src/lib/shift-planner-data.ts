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
// single round trip. Each cell that actually changed value also gets one
// ShiftPlanChange row, for the History panel — read the prior values
// first since the upsert/delete below would otherwise overwrite them.
export async function saveShiftPlanCells(cells: ShiftPlanCellInput[], operator: string): Promise<void> {
  const toSet = cells.filter((c): c is ShiftPlanCellInput & { code: ShiftPlanCode } => c.code !== null);
  const toClear = cells.filter((c) => c.code === null);

  const ids = cells.map((c) => plannerEntryId(c.employeeId, c.date));
  const existing = await prisma.shiftPlanEntry.findMany({ where: { id: { in: ids } }, select: { id: true, code: true } });
  const previousById = new Map(existing.map((row) => [row.id, row.code]));

  const changes = cells.flatMap((cell) => {
    const previousCode = previousById.get(plannerEntryId(cell.employeeId, cell.date)) ?? null;
    if (previousCode === cell.code) return [];
    return [{ employeeId: cell.employeeId, date: cell.date, previousCode, newCode: cell.code, operator }];
  });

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
    ...(changes.length ? [prisma.shiftPlanChange.createMany({ data: changes })] : []),
  ]);
}

export type ShiftPlanChangeRow = {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  previousCode: ShiftPlanCode | null;
  newCode: ShiftPlanCode | null;
  operator: string;
  changedAt: string;
};

export async function readRecentShiftPlanChanges(limit = 50): Promise<ShiftPlanChangeRow[]> {
  const rows = await prisma.shiftPlanChange.findMany({ orderBy: { changedAt: "desc" }, take: limit });
  const employees = await prisma.employee.findMany({
    where: { id: { in: [...new Set(rows.map((row) => row.employeeId))] } },
    select: { id: true, firstName: true, lastName: true },
  });
  const nameById = new Map(employees.map((e) => [e.id, `${e.firstName} ${e.lastName}`.trim()]));
  return rows.map((row) => ({
    id: row.id,
    employeeId: row.employeeId,
    employeeName: nameById.get(row.employeeId) ?? row.employeeId,
    date: row.date,
    previousCode: row.previousCode && isShiftPlanCode(row.previousCode) ? row.previousCode : null,
    newCode: row.newCode && isShiftPlanCode(row.newCode) ? row.newCode : null,
    operator: row.operator,
    changedAt: row.changedAt.toISOString(),
  }));
}
