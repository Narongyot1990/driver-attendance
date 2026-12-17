import { bangkokDayRange, bangkokMidnight, todayBangkok, toDateStr } from "@/lib/date";

export function resolveAttendanceDate(value: unknown, latestDate: string) {
  if (typeof value !== "string" || !/^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) || value > latestDate) return null;
  return toDateStr(bangkokMidnight(value)) === value ? value : null;
}

export function shiftAttendanceDate(date: string, days: number) {
  const shifted = bangkokMidnight(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return toDateStr(shifted);
}

export function shiftAttendanceMonth(month: string, months: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1 + months, 1)).toISOString().slice(0, 7);
}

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
