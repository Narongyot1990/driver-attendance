"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageDataQuery } from "@/lib/page-data";
import { daysInPlannerMonth, shiftPlanCodes, type ShiftPlanCode } from "@/lib/shift-planner";
import type { ShiftPlannerData } from "@/lib/shift-planner-data";
import { OverviewMultiSelect } from "./DriverOverviewTable";

const field = "h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-blue-600";
const weekdayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Asia/Bangkok" });

type Tool = "CLEAR" | ShiftPlanCode;
type Cell = { employeeId: string; date: string };

function cellKey(c: Cell) {
  return `${c.employeeId}\u0000${c.date}`;
}

export default function ShiftPlannerView({ currentMonth }: { currentMonth: string }) {
  const client = useQueryClient();
  const [month, setMonth] = useState(currentMonth);
  const queryKey = useMemo(() => ["shift-planner", month], [month]);
  const query = useQuery(pageDataQuery<ShiftPlannerData>(client, queryKey, `/api/shift-planner?month=${month}`));
  const data = query.data;

  const [entries, setEntries] = useState<Record<string, Record<string, ShiftPlanCode>>>({});
  useEffect(() => {
    if (data) setEntries(data.entries);
  }, [data]);

  const [operator, setOperator] = useState("");
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const [search, setSearch] = useState("");
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);

  const painting = useRef(false);
  const paintedThisStroke = useRef(new Set<string>());
  const pending = useRef<Map<string, ShiftPlanCode | null>>(new Map());
  const tableRef = useRef<HTMLTableElement>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const days = useMemo(() => daysInPlannerMonth(month), [month]);
  const employees = useMemo(() => {
    const query_ = search.trim().toLowerCase();
    return (data?.employees ?? []).filter((e) =>
      (!selectedSites.length || (e.site !== null && selectedSites.includes(e.site))) &&
      (!query_ || e.name.toLowerCase().includes(query_) || e.id.toLowerCase().includes(query_)));
  }, [data, search, selectedSites]);

  const flush = useCallback(() => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = null;
    if (pending.current.size === 0) return;
    const cells = [...pending.current.entries()].map(([key, code]) => {
      const [employeeId, date] = key.split("\u0000");
      return { employeeId, date, code };
    });
    pending.current = new Map();
    void fetch("/api/shift-planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operator, cells }),
    }).then(async (response) => {
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setSaveError(body?.error ?? "Could not save. Reload and try again.");
      }
    }).catch(() => setSaveError("Could not save. Reload and try again."));
  }, [operator]);

  function applyTool(cell: Cell) {
    const code = tool === "CLEAR" ? null : (tool ?? null);
    setEntries((prev) => {
      const employeeEntries = { ...(prev[cell.employeeId] ?? {}) };
      if (code === null) delete employeeEntries[cell.date];
      else employeeEntries[cell.date] = code;
      return { ...prev, [cell.employeeId]: employeeEntries };
    });
    pending.current.set(cellKey(cell), code);
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(flush, 600);
  }

  function cellFromPoint(x: number, y: number): Cell | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-employee][data-date]");
    if (!el) return null;
    return { employeeId: el.dataset.employee!, date: el.dataset.date! };
  }

  function startPaint(event: React.PointerEvent) {
    if (!editing || !tool || !operator.trim()) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    event.preventDefault();
    painting.current = true;
    paintedThisStroke.current = new Set([cellKey(cell)]);
    applyTool(cell);
  }

  function movePaint(event: React.PointerEvent) {
    if (!painting.current) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    const key = cellKey(cell);
    if (paintedThisStroke.current.has(key)) return;
    paintedThisStroke.current.add(key);
    applyTool(cell);
  }

  function endPaint() {
    if (!painting.current) return;
    painting.current = false;
    flush();
  }

  useEffect(() => {
    document.addEventListener("pointerup", endPaint);
    return () => document.removeEventListener("pointerup", endPaint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flush]);

  const toneByCode = Object.fromEntries(shiftPlanCodes.map((c) => [c.code, c.tone]));

  return (
    <main className="flex h-dvh min-h-0 w-full flex-col gap-3 overflow-hidden px-3 py-3 sm:px-5 sm:py-4">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-950">Shift Planner</h1>
          <p className="text-xs text-slate-500">Forward-looking roster — planned intent, not actual attendance.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Month
            <input type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Your name (required to save)
            <input type="text" value={operator} onChange={(event) => setOperator(event.target.value)} placeholder="Reviewer name" className={`${field} w-40`} />
          </label>
          <OverviewMultiSelect label="CPO" allLabel="All CPOs" options={data?.sites ?? []} selected={selectedSites} onChange={setSelectedSites} />
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Search
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name / FLS ID" className={`${field} w-40`} />
          </label>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
        <button type="button" aria-pressed={editing} onClick={() => { setEditing((v) => !v); if (editing) setTool(null); }}
          className={`h-9 rounded-md px-3 text-sm font-semibold ${editing ? "bg-blue-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"}`}>
          {editing ? "Editing: On" : "Editing: Off"}
        </button>
        <span className="mx-1 h-6 w-px bg-slate-300" aria-hidden="true" />
        <button type="button" disabled={!editing} aria-pressed={tool === "CLEAR"} onClick={() => setTool(tool === "CLEAR" ? null : "CLEAR")}
          className={`h-9 rounded-md border px-3 text-sm font-semibold disabled:opacity-40 ${tool === "CLEAR" ? "border-slate-700 bg-slate-700 text-white" : "border-slate-300 bg-white text-slate-700 enabled:hover:bg-slate-100"}`}>
          Clear
        </button>
        {shiftPlanCodes.map(({ code, label, tone }) => (
          <button key={code} type="button" disabled={!editing} title={label} aria-pressed={tool === code} onClick={() => setTool(tool === code ? null : code)}
            className={`h-9 rounded-md border px-3 text-sm font-semibold disabled:opacity-40 ${tool === code ? "border-slate-900 ring-2 ring-slate-900" : "border-slate-300 enabled:hover:brightness-95"} ${tone}`}>
            {code}
          </button>
        ))}
        {editing && !operator.trim() && <span className="text-xs font-medium text-amber-700">Enter your name to start editing.</span>}
        {editing && operator.trim() && !tool && <span className="text-xs text-slate-500">Pick a tool, then click or drag across cells.</span>}
        {saveError && <span role="alert" className="text-xs font-semibold text-rose-700">{saveError}</span>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white"
        onPointerDown={startPaint} onPointerMove={movePaint} style={{ touchAction: editing && tool ? "none" : undefined }}>
        <table ref={tableRef} className="w-full table-fixed border-separate border-spacing-0 text-xs select-none">
          <colgroup>
            <col className="w-40" />
            <col className="w-14" />
            {days.map((d) => <col key={d} className="w-9" />)}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-slate-50">
            <tr>
              <th scope="col" className="sticky left-0 z-20 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-left font-semibold text-slate-600">Driver / ID</th>
              <th scope="col" className="sticky left-40 z-20 border-b border-r border-slate-200 bg-slate-50 px-1 py-2 text-left font-semibold text-slate-600">CPO</th>
              {days.map((d) => {
                const dayNum = Number(d.slice(-2));
                const weekday = weekdayShort.format(new Date(`${d}T00:00:00+07:00`));
                return (
                  <th key={d} scope="col" className={`border-b border-slate-200 px-0.5 py-1 text-center font-medium ${weekday === "Sat" || weekday === "Sun" ? "bg-slate-100 text-slate-500" : "text-slate-600"}`}>
                    <div>{dayNum}</div>
                    <div className="text-[9px] font-normal">{weekday}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {employees.map((employee) => (
              <tr key={employee.id} className="h-9 hover:bg-slate-50">
                <th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-2 text-left font-normal">
                  <div className="truncate text-xs font-semibold text-slate-900" title={employee.name}>{employee.name}</div>
                  <div className="truncate text-[10px] text-slate-500">{employee.id}</div>
                </th>
                <td className="sticky left-40 z-10 border-b border-r border-slate-100 bg-white px-1 text-slate-600">{employee.site ?? "—"}</td>
                {days.map((date) => {
                  const code = entries[employee.id]?.[date];
                  return (
                    <td key={date} data-employee={employee.id} data-date={date}
                      className={`border-b border-slate-100 text-center align-middle ${editing && tool ? "cursor-pointer" : ""} ${code ? toneByCode[code] : ""}`}>
                      {code ?? ""}
                    </td>
                  );
                })}
              </tr>
            ))}
            {employees.length === 0 && (
              <tr><td colSpan={2 + days.length} className="p-3 text-center text-slate-500">{query.isFetching ? "Loading…" : "No drivers match the selection."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
