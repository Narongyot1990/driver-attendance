import { prisma } from "@/lib/prisma";
import { isShiftType, type ShiftType } from "./shift";

export type ShiftConfirmationRow = { employeeId: string; date: string; effectiveShift: ShiftType };
export type ShiftConfirmationHistory = {
  effectiveShift: ShiftType;
  revision: number;
  history: { shift: ShiftType; reason: string; operator: string; recordedAt: Date }[];
};

// One query for every manual shift confirmation/correction in a month
// (optionally scoped to one employee), grouped by employeeId — both the
// attendance join (effectiveShift per date) and the Driver Details
// confirmation disclosure (full append-only history) read from this.
export async function readShiftConfirmationsForMonth(monthKey: string, employeeId?: string): Promise<Map<string, (ShiftConfirmationHistory & { date: string })[]>> {
  const rows = await prisma.shiftConfirmation.findMany({
    where: { date: { startsWith: `${monthKey}-` }, ...(employeeId ? { employeeId } : {}) },
  });
  const byEmployee = new Map<string, (ShiftConfirmationHistory & { date: string })[]>();
  for (const row of rows) {
    if (!isShiftType(row.effectiveShift)) continue;
    const entry: ShiftConfirmationHistory & { date: string } = {
      date: row.date,
      effectiveShift: row.effectiveShift,
      revision: row.revision,
      history: row.history
        .filter((item): item is typeof item & { shift: ShiftType } => isShiftType(item.shift))
        .map((item) => ({ shift: item.shift, reason: item.reason, operator: item.operator, recordedAt: item.recordedAt })),
    };
    const existing = byEmployee.get(row.employeeId);
    if (existing) existing.push(entry);
    else byEmployee.set(row.employeeId, [entry]);
  }
  return byEmployee;
}

export function toConfirmationRows(entries: (ShiftConfirmationHistory & { date: string })[], employeeId: string): ShiftConfirmationRow[] {
  return entries.map(({ date, effectiveShift }) => ({ employeeId, date, effectiveShift }));
}

export function toConfirmationHistoryByDate(entries: (ShiftConfirmationHistory & { date: string })[]): Record<string, ShiftConfirmationHistory> {
  return Object.fromEntries(entries.map(({ date, ...rest }) => [date, rest]));
}
