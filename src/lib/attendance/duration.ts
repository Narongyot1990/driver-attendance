export function formatDuration(minutes: number | null) {
  if (minutes === null) return "—";
  if (minutes > 0 && minutes < 1) return "<1m";
  const rounded = Math.round(minutes);
  return `${Math.floor(rounded / 60)}h ${String(rounded % 60).padStart(2, "0")}m`;
}

export function formatEndGap(minutes: number | null) {
  if (minutes === null || minutes < 0 || minutes >= 1_440) return "—";
  if (minutes > 0 && minutes < 1) return "<1m";
  const rounded = Math.min(Math.round(minutes), 1_439);
  return rounded < 60 ? `${rounded}m` : formatDuration(rounded);
}
