import { bangkokDayRange, bangkokMidnight, todayBangkok } from "@/lib/date";

export function resolveAttendanceMonth(value: unknown, today = todayBangkok()) {
  const currentMonth = today.slice(0, 7);
  const key = typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value) && value <= currentMonth
    ? value
    : currentMonth;
  const [year, month] = key.split("-").map(Number);
  const isCurrent = key === currentMonth;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDate = `${key}-01`;
  const endDate = isCurrent ? today : `${key}-${days}`;

  return {
    key, currentMonth, isCurrent, today, year, month, startDate, endDate,
    start: bangkokMidnight(startDate),
    end: bangkokDayRange(endDate).end,
  };
}

export type AttendanceMonth = ReturnType<typeof resolveAttendanceMonth>;
