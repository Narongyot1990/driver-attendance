import { sumIncentiveUnits, type IncentiveType } from "@/lib/incentives";
import type { AlcoholScan, DrivingSession } from "./compute";
import type { AttendanceMonth } from "./month";
import type { LiveAttendanceDay } from "./queries";
import { buildMonthCalendar, buildDayDetail, leadingBlankCount } from "./view-model";
import type { ShiftConfirmationHistory } from "./shift-confirmations";

const monthLabelFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "Asia/Bangkok" });

export function buildDriverAttendanceView(month: AttendanceMonth, employee: { firstName: string; lastName: string }, {
  attendanceDays, alcoholTests, gpsSessions, incentiveReport, confirmationHistory, tenkoAvailable,
}: {
  attendanceDays: LiveAttendanceDay[];
  alcoholTests: AlcoholScan[];
  gpsSessions: DrivingSession[];
  incentiveReport: { rows: { workDate: string; paymentType: IncentiveType; qty: number }[]; coverageConfirmed: boolean };
  confirmationHistory: Record<string, ShiftConfirmationHistory>;
  tenkoAvailable: boolean;
}) {
  const { key, year, month: monthNumber, today } = month;
  const days = buildMonthCalendar(year, monthNumber, attendanceDays, today);
  const incentiveRowsByDate = new Map<string, typeof incentiveReport.rows>();
  for (const row of incentiveReport.rows) {
    const entries = incentiveRowsByDate.get(row.workDate);
    if (entries) entries.push(row);
    else incentiveRowsByDate.set(row.workDate, [row]);
  }
  const fullDate = (date: number) => `${key}-${String(date).padStart(2, "0")}`;
  const incentivesByDate = Object.fromEntries(days.map(({ date }) => [
    date,
    sumIncentiveUnits(incentiveRowsByDate.get(fullDate(date)) ?? [], incentiveReport.coverageConfirmed),
  ]));
  const detailsByDate = Object.fromEntries(days.map(({ date }) => [
    date, buildDayDetail(year, monthNumber, date, attendanceDays, alcoholTests, gpsSessions, today),
  ]));
  // Per-day shift review state for the confirmation disclosure: the
  // system's own inference (recomputed fresh, so it's always visible even
  // before any confirmation exists), plus the saved record's revision and
  // full append-only history, if any.
  const shiftByDate = Object.fromEntries(days.map(({ date, shift }) => {
    const saved = confirmationHistory[fullDate(date)];
    return [date, {
      inferred: shift.inferred,
      effective: shift.effective,
      manual: shift.manual,
      revision: saved?.revision ?? 0,
      history: saved?.history ?? [],
    }];
  }));
  return {
    firstName: employee.firstName, lastName: employee.lastName,
    days, detailsByDate, incentivesByDate, shiftByDate, tenkoAvailable,
    leadingBlanks: leadingBlankCount(year, monthNumber),
    monthLabel: monthLabelFormat.format(month.start),
    defaultSelected: Number((month.isCurrent ? today : attendanceDays.at(-1)?.date)?.slice(-2) ?? 1),
    todayDate: month.isCurrent ? Number(today.slice(-2)) : undefined,
  };
}

export type JsonDates<T> = T extends Date ? string : T extends object ? { [K in keyof T]: JsonDates<T[K]> } : T;
export type DriverAttendanceViewData = ReturnType<typeof buildDriverAttendanceView>;
export type DriverAttendanceData = JsonDates<DriverAttendanceViewData>;
