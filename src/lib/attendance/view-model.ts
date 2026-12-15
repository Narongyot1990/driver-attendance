import type { AlcoholTest, AttendanceDay, GpsDriverSession } from "@prisma/client";

export type EventSource = "TENKO" | "DTC_GPS";
export type TimelineEvent = { time: string; source: EventSource; label: string };
export type DayStatus = "COMPLETE" | "IN_PROGRESS" | "NEEDS_REVIEW" | "ABSENT" | "DAY_OFF" | "FUTURE";
export type CalendarDay = { date: number; status: DayStatus; checkInLabel: string; checkOutLabel: string };
export type DayDetail = {
  title: string;
  flag: { tone: "info" | "warn" | "error" | "neutral"; text: string } | null;
  timeline: TimelineEvent[];
};

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function weekdayMon0(year: number, month: number, day: number) {
  return (new Date(year, month - 1, day).getDay() + 6) % 7; // 0 = Monday
}

function fmtTime(d: Date) {
  return d.toTimeString().slice(0, 5);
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
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month;
  const todayDate = isCurrentMonth ? now.getDate() : -1;
  const byDate = new Map(attendanceDays.map((d) => [d.date.getDate(), d]));

  const days: CalendarDay[] = [];
  for (let d = 1; d <= total; d++) {
    const dow = weekdayMon0(year, month, d);
    const isOff = dow === 5 || dow === 6;
    const isFuture = isCurrentMonth ? d > todayDate : year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth() + 1);
    const row = byDate.get(d);

    let status: DayStatus;
    let checkInLabel = "";
    let checkOutLabel = "";

    if (row) {
      status = row.status;
      checkInLabel = row.checkInAt ? `In ${fmtTime(row.checkInAt)}` : status === "ABSENT" ? "No data" : "";
      checkOutLabel = row.checkOutAt
        ? `Out ${fmtTime(row.checkOutAt)}`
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
  const row = attendanceDays.find((d) => d.date.getDate() === date);

  const dayTests = alcoholTests.filter((t) => t.checkinAt.getDate() === date);
  const daySessions = gpsSessions.filter((s) => s.startTime.getDate() === date);

  const timeline: TimelineEvent[] = [
    ...dayTests.map((t) => ({
      time: fmtTime(t.checkinAt),
      source: "TENKO" as const,
      label: `Alcohol test - ${t.alcState === 0 ? "pass" : "flagged"}, ${t.alcoholValue.toFixed(3)} mg%`,
    })),
    ...daySessions.map((s) => ({
      time: `${fmtTime(s.startTime)}-${fmtTime(s.endTime)}`,
      source: "DTC_GPS" as const,
      label: `Vehicle ${s.truckLicense ?? s.truckName} driven`,
    })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  const dow = weekdayMon0(year, month, date);
  if (!row) {
    if (dow === 5 || dow === 6) {
      return { title, flag: { tone: "neutral", text: "Weekly day off - no shift scheduled." }, timeline: [] };
    }
    const now = new Date();
    const isFuture = new Date(year, month - 1, date) > new Date(now.getFullYear(), now.getMonth(), now.getDate());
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
