import type { OperationalAction } from "@prisma/client";
import { bangkokMidnight, parseBangkok, toDateStr, todayBangkok } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { fetchAlcoholReport } from "@/lib/tenko/reports";
import { readAttendanceReport } from "@/lib/tenko/attendance-report";
import { actionOwners, type OperationalActionRow } from "./operational-actions";

export function validActionDate(date: string) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) return false;
  const instant = bangkokMidnight(date);
  return Number.isFinite(+instant) && toDateStr(instant) === date && date <= todayBangkok();
}

export function displaySavedAction(action: OperationalAction): OperationalActionRow {
  return {
    ...action,
    testAt: action.testAt.toISOString(),
    owner: actionOwners.find((owner) => owner === action.owner) ?? "Unassigned",
    resolvedOn: action.resolvedOn ?? undefined,
    history: action.history.map((entry) => ({ ...entry, recordedAt: entry.recordedAt.toISOString() })),
  };
}

export async function readTenkoActionRows(startDate: string, endDate = startDate, recordId?: string, pull = false): Promise<OperationalActionRow[]> {
  const report = recordId
    ? await fetchAlcoholReport(startDate, endDate)
    : await readAttendanceReport(startDate, endDate, pull);
  const records = new Map(report
    .filter((record) => Number.isSafeInteger(record.id) && typeof record.employee_code === "string")
    .map((record) => [String(record.id), record]));
  const selected = recordId ? [records.get(recordId)].filter((record) => record !== undefined) : [...records.values()];
  const people = await prisma.employee.findMany({
    where: { id: { in: [...new Set(selected.map((record) => record.employee_code))] } },
    select: { id: true, firstName: true, lastName: true, siteCode: true },
  });
  const byCode = new Map(people.map((person) => [person.id, person]));
  return selected.flatMap((record) => {
    const person = byCode.get(record.employee_code);
    const at = typeof record.checkin_at === "string" ? parseBangkok(record.checkin_at) : null;
    const value = Number(record.alcohol);
    const reportDate = at && Number.isFinite(+at) ? toDateStr(at) : "";
    if (!person || !at || reportDate < startDate || reportDate > endDate
      || record.alcohol === null || !Number.isFinite(value) || !Number.isInteger(record.alc_state)) return [];
    return [{
      id: String(record.id),
      employeeCode: person.id,
      employeeName: [person.firstName, person.lastName].filter(Boolean).join(" "),
      siteCode: person.siteCode ?? "Unassigned",
      testAt: at.toISOString(),
      reportDate,
      alcoholValue: value,
      alcoholState: record.alc_state,
      owner: "Unassigned",
      status: null,
      revision: 0,
      history: [],
    }];
  });
}
