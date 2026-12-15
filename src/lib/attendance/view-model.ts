import type { AlcoholTest, AttendanceDay, GpsDriverSession } from "@prisma/client";
import { toTimeStr, bangkokDayOfMonth, todayBangkok } from "@/lib/date";

export type EventSource = "TENKO" | "DTC_GPS";
export type TimelineEvent = { time: string; source: EventSource; label: string };
export type DayStatus = "COMPLETE" | "IN_PROGRESS" | "NEEDS_REVIEW" | "ABSENT" | "DAY_OFF" | "FUTURE";
export type CalendarDay = { date: number; status: DayStatus; checkInLabel: string; checkOutLabel: string };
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
  attendanceDays: AttendanceDay[],
): CalendarDay[] {
  const total = daysInMonth(year, month);
  const [todayYear, todayMonth, todayDate] = todayBangkok().split("-").map(Number);
  const isCurrentMonth = todayYear === year && todayMonth === month;
  const byDate = new Map(attendanceDays.map((d) => [bangkokDayOfMonth(d.date), d]));

  const days: CalendarDay[] = [];
  for (let d = 1; d <= total; d++) {
    const dow = weekdayMon0(year, month, d);
    const isOff = dow === 5 || dow === 6;
    const isFuture = isCurrentMonth ? d > todayDate : year > todayYear || (year === todayYear && month > todayMonth);
    const row = byDate.get(d);

    let status: DayStatus;
    let checkInLabel = "";
    let checkOutLabel = "";

    if (row) {
      status = row.status;
      checkInLabel = row.checkInAt ? `In ${toTimeStr(row.checkInAt)}` : status === "ABSENT" ? "No data" : "";
      checkOutLabel = row.checkOutAt
        ? `Out ${toTimeStr(row.checkOutAt)}`
        : status === "IN_PROGRESS"
          ? "On shift"
          : status === "NEEDS_REVIEW"
            ? "Needs review"
            : "";
    } else if (isOff) {
      status = "DAY_OFF";
      checkInLabel = "Day off";
    } else if (isFuture) {
      status = "FUTURE";
    } else {
      status = "ABSENT";
      checkInLabel = "No data";
    }

    days.push({ date: d, status, checkInLabel, checkOutLabel });
  }
  return days;
}

export function buildDayDetail(
  year: number,
  month: number,
  date: number,
  attendanceDays: AttendanceDay[],
  alcoholTests: AlcoholTest[],
  gpsSessions: GpsDriverSession[],
): DayDetail {
  const title = `${MONTH_NAMES[month - 1]} ${date}, ${year}`;
  const row = attendanceDays.find((d) => bangkokDayOfMonth(d.date) === date);

  const dayTests = alcoholTests.filter((t) => bangkokDayOfMonth(t.checkinAt) === date);
  const daySessions = gpsSessions.filter((s) => bangkokDayOfMonth(s.startTime) === date);

  const timeline: TimelineEvent[] = [
    ...dayTests.map((t) => ({
      time: toTimeStr(t.checkinAt),
      source: "TENKO" as const,
      label: `Alcohol test - ${t.alcState === 0 ? "pass" : "flagged"}, ${t.alcoholValue.toFixed(3)} mg%`,
    })),
    ...daySessions.map((s) => ({
      time: `${toTimeStr(s.startTime)}-${toTimeStr(s.endTime)}`,
      source: "DTC_GPS" as const,
      label: `Vehicle ${s.truckLicense ?? s.truckName} driven`,
    })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  const dow = weekdayMon0(year, month, date);
  if (!row) {
    if (dow === 5 || dow === 6) {
      return { title, flag: { tone: "neutral", text: "Weekly day off - no shift scheduled." }, timeline: [] };
    }
    const [todayYear, todayMonth, todayDate] = todayBangkok().split("-").map(Number);
    const isFuture = year > todayYear || (year === todayYear && month > todayMonth) || (year === todayYear && month === todayMonth && date > todayDate);
    if (isFuture) {
      return { title, flag: { tone: "neutral", text: "This day has not happened yet." }, timeline: [] };
    }
    return { title, flag: { tone: "error", text: "No alcohol test and no GPS activity all day. May be a leave day - confirm with HR." }, timeline: [] };
  }

  const toneByStatus = { NEEDS_REVIEW: "warn", ABSENT: "error", IN_PROGRESS: "info" } as const;
  const tone = (toneByStatus as Record<string, "warn" | "error" | "info">)[row.status] ?? null;

  return {
    title,
    flag: row.flagReason && tone ? { tone, text: row.flagReason } : null,
    timeline,
  };
}
