import { sumIncentiveUnits, type IncentiveType } from "@/lib/incentives";
import { getAttendanceMinutes, isValidDtcSession, type AlcoholScan, type DrivingSession } from "./compute";
import type { AttendanceMonth } from "./month";
import type { LiveAttendanceDay } from "./queries";
import { buildMonthCalendar, buildDayDetail, leadingBlankCount } from "./view-model";
import type { ShiftConfirmationHistory } from "./shift-confirmations";
import { toDateStr } from "@/lib/date";
import type { ShiftPlanCode } from "@/lib/shift-planner";

const monthLabelFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "Asia/Bangkok" });

type IncentiveRow = { workDate: string; paymentType: IncentiveType; qty: number; jobReason: string | null };

export function buildDriverAttendanceView(month: AttendanceMonth, employee: { firstName: string; lastName: string; nationalId: string | null; siteCode: string | null; resignationDate: string | null }, {
  attendanceDays, alcoholTests, gpsSessions, incentiveReport, confirmationHistory, tenkoAvailable, shiftPlan,
}: {
  attendanceDays: LiveAttendanceDay[];
  alcoholTests: AlcoholScan[];
  gpsSessions: DrivingSession[];
  incentiveReport: { rows: IncentiveRow[]; coverageConfirmed: boolean };
  confirmationHistory: Record<string, ShiftConfirmationHistory>;
  tenkoAvailable: boolean;
  shiftPlan: Record<string, ShiftPlanCode>; // "YYYY-MM-DD" -> planned code, from the Shift Planner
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
  const shiftPlanByDate = Object.fromEntries(days.map(({ date }) => [date, shiftPlan[fullDate(date)] ?? null]));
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
  // Monthly evidence summary (the reference's "Monthly evidence summary"
  // KPI row): raw source counts, never inferred attendance — a day with
  // no test is not a missed test without a verified schedule, so this is
  // read as a clarification input, not a compliance figure.
  const testedDates = new Set(alcoholTests.map((t) => toDateStr(t.checkinAt)));
  const nonZeroReadings = alcoholTests.filter((t) => t.alcState !== 0 || t.alcoholValue > 0).length;
  const dtcSessionsCount = gpsSessions.filter(isValidDtcSession).length;
  const dtcSessionTotalMinutes = attendanceDays.reduce((sum, day) => sum + (day.dtcTotalMinutes ?? 0), 0);
  const candidateAttendanceTotalMinutes = attendanceDays.reduce((sum, day) => sum + (getAttendanceMinutes(day) ?? 0), 0);
  const noTestDatesObserved = days.filter((day) => day.status !== "FUTURE" && day.testsCount === 0).length;
  const monthEvidence = {
    testsCount: alcoholTests.length,
    testedDates: testedDates.size,
    noTestDatesObserved,
    nonZeroReadings,
    dtcSessionsCount,
    dtcSessionTotalMinutes,
    candidateWindows: attendanceDays.length,
    candidateAttendanceTotalMinutes,
  };

  // Monthly payment register, original rows — every entry as reported,
  // not just the summarized unit counts above (the reference's "Monthly
  // payment register · original rows").
  const paymentRegisterRows = incentiveReport.rows
    .toSorted((a, b) => a.workDate.localeCompare(b.workDate))
    .map((row) => ({ date: row.workDate, paymentType: row.paymentType, qty: row.qty, jobReason: row.jobReason }));

  const dtcLinkStatus = employee.nationalId ? "linked" as const : "unmapped" as const;

  return {
    firstName: employee.firstName, lastName: employee.lastName, siteCode: employee.siteCode,
    resignationDate: employee.resignationDate,
    days, detailsByDate, incentivesByDate, shiftByDate, shiftPlanByDate, tenkoAvailable,
    monthEvidence, paymentRegisterRows, dtcLinkStatus,
    leadingBlanks: leadingBlankCount(year, monthNumber),
    monthLabel: monthLabelFormat.format(month.start),
    defaultSelected: Number((month.isCurrent ? today : attendanceDays.at(-1)?.date)?.slice(-2) ?? 1),
    todayDate: month.isCurrent ? Number(today.slice(-2)) : undefined,
  };
}

export type JsonDates<T> = T extends Date ? string : T extends object ? { [K in keyof T]: JsonDates<T[K]> } : T;
export type DriverAttendanceViewData = ReturnType<typeof buildDriverAttendanceView>;
export type DriverAttendanceData = JsonDates<DriverAttendanceViewData>;
