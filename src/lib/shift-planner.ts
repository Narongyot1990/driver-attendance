// Shared constants for the Shift Planner (forward-looking roster, under
// Master Data) — deliberately separate from the attendance/shift
// inference pipeline: a planned cell is Operations' intent, never a
// source of truth for what actually happened.
export type ShiftPlanCode = "DS" | "NS" | "OFF" | "AN" | "SL" | "PL";

export const shiftPlanCodes: { code: ShiftPlanCode; label: string; tone: string }[] = [
  { code: "DS", label: "Day Shift", tone: "bg-amber-100 text-amber-900" },
  { code: "NS", label: "Night Shift", tone: "bg-indigo-100 text-indigo-900" },
  { code: "OFF", label: "Off", tone: "bg-slate-200 text-slate-700" },
  { code: "AN", label: "Annual Leave", tone: "bg-emerald-100 text-emerald-900" },
  { code: "SL", label: "Sick Leave", tone: "bg-rose-100 text-rose-900" },
  { code: "PL", label: "Personal Leave", tone: "bg-sky-100 text-sky-900" },
];

export function isShiftPlanCode(value: unknown): value is ShiftPlanCode {
  return typeof value === "string" && shiftPlanCodes.some((c) => c.code === value);
}

const monthPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;

// Planning looks forward, so (unlike attendance) a month is not capped
// to "now" — only validated as a real YYYY-MM.
export function resolvePlannerMonth(value: unknown, fallback: string): string {
  return typeof value === "string" && monthPattern.test(value) ? value : fallback;
}

export function daysInPlannerMonth(month: string): string[] {
  const [year, monthNumber] = month.split("-").map(Number);
  const total = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function plannerEntryId(employeeId: string, date: string): string {
  return `${employeeId}_${date}`;
}
