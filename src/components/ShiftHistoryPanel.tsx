"use client";

import { useEffect, useState } from "react";
import { bangkokMidnight, toTimeStr } from "@/lib/date";
import type { ShiftPlanChangeRow } from "@/lib/shift-planner-data";

// "18-Dec-2026" — the exact style asked for, distinct from the app's usual
// dd/mm/yyyy convention, so built locally rather than added to the shared
// date helpers.
const histDateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
function histDate(d: Date) {
  return histDateFormat.format(d).replace(/ /g, "-");
}

function relativeTime(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h ago`;
  if (hours > 0) return `${hours}h ${mins} mins ago`;
  return `${mins} mins ago`;
}

function describe(change: ShiftPlanChangeRow) {
  if (change.previousCode === null) return `Add: ${change.newCode}`;
  if (change.newCode === null) return `Removed: ${change.previousCode}`;
  return `Revised: ${change.previousCode} → ${change.newCode}`;
}

function HistoryCard({ change }: { change: ShiftPlanChangeRow }) {
  const changedAt = new Date(change.changedAt);
  return (
    <li className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
      <div className="flex items-start justify-between gap-2 text-slate-500">
        <span>{histDate(changedAt)} {toTimeStr(changedAt)}</span>
        <span className="shrink-0 font-medium text-slate-400">{relativeTime(change.changedAt)}</span>
      </div>
      <div className="text-slate-500">by {change.operator}</div>
      <div className="mt-1.5 font-semibold text-slate-900">{change.employeeId} · {change.employeeName}</div>
      <div className="text-slate-500">{histDate(bangkokMidnight(change.date))}</div>
      <div className="mt-1 font-semibold text-slate-800">{describe(change)}</div>
    </li>
  );
}

export default function ShiftHistoryPanel({ onClose }: { onClose: () => void }) {
  const [changes, setChanges] = useState<ShiftPlanChangeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/shift-planner/history?limit=50", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: { changes: ShiftPlanChangeRow[] } = await response.json();
        if (!cancelled) setChanges(data.changes);
      })
      .catch(() => { if (!cancelled) setError("Could not load history."); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Shift Planner history" className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/20" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-sm flex-col gap-2.5 overflow-hidden bg-white p-3 shadow-xl">
        <div className="flex shrink-0 items-center justify-between">
          <h2 className="text-sm font-bold text-slate-950">History</h2>
          <button type="button" onClick={onClose} aria-label="Close history" className="rounded-md border border-slate-300 px-2 py-1 text-sm">✕</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {changes === null ? (
            <p role={error ? "alert" : undefined} className="p-2 text-sm text-slate-600">{error ?? "Loading…"}</p>
          ) : changes.length === 0 ? (
            <p className="p-2 text-sm text-slate-600">No changes recorded yet.</p>
          ) : (
            <ul className="space-y-2">{changes.map((change) => <HistoryCard key={change.id} change={change} />)}</ul>
          )}
        </div>
      </div>
    </div>
  );
}
