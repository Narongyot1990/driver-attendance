// This app's data (TENKO, DTC) and its users are all Thailand (Asia/Bangkok,
// UTC+7, no DST). But the code runs wherever Node happens to be — a
// developer's machine (often UTC+7) locally, Vercel (UTC) in production.
// Every "local time" method on Date (getHours, getDate, toTimeString, the
// bare `new Date("2026-12-01 18:36:30")` parse, ...) uses the RUNNING
// PROCESS's timezone, not Bangkok's — so the exact same code silently
// produces different, wrong answers depending on where it runs unless it
// goes through these helpers instead.
const BANGKOK_OFFSET = "+07:00";

// Parses a "YYYY-MM-DD HH:mm:ss" string from TENKO/DTC as Bangkok local
// time, returning the correct absolute instant regardless of server TZ.
export function parseBangkok(dateTimeStr: string): Date {
  return new Date(dateTimeStr.replace(" ", "T") + BANGKOK_OFFSET);
}

// Returns the UTC instant for Bangkok midnight on the given "YYYY-MM-DD".
export function bangkokMidnight(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00${BANGKOK_OFFSET}`);
}

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function bangkokParts(d: Date) {
  const parts = Object.fromEntries(partsFormatter.formatToParts(d).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: parts.hour === "24" ? 0 : Number(parts.hour), // some engines emit "24:00" for midnight
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

// "YYYY-MM-DD" for this instant, in Bangkok time — this is what every
// "what calendar day does this belong to" decision should use.
export function toDateStr(d: Date): string {
  const p = bangkokParts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

// "HH:mm" for this instant, in Bangkok time — for display.
export function toTimeStr(d: Date): string {
  const p = bangkokParts(d);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

// "dd/mm/yyyy" for this instant, in Bangkok time — the shared business
// rule for every displayed calendar date (never a locale-dependent
// "17 Dec 2026" style, which reads ambiguously outside en-GB).
export function toDateDMY(d: Date): string {
  const p = bangkokParts(d);
  return `${String(p.day).padStart(2, "0")}/${String(p.month).padStart(2, "0")}/${p.year}`;
}

// "dd/mm/yyyy HH:mm" for this instant, in Bangkok time.
export function toDateTimeDMY(d: Date): string {
  return `${toDateDMY(d)} ${toTimeStr(d)}`;
}

// "dd/mm/yyyy HH:mm:ss" — for sources (DTC) that report second precision.
export function toDateTimeDMYSec(d: Date): string {
  const p = bangkokParts(d);
  return `${toDateTimeDMY(d)}:${String(p.second).padStart(2, "0")}`;
}

// The day-of-month, in Bangkok time (for matching an event to a calendar
// grid cell without re-deriving the full date string).
export function bangkokDayOfMonth(d: Date): number {
  return bangkokParts(d).day;
}

// The hour of day (0-23), in Bangkok time — for classifying a timestamp
// by time-of-day (e.g. shift-type inference) without the server's own TZ
// leaking in.
export function bangkokHour(d: Date): number {
  return bangkokParts(d).hour;
}

// [start, end) UTC instants covering one Bangkok calendar day.
export function bangkokDayRange(dateStr: string): { start: Date; end: Date } {
  const start = bangkokMidnight(dateStr);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

// Today's date, in Bangkok time — not the server process's local date.
export function todayBangkok(): string {
  return toDateStr(new Date());
}
