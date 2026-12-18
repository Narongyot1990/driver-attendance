"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageDataQuery } from "@/lib/page-data";
import { todayBangkok } from "@/lib/date";
import { daysInPlannerMonth, shiftPlanCodes, type ShiftPlanCode } from "@/lib/shift-planner";
import type { ShiftPlannerData } from "@/lib/shift-planner-data";
import { OverviewMultiSelect } from "./DriverOverviewTable";
import { buttonClass, controlClass, labelClass, panelClass, primaryButtonClass, tableHeadClass, titleClass, toolbarClass, workspaceClass } from "./ui-styles";
import ShiftHistoryPanel from "./ShiftHistoryPanel";

const weekdayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Asia/Bangkok" });

type Tool = "CLEAR" | ShiftPlanCode;
type Cell = { employeeId: string; date: string };
type Selection = { r1: number; c1: number; r2: number; c2: number };
type Clipboard = { rows: number; cols: number; codes: (ShiftPlanCode | null)[][] };

function cellKey(c: Cell) {
  return `${c.employeeId}\u0000${c.date}`;
}

function normalize(sel: Selection): Selection {
  return { r1: Math.min(sel.r1, sel.r2), r2: Math.max(sel.r1, sel.r2), c1: Math.min(sel.c1, sel.c2), c2: Math.max(sel.c1, sel.c2) };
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

  // Interim stand-in for a real signed-in reviewer: a fixed role list, not
  // free text. Defaults to Dispatcher (the common case) so it doesn't need
  // picking every visit; swap for the user's actual display name once
  // real auth is in place.
  const [operator, setOperator] = useState("Dispatcher");
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const [search, setSearch] = useState("");
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const [dragEmployeeId, setDragEmployeeId] = useState<string | null>(null);
  const [dragOverEmployeeId, setDragOverEmployeeId] = useState<string | null>(null);
  // Which side of the hovered row the dragged driver would land on — drawn
  // as a line between rows, so the exact insertion point is visible before
  // the drop, not just "this row is a valid target".
  const [dropPosition, setDropPosition] = useState<"before" | "after" | null>(null);

  const painting = useRef(false);
  const paintedThisStroke = useRef(new Set<string>());
  const pending = useRef<Map<string, ShiftPlanCode | null>>(new Map());
  const tableRef = useRef<HTMLTableElement>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Selecting (drag with no tool picked) marks a block of cells to copy
  // from; pasting replicates that block's shape starting at whatever
  // single cell (or block) is selected afterwards — same employee or a
  // different one, same date or not.
  const [selection, setSelection] = useState<Selection | null>(null);
  const selecting = useRef(false);
  const clipboard = useRef<Clipboard | null>(null);
  const [hasClipboard, setHasClipboard] = useState(false);

  useEffect(() => {
    setSelection(null);
    clipboard.current = null;
    setHasClipboard(false);
  }, [month, search, selectedSites]);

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

  function applyCode(cell: Cell, code: ShiftPlanCode | null) {
    let nextEntries: Record<string, Record<string, ShiftPlanCode>> | null = null;
    setEntries((prev) => {
      const employeeEntries = { ...(prev[cell.employeeId] ?? {}) };
      if (code === null) delete employeeEntries[cell.date];
      else employeeEntries[cell.date] = code;
      nextEntries = { ...prev, [cell.employeeId]: employeeEntries };
      return nextEntries;
    });
    // Also patch the query cache, not just local state — staleTime is
    // Infinity and nothing ever refetches this query on its own, so without
    // this a remount (navigate away and back) would re-derive entries from
    // the stale pre-edit snapshot still sitting in the cache, even though
    // the save already succeeded on the server. Only a hard reload would
    // show the real value.
    if (nextEntries) {
      const applied = nextEntries;
      client.setQueryData<ShiftPlannerData>(queryKey, (old) => old && { ...old, entries: applied });
    }
    pending.current.set(cellKey(cell), code);
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(flush, 600);
  }

  function applyTool(cell: Cell) {
    applyCode(cell, tool === "CLEAR" ? null : (tool ?? null));
  }

  function cellFromPoint(x: number, y: number): (Cell & { r: number; c: number }) | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-employee][data-date]");
    if (!el) return null;
    return { employeeId: el.dataset.employee!, date: el.dataset.date!, r: Number(el.dataset.row), c: Number(el.dataset.col) };
  }

  function startPaint(event: React.PointerEvent) {
    if (!editing) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    event.preventDefault();
    if (tool) {
      if (!operator.trim()) return;
      painting.current = true;
      paintedThisStroke.current = new Set([cellKey(cell)]);
      applyTool(cell);
    } else {
      selecting.current = true;
      setSelection({ r1: cell.r, c1: cell.c, r2: cell.r, c2: cell.c });
    }
  }

  function movePaint(event: React.PointerEvent) {
    if (painting.current) {
      const cell = cellFromPoint(event.clientX, event.clientY);
      if (!cell) return;
      const key = cellKey(cell);
      if (paintedThisStroke.current.has(key)) return;
      paintedThisStroke.current.add(key);
      applyTool(cell);
    } else if (selecting.current) {
      const cell = cellFromPoint(event.clientX, event.clientY);
      if (!cell) return;
      setSelection((prev) => prev && { ...prev, r2: cell.r, c2: cell.c });
    }
  }

  function endPaint() {
    if (painting.current) {
      painting.current = false;
      flush();
    }
    selecting.current = false;
  }

  useEffect(() => {
    document.addEventListener("pointerup", endPaint);
    return () => document.removeEventListener("pointerup", endPaint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flush]);

  const copySelection = useCallback(() => {
    if (!selection) return;
    const { r1, c1, r2, c2 } = normalize(selection);
    const codes: (ShiftPlanCode | null)[][] = [];
    for (let r = r1; r <= r2; r++) {
      const emp = employees[r];
      const row: (ShiftPlanCode | null)[] = [];
      for (let c = c1; c <= c2; c++) row.push(emp ? (entries[emp.id]?.[days[c]] ?? null) : null);
      codes.push(row);
    }
    clipboard.current = { rows: r2 - r1 + 1, cols: c2 - c1 + 1, codes };
    setHasClipboard(true);
  }, [selection, employees, entries, days]);

  const pasteClipboard = useCallback(() => {
    const clip = clipboard.current;
    if (!clip || !selection || !operator.trim()) return;
    const { r1, c1 } = normalize(selection);
    for (let dr = 0; dr < clip.rows; dr++) {
      const emp = employees[r1 + dr];
      if (!emp) continue;
      for (let dc = 0; dc < clip.cols; dc++) {
        const date = days[c1 + dc];
        if (!date) continue;
        applyCode({ employeeId: emp.id, date }, clip.codes[dr][dc]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, employees, days, operator]);

  // Drag-to-reorder: the handle next to a driver's name is only draggable
  // while Editing is on. A drop is only honored onto another row in the
  // *same* CPO (including two drivers who both have no CPO yet) — sortIndex
  // ordering only ever means anything within one group, so cross-group
  // drops are simply rejected (dragOver never calls preventDefault for
  // them, which is also what gives the browser's own "not allowed" cursor
  // for free).
  //
  // dragEmployeeId is tracked in a ref, not just state: dragover fires on
  // the very next row the pointer touches essentially immediately after
  // dragstart, often before React has committed the state update from
  // handleDragStart — reading stale state there would wrongly treat the
  // first row(s) of a perfectly valid drag as unknown/no-drop.
  const dragEmployeeRef = useRef<string | null>(null);
  const dropPositionRef = useRef<"before" | "after" | null>(null);

  function handleDragStart(employeeId: string) {
    dragEmployeeRef.current = employeeId;
    setDragEmployeeId(employeeId);
  }

  function handleDragEnd() {
    dragEmployeeRef.current = null;
    dropPositionRef.current = null;
    setDragEmployeeId(null);
    setDragOverEmployeeId(null);
    setDropPosition(null);
  }

  function handleDragOver(event: React.DragEvent, targetEmployee: ShiftPlannerData["employees"][number]) {
    const dragEmployee = data?.employees.find((e) => e.id === dragEmployeeRef.current);
    if (!dragEmployee || dragEmployee.site !== targetEmployee.site) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const position = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    dropPositionRef.current = position;
    setDragOverEmployeeId(targetEmployee.id);
    setDropPosition(position);
  }

  function handleDrop(targetEmployee: ShiftPlannerData["employees"][number]) {
    const dragId = dragEmployeeRef.current;
    const position = dropPositionRef.current ?? "before";
    dragEmployeeRef.current = null;
    dropPositionRef.current = null;
    setDragEmployeeId(null);
    setDragOverEmployeeId(null);
    setDropPosition(null);
    const current = data?.employees;
    if (!dragId || !current || dragId === targetEmployee.id) return;
    const dragEmployee = current.find((e) => e.id === dragId);
    if (!dragEmployee || dragEmployee.site !== targetEmployee.site) return;
    const site = dragEmployee.site;

    const siteIds = current.filter((e) => e.site === site).map((e) => e.id);
    const fromIndex = siteIds.indexOf(dragId);
    let toIndex = siteIds.indexOf(targetEmployee.id);
    if (position === "after") toIndex += 1;
    const withoutDragged = siteIds.filter((id) => id !== dragId);
    const insertAt = fromIndex < toIndex ? toIndex - 1 : toIndex;
    const reorderedSiteIds = [...withoutDragged];
    reorderedSiteIds.splice(insertAt, 0, dragId);

    // Rebuild the full list, substituting this site's block with its new
    // order and leaving every other site's rows exactly where they were.
    let cursor = 0;
    const bySiteId = new Map(reorderedSiteIds.map((id, index) => [id, index]));
    const reordered = current.filter((e) => e.site === site).slice().sort((a, b) => bySiteId.get(a.id)! - bySiteId.get(b.id)!);
    const result = current.map((e) => (e.site === site ? reordered[cursor++] : e));
    client.setQueryData<ShiftPlannerData>(queryKey, (old) => old && { ...old, employees: result });

    void fetch("/api/employee-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site, employeeIds: reorderedSiteIds }),
    }).then(async (response) => {
      if (!response.ok) setSaveError("Could not save the new driver order. Reload and try again.");
    }).catch(() => setSaveError("Could not save the new driver order. Reload and try again."));
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!editing || !(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      if (event.key === "c") { event.preventDefault(); copySelection(); }
      else if (event.key === "v") { event.preventDefault(); pasteClipboard(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [editing, copySelection, pasteClipboard]);

  const toneByCode = Object.fromEntries(shiftPlanCodes.map((c) => [c.code, c.tone]));

  // Fixed summary rows: distinct active drivers in the current CPO/search
  // scope, counted per calendar start date — a night shift is only ever
  // counted on the date it starts, never again as a second shift the
  // morning it ends. A blank cell is unplanned, not off duty: it means no
  // one has recorded what that driver is doing that day yet.
  const summaries = useMemo(() => days.map((date) => {
    let dayShift = 0, nightShift = 0, off = 0, leave = 0, unplanned = 0;
    for (const employee of employees) {
      const code = entries[employee.id]?.[date];
      if (code === "DS") dayShift++;
      else if (code === "NS") nightShift++;
      else if (code === "OFF") off++;
      else if (code === "AN" || code === "SL" || code === "PL") leave++;
      else unplanned++;
    }
    return { dayShift, nightShift, total: dayShift + nightShift, off, leave, unplanned };
  }), [days, employees, entries]);
  const summaryRows: { label: string; key: keyof (typeof summaries)[number]; bold?: boolean }[] = [
    { label: "Day shift", key: "dayShift" },
    { label: "Night shift", key: "nightShift" },
    { label: "Total working", key: "total", bold: true },
    { label: "Off duty", key: "off" },
    { label: "Leave", key: "leave" },
    { label: "Unplanned", key: "unplanned" },
  ];
  const today = todayBangkok();
  const summaryCell = "sticky align-middle transition-[top] duration-300 ease-in-out motion-reduce:transition-none";
  const summaryContent = "flex h-[var(--planner-summary-row-height)] items-center overflow-hidden shadow-[inset_0_-1px_0_#e2e8f0] transition-[height] duration-300 ease-in-out motion-reduce:transition-none";

  return (
    <main className={`${workspaceClass} h-dvh min-h-0 flex-none overflow-hidden`}>
      <header className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h1 className={titleClass}>Shift Planner</h1>
          <span className="text-xs text-[#405b78]">Planned roster</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className={`${buttonClass} inline-flex items-center gap-1.5`}
            aria-expanded={summaryExpanded} aria-controls={summaryRows.map(({ key }) => `planner-summary-${key}`).join(" ")}
            onClick={() => setSummaryExpanded((expanded) => !expanded)}>
            Shift summary
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
              className={`transition-transform duration-300 ease-in-out motion-reduce:transition-none ${summaryExpanded ? "rotate-180" : ""}`}>
              <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className={buttonClass} onClick={() => setShowHistory(true)}>History</button>
        </div>
      </header>
      <div className={`${toolbarClass} flex shrink-0 flex-wrap items-end gap-2`}>
        <div>
          <label htmlFor="planner-month" className={labelClass}>Month</label>
          <input id="planner-month" type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} className={controlClass} />
        </div>
        <div>
          <label htmlFor="planner-operator" className={labelClass}>Your name</label>
          <select id="planner-operator" value={operator} onChange={(event) => setOperator(event.target.value)} className={`${controlClass} w-32`}>
            {["Admin", "Dispatcher", "Site Leader"].map((role) => <option key={role}>{role}</option>)}
          </select>
        </div>
        <OverviewMultiSelect label="CPO" allLabel="All CPOs" options={data?.sites ?? []} selected={selectedSites} onChange={setSelectedSites} />
        <div className="min-w-36 flex-1">
          <label htmlFor="planner-search" className={labelClass}>Search</label>
          <input id="planner-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name / FLS ID" className={`${controlClass} w-full`} />
        </div>
      </div>
      {showHistory && <ShiftHistoryPanel onClose={() => setShowHistory(false)} />}

      <div className={`${panelClass} flex shrink-0 flex-wrap items-center gap-1.5 px-2 py-1.5`}>
        <button type="button" aria-pressed={editing} onClick={() => { setEditing((v) => !v); if (editing) { setTool(null); setSelection(null); } }}
          className={editing ? primaryButtonClass : buttonClass}>
          {editing ? "Editing: On" : "Editing: Off"}
        </button>
        <span className="h-6 w-px bg-slate-300" aria-hidden="true" />
        <button type="button" disabled={!editing} aria-pressed={tool === "CLEAR"} onClick={() => { setTool(tool === "CLEAR" ? null : "CLEAR"); setSelection(null); }}
          className={`${buttonClass} aria-pressed:border-[#1467b1] aria-pressed:bg-[#eaf3fc] aria-pressed:text-[#175484]`}>
          Clear
        </button>
        {shiftPlanCodes.map(({ code, label, tone }) => (
          <button key={code} type="button" disabled={!editing} title={label} aria-pressed={tool === code} onClick={() => { setTool(tool === code ? null : code); setSelection(null); }}
            className={`h-9 rounded-md border px-2.5 text-xs font-semibold disabled:opacity-50 ${tool === code ? "border-[#1467b1] ring-1 ring-[#1467b1]" : "border-[#cbd9ea] enabled:hover:brightness-95"} ${tone}`}>
            {code}
          </button>
        ))}
        <span className="h-6 w-px bg-slate-300" aria-hidden="true" />
        <button type="button" disabled={!editing || !selection} onClick={() => { setTool(null); copySelection(); }}
          className={buttonClass}>
          Copy
        </button>
        <button type="button" disabled={!editing || !hasClipboard || !selection || !operator.trim()} onClick={() => { setTool(null); pasteClipboard(); }}
          className={buttonClass}>
          Paste{hasClipboard ? ` (${clipboard.current?.rows ?? 0}×${clipboard.current?.cols ?? 0})` : ""}
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="h-6 w-px bg-slate-300" aria-hidden="true" />
          <span className="text-[11px] font-semibold text-slate-500">Legend</span>
          {shiftPlanCodes.map(({ code, label, tone }) => (
            <span key={code} title={label} className={`inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>{code}</span>
          ))}
        </div>
      </div>
      {(editing || saveError) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 px-0.5 text-xs">
          {editing && !operator.trim() && <span className="font-medium text-amber-700">Enter your name to start editing.</span>}
          {editing && operator.trim() && !tool && !selection && <span className="text-slate-500">Pick a tool and drag to paint, or drag with no tool to select cells to copy. Drag the ⠿ handle to reorder a driver within its CPO.</span>}
          {editing && selection && <span className="text-slate-500">Selected — Copy (Ctrl+C), then select a cell and Paste (Ctrl+V).</span>}
          {saveError && <span role="alert" className="font-semibold text-rose-700">{saveError}</span>}
        </div>
      )}

      <div className={`${panelClass} min-h-0 flex-1 overflow-auto`}
        onPointerDown={startPaint} onPointerMove={movePaint} style={{ touchAction: editing ? "none" : undefined }}>
        <table ref={tableRef} className={`w-full table-fixed border-separate border-spacing-0 text-xs select-none ${summaryExpanded ? "[--planner-summary-row-height:2rem]" : "[--planner-summary-row-height:0rem]"}`}>
          <colgroup>
            <col className="w-40" />
            <col className="w-14" />
            {days.map((d) => <col key={d} className="w-9" />)}
          </colgroup>
          <thead className={tableHeadClass}>
            <tr>
              <th scope="col" className={`${tableHeadClass} sticky top-0 left-0 z-30 h-8 border-b border-r border-[#dce6f1] px-2 text-left align-middle font-medium`}>Driver / ID</th>
              <th scope="col" className={`${tableHeadClass} sticky top-0 left-40 z-30 h-8 border-b border-r border-[#dce6f1] px-1 text-left align-middle font-medium`}>CPO</th>
              {days.map((d) => {
                const dayNum = Number(d.slice(-2));
                const weekday = weekdayShort.format(new Date(`${d}T00:00:00+07:00`));
                const isToday = d === today;
                return (
                  <th key={d} scope="col" className={`sticky top-0 z-10 h-8 border-b border-[#dce6f1] px-0.5 text-center align-middle font-medium leading-tight ${isToday ? "border-x border-x-[#cbd9ea] bg-[#eaf3fc] text-[#175484]" : weekday === "Sat" || weekday === "Sun" ? "bg-[#eaf0f7] text-[#405b78]" : tableHeadClass}`}>
                    <div>{dayNum}</div>
                    <div className="text-[9px] font-normal">{weekday}</div>
                  </th>
                );
              })}
            </tr>
            {summaryRows.map(({ label, key, bold }, rowIndex) => {
              // Animate each sticky offset in step with the preceding rows.
              const top = `calc(2rem + ${rowIndex} * var(--planner-summary-row-height))`;
              // "Total working" gets the spec's green emphasis — it is the
              // headline number dispatchers scan for first.
              const bg = bold ? "bg-emerald-50" : "bg-slate-50";
              const text = bold ? "text-emerald-900" : "text-slate-700";
              return (
                <tr key={key} id={`planner-summary-${key}`} aria-hidden={!summaryExpanded}>
                  <th scope="row" style={{ top }} className={`${summaryCell} left-0 z-30 border-r border-slate-200 p-0 text-left font-semibold ${bg} ${bold ? text : "text-slate-600"}`}>
                    <div className={`${summaryContent} px-2`}><span className="truncate">{label}</span></div>
                  </th>
                  <td style={{ top }} className={`${summaryCell} left-40 z-30 border-r border-slate-200 p-0 ${bg}`}><div className={summaryContent} /></td>
                  {summaries.map((count, c) => {
                    const isToday = days[c] === today;
                    return (
                      <td key={days[c]} style={{ top }} className={`${summaryCell} z-10 p-0 text-center tabular-nums ${isToday ? "border-x border-x-blue-200 bg-blue-50" : bg} ${bold ? "font-bold text-emerald-900" : text}`}>
                        <div className={`${summaryContent} justify-center`}>{count[key]}</div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </thead>
          <tbody>
            {employees.map((employee, r) => {
              const isNewSiteGroup = r > 0 && employees[r - 1].site !== employee.site;
              const dropTarget = dragOverEmployeeId === employee.id;
              // The insertion line: a solid bar on whichever edge of this
              // row the drop would land on, so the exact slot is visible
              // before letting go — not just "somewhere in this row".
              const insertionClass = dropTarget
                ? dropPosition === "before" ? "border-t-2 border-t-blue-600" : "border-b-2 border-b-blue-600"
                : "";
              const isDragSource = dragEmployeeId === employee.id;
              return (
              <tr key={employee.id} className={`group h-9 hover:bg-slate-50 ${isNewSiteGroup ? "border-t-2 border-t-slate-300" : ""} ${isDragSource ? "opacity-40" : ""}`}
                onDragOver={(event) => handleDragOver(event, employee)}
                onDrop={(event) => { event.preventDefault(); handleDrop(employee); }}
                onDragLeave={() => { setDragOverEmployeeId((id) => (id === employee.id ? null : id)); setDropPosition(null); }}>
                <th scope="row" className={`sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-2 text-left font-normal ${insertionClass}`}>
                  <div className="flex items-center gap-1">
                    {editing && (
                      <span draggable title="Drag to reorder within this CPO" aria-hidden="true"
                        onDragStart={() => handleDragStart(employee.id)}
                        onDragEnd={handleDragEnd}
                        className="shrink-0 cursor-grab text-sm text-slate-300 opacity-0 group-hover:opacity-100 active:cursor-grabbing">⠿</span>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900" title={employee.name}>{employee.name}</div>
                      <div className="truncate text-[10px] text-slate-500">{employee.id}</div>
                    </div>
                  </div>
                </th>
                <td className={`sticky left-40 z-10 border-b border-r border-slate-100 bg-white px-1 text-slate-600 ${insertionClass}`}>{employee.site ?? "—"}</td>
                {days.map((date, c) => {
                  const code = entries[employee.id]?.[date];
                  const sel = selection && normalize(selection);
                  const selected = sel && r >= sel.r1 && r <= sel.r2 && c >= sel.c1 && c <= sel.c2;
                  const isToday = date === today;
                  return (
                    <td key={date} data-employee={employee.id} data-date={date} data-row={r} data-col={c}
                      className={`border-b border-slate-100 text-center align-middle ${editing ? "cursor-pointer" : ""} ${isToday ? "border-x border-x-blue-200 bg-blue-50/70" : ""} ${selected ? "outline outline-2 -outline-offset-2 outline-blue-600 bg-blue-50" : ""} ${insertionClass}`}>
                      {code && <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${toneByCode[code]}`}>{code}</span>}
                    </td>
                  );
                })}
              </tr>
              );
            })}
            {employees.length === 0 && (
              <tr><td colSpan={2 + days.length} className="p-3 text-center text-slate-500">{query.isFetching ? "Loading…" : "No drivers match the selection."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
