// `date.toISOString().slice(0, 10)` converts to UTC first, which silently
// shifts the calendar date backwards in any timezone ahead of UTC (e.g.
// Thailand, UTC+7 — local midnight Dec 1 becomes "2026-11-30" once
// converted to UTC). Every "YYYY-MM-DD" string in this app should come
// from this instead, which reads the date in local time, matching how
// the date was likely typed/intended in the first place.
export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
