"use client";

import { useEffect, useState } from "react";

type OrderedEmployee = { id: string; name: string };

export default function DriverOrderModal({ site, onClose, onSaved }: { site: string; onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<OrderedEmployee[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setLoadError(null);
    fetch(`/api/employee-order?site=${encodeURIComponent(site)}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: { employees: OrderedEmployee[] } = await response.json();
        if (!cancelled) setItems(data.employees);
      })
      .catch(() => { if (!cancelled) setLoadError("Could not load drivers for this CPO."); });
    return () => { cancelled = true; };
  }, [site]);

  function move(index: number, delta: number) {
    setItems((prev) => {
      if (!prev) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function reorderByDrag(from: number, to: number) {
    if (from === to) return;
    setItems((prev) => {
      if (!prev) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  async function save() {
    if (!items) return;
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch("/api/employee-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site, employeeIds: items.map((item) => item.id) }),
      });
      if (!response.ok) throw new Error();
      onSaved();
      onClose();
    } catch {
      setSaveError("Could not save the new order. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={`Reorder drivers · ${site}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="flex max-h-[85vh] w-full max-w-md flex-col gap-3 rounded-xl bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-950">Reorder drivers · {site}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md border border-slate-300 px-2 py-1 text-sm">✕</button>
        </div>
        <p className="text-xs text-slate-500">Drag drivers, or use the arrows, to set how they appear together in the Shift Planner for this CPO.</p>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200">
          {items === null ? (
            <p role={loadError ? "alert" : undefined} className="p-3 text-sm text-slate-600">{loadError ?? "Loading…"}</p>
          ) : items.length === 0 ? (
            <p className="p-3 text-sm text-slate-600">No active drivers in this CPO.</p>
          ) : (
            <ol>
              {items.map((item, index) => (
                <li key={item.id} draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => { if (dragIndex !== null) reorderByDrag(dragIndex, index); setDragIndex(null); }}
                  onDragEnd={() => setDragIndex(null)}
                  className={`flex items-center gap-2 border-b border-slate-100 p-2 last:border-b-0 ${dragIndex === index ? "bg-blue-50" : ""}`}>
                  <span aria-hidden="true" className="cursor-grab select-none text-slate-400">⠿</span>
                  <span className="w-5 text-xs text-slate-400">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-900">{item.name} <span className="text-xs text-slate-500">· {item.id}</span></span>
                  <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up"
                    className="rounded-md border border-slate-300 px-1.5 py-1 text-xs disabled:opacity-30">↑</button>
                  <button type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)} aria-label="Move down"
                    className="rounded-md border border-slate-300 px-1.5 py-1 text-xs disabled:opacity-30">↓</button>
                </li>
              ))}
            </ol>
          )}
        </div>
        {saveError && <p role="alert" className="text-xs font-semibold text-rose-700">{saveError}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700">Cancel</button>
          <button type="button" disabled={!items || items.length === 0 || saving} onClick={save}
            className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : "Save order"}</button>
        </div>
      </div>
    </div>
  );
}
