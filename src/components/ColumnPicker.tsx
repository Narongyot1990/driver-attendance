"use client";

import { useEffect, useState } from "react";
import { allColumnKeys, columnDefaults, columnGroups, mandatoryColumns, type ColumnMode } from "@/lib/attendance/columns";

const STORAGE_KEY = "attendance-columns-v1";

function loadPrefs(mode: ColumnMode): string[] {
  if (typeof window === "undefined") return columnDefaults[mode];
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    const keys = saved?.[mode];
    if (Array.isArray(keys)) return keys.filter((k): k is string => allColumnKeys(mode).includes(k));
  } catch {
    // ignore malformed storage, fall back to defaults
  }
  return columnDefaults[mode];
}

function savePrefs(mode: ColumnMode, keys: string[]) {
  if (typeof window === "undefined") return;
  try {
    const all = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...all, [mode]: keys }));
  } catch {
    // storage unavailable (private mode, quota) — preference just won't persist
  }
}

// Visible columns for a mode: the mandatory identity columns are always
// shown, plus whatever the user has selected (or the recommended default
// set, the first time).
export function useVisibleColumns(mode: ColumnMode) {
  const [selected, setSelected] = useState<string[]>(() => columnDefaults[mode]);
  useEffect(() => setSelected(loadPrefs(mode)), [mode]);

  function toggle(key: string, on: boolean) {
    setSelected((prev) => {
      const next = on ? [...prev, key] : prev.filter((k) => k !== key);
      savePrefs(mode, next);
      return next;
    });
  }
  function applyPreset(preset: "default" | "all") {
    const next = preset === "all" ? allColumnKeys(mode) : columnDefaults[mode];
    setSelected(next);
    savePrefs(mode, next);
  }

  const mandatory = mandatoryColumns[mode];
  const visible = columnGroups[mode]
    .flatMap(([, cols]) => cols)
    .filter(([key]) => mandatory.includes(key) || selected.includes(key));

  return { visible, selected, toggle, applyPreset, mandatory };
}

export default function ColumnPicker({ mode, state }: { mode: ColumnMode; state: ReturnType<typeof useVisibleColumns> }) {
  const { visible, selected, toggle, applyPreset, mandatory } = state;

  return (
    <details className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-[#cbd9ea] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true">☷</span> Columns <span className="font-normal text-[#405b78]">{visible.length} visible</span> <span aria-hidden="true">⌄</span>
      </summary>
      <div className="absolute top-full right-0 z-30 mt-1 w-72 max-h-[70dvh] overflow-y-auto rounded-lg border border-[#cbd9ea] bg-white p-2.5 text-xs text-slate-900 shadow-lg">
        <div className="mb-2 flex items-center justify-between gap-2">
          <b>Choose visible columns</b>
          <span className="text-[10px] text-[#405b78]">Saved locally</span>
        </div>
        <div className="mb-2 flex gap-1.5">
          <button type="button" className="rounded-md border border-[#cbd9ea] bg-white px-2 py-1 text-[11px] font-semibold hover:bg-[#edf5fc]" onClick={() => applyPreset("default")}>Recommended</button>
          <button type="button" className="rounded-md border border-[#cbd9ea] bg-white px-2 py-1 text-[11px] font-semibold hover:bg-[#edf5fc]" onClick={() => applyPreset("all")}>All columns</button>
        </div>
        {columnGroups[mode].map(([group, cols]) => (
          <div key={group} className="mb-2">
            <div className="mb-1 text-[11px] font-semibold tracking-wide text-[#405b78] uppercase">{group}</div>
            {cols.map(([key, header]) => {
              const isMandatory = mandatory.includes(key);
              return (
                <label key={key} className={`flex items-center gap-2 rounded-md px-1.5 py-1 ${isMandatory ? "text-slate-400" : "hover:bg-[#edf5fc]"}`}>
                  <input
                    type="checkbox"
                    className="size-3.5 accent-[#1467b1]"
                    checked={isMandatory || selected.includes(key)}
                    disabled={isMandatory}
                    onChange={(event) => toggle(key, event.target.checked)}
                  />
                  {header}
                </label>
              );
            })}
          </div>
        ))}
      </div>
    </details>
  );
}
