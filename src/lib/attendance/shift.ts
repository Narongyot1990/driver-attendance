import { bangkokHour } from "@/lib/date";

// Informational Day/Night/Unknown classification only — per the Shift
// Detection Logic spec these are "soft hypotheses", not exclusions or
// policy: a start time inside 04:00-08:59 reads as a Day-shift start,
// 17:00-20:59 as a Night-shift start; anything else, or no checked-in
// time at all, is Unknown. A date crossing midnight alone never implies
// Night. This label never gates attendance, OT or payroll.
export type ShiftType = "DAY" | "NIGHT" | "UNKNOWN";

export const shiftTypes: ShiftType[] = ["DAY", "NIGHT", "UNKNOWN"];
export const shiftLabels: Record<ShiftType, string> = { DAY: "Day", NIGHT: "Night", UNKNOWN: "Unknown" };

export function inferShiftType(checkInAt: Date | null): ShiftType {
  if (!checkInAt) return "UNKNOWN";
  const hour = bangkokHour(checkInAt);
  if (hour >= 4 && hour < 9) return "DAY";
  if (hour >= 17 && hour < 21) return "NIGHT";
  return "UNKNOWN";
}

export function isShiftType(value: unknown): value is ShiftType {
  return typeof value === "string" && (shiftTypes as string[]).includes(value);
}

// What the UI actually shows for one driver-day: the system's own
// inference, plus whatever a reviewer has confirmed or corrected it to
// (if anything) — kept separate so the original inference is always
// still visible, per "never erase original evidence".
export type ShiftStatus = {
  inferred: ShiftType;
  effective: ShiftType;
  manual: boolean;
};

export function resolveShiftStatus(inferred: ShiftType, confirmation?: { effectiveShift: string } | null): ShiftStatus {
  const effective = confirmation && isShiftType(confirmation.effectiveShift) ? confirmation.effectiveShift : inferred;
  return { inferred, effective, manual: confirmation != null };
}
