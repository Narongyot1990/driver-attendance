import { getAttendanceMinutes, type AlcoholScan, type ComputedDay, type DrivingSession } from "./compute";
import type { LiveAttendanceDay } from "./queries";
import { bangkokDayOfMonth } from "@/lib/date";
import { resolveShiftStatus, type ShiftStatus } from "./shift";

export type EventSource = "TENKO" | "DTC_GPS";
export type TimelineEvent = { start: Date; end?: Date; source: EventSource; label: string };

export function timelineEventsFor(tests: AlcoholScan[], sessions: DrivingSession[]): TimelineEvent[] {
  return [
    ...tests.map((t) => ({
      start: t.checkinAt,
      source: "TENKO" as const,
      label: `Alcohol test - ${t.alcState === 0 ? "pass" : "flagged"}, ${t.alcoholValue.toFixed(3)} mg%`,
    })),
    ...sessions.map((s) => ({
      start: s.startTime,
      end: s.endTime,
      source: "DTC_GPS" as const,
      label: `Vehicle ${s.truckLicense ?? s.truckName} card session`,
    })),
  ].sort((a, b) => +a.start - +b.start);
}
export type DayStatus = ComputedDay["status"] | "FUTURE";
export type CalendarDay = {
  date: number;
  status: DayStatus;
  checkIn: Date | null;
  checkOut: Date | null;
  attendanceMinutes: number | null;
  dtcTotalMinutes: number | null;
  endGapMinutes: number | null;
  gpsFirst: Date | null;
  gpsLast: Date | null;
  lastTenkoAt: Date | null;
  shift: ShiftStatus;
  testsCount: number;
  dtcSessionsCount: number;
  startGapMinutes: number | null;
};
export type DayDetail = {
  title: string;
  flag: { tone: "info" | "warn" | "error" | "neutral"; text: string } | null;
  timeline: TimelineEvent[];
};

// Pure Y/M/D calendar math — no external timestamp involved, so this is
// safe regardless of server timezone (construction and read both use the
// same convention consistently, whatever it is).
function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function weekdayMon0(year: number, month: number, day: number) {
  return (new Date(year, month - 1, day).getDay() + 6) % 7; // 0 = Monday
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function leadingBlankCount(year: number, month: number): number {
  return weekdayMon0(year, month, 1);
}

export function buildMonthCalendar(
  year: number,
  month: number,
  attendanceDays: LiveAttendanceDay[],
  today: string,
): CalendarDay[] {
  const total = daysInMonth(year, month);
  const [todayYear, todayMonth, todayDate] = today.split("-").map(Number);
  const isCurrentMonth = todayYear === year && todayMonth === month;
  const byDate = new Map(attendanceDays.map((d) => [Number(d.date.slice(-2)), d]));

  const days: CalendarDay[] = [];
  for (let d = 1; d <= total; d++) {
    const isFuture = isCurrentMonth ? d > todayDate : year > todayYear || (year === todayYear && month > todayMonth);
    const row = byDate.get(d);
    const hasMatchedStart = row?.status === "COMPLETE" || row?.status === "IN_PROGRESS";

    days.push({
      date: d,
      status: row?.status ?? (isFuture ? "FUTURE" : "ABSENT"),
      checkIn: hasMatchedStart ? row.checkInAt : null,
      checkOut: row?.status === "COMPLETE" ? row.checkOutAt : null,
      attendanceMinutes: getAttendanceMinutes(row),
      dtcTotalMinutes: row?.dtcTotalMinutes ?? null,
      endGapMinutes: row?.endGapMinutes ?? null,
      gpsFirst: row?.gpsFirstStart ?? null,
      gpsLast: row?.lastDtcEndAt ?? null,
      lastTenkoAt: row?.lastTenkoAt ?? null,
      shift: row?.shift ?? resolveShiftStatus("UNKNOWN"),
      testsCount: row?.testsCount ?? 0,
      dtcSessionsCount: row?.dtcSessionsCount ?? 0,
      startGapMinutes: row?.startGapMinutes ?? null,
    });
  }
  return days;
}

export function buildDayDetail(
  year: number,
  month: number,
  date: number,
  attendanceDays: LiveAttendanceDay[],
  alcoholTests: AlcoholScan[],
  gpsSessions: DrivingSession[],
  today: string,
): DayDetail {
  const title = `${MONTH_NAMES[month - 1]} ${date}, ${year}`;
  const row = attendanceDays.find((d) => Number(d.date.slice(-2)) === date);

  const dayTests = alcoholTests.filter((t) => bangkokDayOfMonth(t.checkinAt) === date);
  const daySessions = gpsSessions.filter((s) => bangkokDayOfMonth(s.startTime) === date);
  const timeline = timelineEventsFor(dayTests, daySessions);

  if (!row) {
    const [todayYear, todayMonth, todayDate] = today.split("-").map(Number);
    const isFuture = year > todayYear || (year === todayYear && month > todayMonth) || (year === todayYear && month === todayMonth && date > todayDate);
    if (isFuture) {
      return { title, flag: { tone: "neutral", text: "This day has not happened yet." }, timeline: [] };
    }
    return { title, flag: null, timeline };
  }

  const toneByStatus = { NEEDS_REVIEW: "warn", ABSENT: "error", IN_PROGRESS: "info" } as const;
  const tone = (toneByStatus as Record<string, "warn" | "error" | "info">)[row.status] ?? null;

  return {
    title,
    flag: row.flagReason && tone ? { tone, text: row.flagReason } : null,
    timeline,
  };
}
