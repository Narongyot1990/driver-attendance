"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageDataQuery, useVehicleSiteSave } from "@/lib/page-data";
import { toDateTimeDMY, toDateTimeDMYSec, toTimeStr } from "@/lib/date";
import { dltActionStatuses, vehicleLiveKey, vehiclePollMs, vehicleStatus, type DltActionStatus, type DltCase, type Vehicle, type VehicleReport, type VehicleStatus } from "@/lib/vehicle-monitoring";
import VehicleDltActions, { DltStatus } from "@/components/VehicleDltActions";
import { controlClass as control, buttonClass as button, labelClass } from "./DriverOverviewTable";

const missingSite = "_unassigned";
const statuses: Record<VehicleStatus, string> = {
  "no-card": "Moving · no card data", "with-card": "Moving · card detected", "card-uncertain": "Moving · card uncertain",
  stationary: "Stationary", stale: "Stale / unknown",
};
const movingStatuses = new Set<VehicleStatus>(["no-card", "with-card", "card-uncertain"]);
type Display = VehicleStatus | "all" | "moving";
type LiveRow = VehicleReport<Vehicle>["rows"][number];
type HistoryRow = VehicleReport<DltCase>["rows"][number];
type Sort<Key extends string> = { key: Key; descending: boolean };
type LiveField = "vehicle" | "cpo" | "movement" | "card" | "gps" | "speed";
type HistoryField = "vehicle" | "cpo" | "start" | "end" | "duration" | "followUp";
type LiveEntry = { row: LiveRow; status: VehicleStatus };
type SortValue = string | number | null;

const liveFields: Record<LiveField, string> = { vehicle: "Vehicle", cpo: "CPO", movement: "Movement", card: "Card status / driver", gps: "Latest DTC GPS", speed: "Speed" };
const historyFields: Record<HistoryField, string> = { vehicle: "Vehicle", cpo: "CPO", start: "DLT start", end: "DLT end", duration: "Duration", followUp: "Follow-up" };
const descendingFirst = new Set(["gps", "speed", "start", "end", "duration"]);
const initialHistorySort: Sort<HistoryField> = { key: "start", descending: true };
const sortText = new Intl.Collator("th", { numeric: true, sensitivity: "base" });

function sortRows<Row, Key extends string>(rows: Row[], sort: Sort<Key>, values: (row: Row) => Record<Key, SortValue>) {
  return rows.map((row) => ({ row, value: values(row)[sort.key] })).sort((a, b) => {
    if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null);
    const result = typeof a.value === "number" && typeof b.value === "number" ? a.value - b.value : sortText.compare(String(a.value), String(b.value));
    return sort.descending ? -result : result;
  }).map(({ row }) => row);
}

function liveValues({ row, status }: LiveEntry): Record<LiveField, SortValue> {
  return {
    vehicle: row.registration || row.name || null,
    cpo: row.site,
    movement: status === "stale" ? null : row.motion,
    card: status === "stale" ? null : row.card === "present" ? `Card detected ${row.driverName ?? ""}` : row.card === "missing" ? "No card data" : "Uncertain",
    gps: row.observedAt ? Date.parse(row.observedAt) : null,
    speed: status === "stale" ? null : row.speed,
  };
}

function historyValues(row: HistoryRow): Record<HistoryField, SortValue> {
  return {
    vehicle: row.registration || row.name || null,
    cpo: row.site,
    start: Date.parse(row.start),
    end: row.end ? Date.parse(row.end) : null,
    duration: row.minutes,
    followUp: dltActionStatuses.indexOf(row.status),
  };
}

function nextSort<Key extends string>(current: Sort<Key> | null, key: Key): Sort<Key> {
  return { key, descending: current?.key === key ? !current.descending : descendingFirst.has(key) };
}

function vehicleMatches(row: { name: string; site: string | null; registration?: string }, cpo: string, terms: string[]) {
  const text = `${row.name} ${row.registration ?? ""}`.toLowerCase();
  return (!cpo || (row.site ?? missingSite) === cpo) && terms.every((part) => text.includes(part));
}

const cell = "px-2.5 py-1 sm:px-3";
const stamp = (value: string | null) => value ? toDateTimeDMY(new Date(value)) : "—";
const sourceStamp = (value: string | null) => value ? toDateTimeDMYSec(new Date(value)) : "—";

export default function VehicleMonitoringView({ currentMonth }: { currentMonth: string }) {
  const client = useQueryClient();
  const saveSite = useVehicleSiteSave();
  const [view, setView] = useState<"live" | "history">("live");
  const [month, setMonth] = useState(currentMonth);
  const [search, setSearch] = useState("");
  const [cpo, setCpo] = useState("");
  const [filter, setFilter] = useState<Display>("no-card");
  const [followUp, setFollowUp] = useState<DltActionStatus | "all">("all");
  const [liveSort, setLiveSort] = useState<Sort<LiveField> | null>(null);
  const [historySort, setHistorySort] = useState<Sort<HistoryField>>(initialHistorySort);
  const tableScroll = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(100);
  const [now, setNow] = useState(() => Date.now());
  const [detail, setDetail] = useState<{ mode: "live" | "history"; id: string } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const live = useQuery({ ...pageDataQuery<VehicleReport<Vehicle>>(client, vehicleLiveKey, "/api/vehicle-monitoring"),
    refetchInterval: view === "live" ? vehiclePollMs : false, refetchIntervalInBackground: false });
  const history = useQuery({ ...pageDataQuery<VehicleReport<DltCase>>(client, ["vehicle-monitoring", "history", month], `/api/vehicle-monitoring?month=${month}`),
    enabled: view === "history" && !live.isPending });
  const query = view === "live" ? live : history;
  const sites = live.data?.sites ?? history.data?.sites ?? [];
  const terms = useMemo(() => search.trim().toLowerCase().split(/\s+/), [search]);

  const current = useMemo(() => (live.data?.rows ?? []).map((row) => ({ row, status: vehicleStatus(row, now) }))
    .sort((a, b) => Number(b.status === "no-card") - Number(a.status === "no-card") ||
      (a.row.registration || a.row.name).localeCompare(b.row.registration || b.row.name, "th", { numeric: true })), [live.data, now]);
  const scope = current.filter(({ row }) => !cpo || (row.site ?? missingSite) === cpo);
  const historyMatches = useMemo(() => (history.data?.rows ?? []).filter((row) => vehicleMatches(row, cpo, terms)), [history.data, cpo, terms]);
  const scopedHistory = useMemo(() => sortRows(historyMatches.filter((row) => followUp === "all" || row.status === followUp), historySort, historyValues), [historyMatches, followUp, historySort]);
  const filteredCurrent = current.filter(({ row, status }) => vehicleMatches(row, cpo, terms) && (filter === "all" || (filter === "moving" ? movingStatuses.has(status) : status === filter)));
  const currentRows = liveSort ? sortRows(filteredCurrent, liveSort, liveValues) : filteredCurrent;
  const moving = scope.filter(({ status }) => movingStatuses.has(status)).length;
  const cards: { label: string; filter: Display; value: number }[] = [
    { label: "Moving · no card data", filter: "no-card", value: scope.filter(({ status }) => status === "no-card").length },
    { label: "Moving now", filter: "moving", value: moving },
    { label: "Stale / unknown", filter: "stale", value: scope.filter(({ status }) => status === "stale").length },
    { label: "Monitored vehicles", filter: "all", value: scope.length },
  ];
  const selectedVehicle = detail?.mode === "live" ? current.find(({ row }) => row.gpsId === detail.id)?.row : undefined;
  const selectedEvent = detail?.mode === "history" ? history.data?.rows.find(({ id }) => id === detail.id) : undefined;
  const updating = query.isFetching || (view === "history" && live.isPending);
  const count = view === "live" ? currentRows.length : scopedHistory.length;
  const available = Boolean(query.data?.fetchedAt);
  const failed = query.isError || query.data?.pullFailed;

  function sortLive(key: LiveField) {
    setLiveSort((current) => nextSort(current, key));
    tableScroll.current?.scrollTo({ top: 0 });
  }

  function sortHistory(key: HistoryField) {
    setHistorySort((current) => nextSort(current, key));
    setLimit(100);
    tableScroll.current?.scrollTo({ top: 0 });
  }

  return (
    <main className="flex h-dvh min-h-0 w-full flex-col gap-2 overflow-hidden px-3 py-3 sm:gap-3 sm:px-5 sm:py-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-950">Vehicle Monitoring</h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs tabular-nums text-slate-600" role="status">{updating ? "Pulling DTC data…" : available ? `Last pull ${stamp(query.data?.fetchedAt ?? null)} ICT` : "Awaiting DTC data"}</span>
          <button type="button" className={button} onClick={() => void query.refetch()} disabled={updating}>Pull data</button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex gap-0.5 rounded-lg border border-[#d6e2f0] bg-[#f4f7fb] p-1" aria-label="Vehicle views">
          {(["live", "history"] as const).map((mode) => <button key={mode} type="button" aria-pressed={view === mode}
            onClick={() => { setView(mode); setLimit(100); }} className={`rounded-md px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#1467b1] ${view === mode ? "bg-[#1467b1] text-white" : "text-[#405b78] hover:bg-[#eaf3fc]"}`}>
            {mode === "live" ? "Current monitoring" : "DLTReport History"}
          </button>)}
        </div>
        <span className="text-xs text-slate-600">{view === "live" ? "Auto pull every 2 min" : "DTC report 04 · through yesterday"}</span>
      </div>

      {view === "live" && <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
        {cards.map((card) => <button key={card.filter} type="button" aria-pressed={filter === card.filter} onClick={() => setFilter(card.filter)}
          className={`flex min-h-10 items-center justify-between gap-2 rounded-md border px-2.5 py-1 text-left text-xs sm:text-sm ${filter === card.filter ? "border-[#1467b1] bg-[#eaf3fc]" : "border-slate-200 bg-white hover:border-slate-400"}`}>
          <span>{card.label}</span><strong className={`text-lg tabular-nums ${card.filter === "no-card" ? "text-rose-800" : "text-slate-950"}`}>{available ? card.value : "—"}</strong>
        </button>)}
      </div>}

      <div className="flex flex-wrap items-end gap-1.5 sm:gap-2">
        <div className="min-w-40 flex-1">
          <label htmlFor="vehicle-search" className={labelClass}>Search</label>
          <input id="vehicle-search" type="search" placeholder="Search registration or vehicle" className={`${control} w-full`} value={search} onChange={(e) => { setSearch(e.target.value); setLimit(100); }} />
        </div>
        <div>
          <label htmlFor="vehicle-cpo-filter" className={labelClass}>CPO</label>
          <select id="vehicle-cpo-filter" className={`${control} max-w-36`} value={cpo} onChange={(e) => { setCpo(e.target.value); setLimit(100); }}>
            <option value="">All CPOs</option>{sites.map(({ code }) => <option key={code} value={code}>{code}</option>)}<option value={missingSite}>Unassigned</option>
          </select>
        </div>
        <div>
          <label htmlFor="vehicle-status-or-month" className={labelClass}>{view === "live" ? "Status" : "Month"}</label>
          {view === "live" ? <select id="vehicle-status-or-month" className={`${control} max-w-full`} value={filter} onChange={(e) => setFilter(e.target.value as Display)}>
            <option value="all">All vehicles</option><option value="moving">Moving now</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select> : <input id="vehicle-status-or-month" type="month" max={currentMonth} value={month} className={control}
            onChange={(e) => { if (e.target.value && e.target.value <= currentMonth) { setMonth(e.target.value); setLimit(100); } }} />}
        </div>
        {view === "live" ? <MobileSort fields={liveFields} sort={liveSort} onSort={sortLive} /> : <MobileSort fields={historyFields} sort={historySort} onSort={sortHistory} />}
      </div>

      {view === "history" && <div className="flex flex-wrap items-center gap-1.5" aria-label="Follow-up filters">
        {(["all", ...dltActionStatuses] as const).map((status) => <button type="button" key={status} aria-pressed={followUp === status}
          className={`rounded-md border px-2.5 py-1 text-xs font-medium ${followUp === status ? "border-[#1467b1] bg-[#eaf3fc] text-[#175484]" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
          onClick={() => { setFollowUp(status); setLimit(100); }}>
          {status === "all" ? "All events" : status} <span className="ml-1 tabular-nums">{history.data?.fetchedAt || historyMatches.length ? status === "all" ? historyMatches.length : historyMatches.filter((row) => row.status === status).length : "—"}</span>
        </button>)}
      </div>}

      {failed && <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">{available ? "DTC pull failed. Showing the last successful snapshot." : count ? "DTC data is unavailable. Showing saved cases." : "DTC data is temporarily unavailable."}</p>}
      <section aria-label={view === "live" ? "Current vehicles" : "DTC incident history"} className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div ref={tableScroll} className="min-h-0 flex-1 overflow-auto">
          <table className="w-full table-fixed text-left text-xs leading-4 sm:text-[13px]">
            <thead className="sticky top-0 z-10 bg-slate-100 text-xs font-semibold leading-6 text-slate-700">
              {view === "live" ? <tr>
                <SortHeader column="vehicle" sort={liveSort} onSort={sortLive} className="w-[38%] md:w-[23%]">Vehicle / registration</SortHeader>
                <SortHeader column="cpo" sort={liveSort} onSort={sortLive} className="w-[22%] md:w-[12%]">CPO</SortHeader>
                <SortHeader column="movement" sort={liveSort} onSort={sortLive} className="hidden lg:table-cell">Movement</SortHeader>
                <SortHeader column="card" sort={liveSort} onSort={sortLive}><span className="lg:hidden">Status / driver</span><span className="hidden lg:inline">Card status / driver</span></SortHeader>
                <SortHeader column="gps" sort={liveSort} onSort={sortLive} className="hidden w-[25%] md:table-cell">Latest DTC GPS (ICT)</SortHeader>
                <SortHeader column="speed" sort={liveSort} onSort={sortLive} className="hidden w-[12%] lg:table-cell">Speed</SortHeader>
              </tr> : <tr>
                <SortHeader column="vehicle" sort={historySort} onSort={sortHistory} className="w-[35%] md:w-[23%]">Vehicle</SortHeader>
                <SortHeader column="cpo" sort={historySort} onSort={sortHistory} className="w-[20%] md:w-[10%]">CPO</SortHeader>
                <SortHeader column="start" sort={historySort} onSort={sortHistory} className="hidden md:table-cell">DLT start (ICT)</SortHeader>
                <SortHeader column="end" sort={historySort} onSort={sortHistory} className="hidden lg:table-cell">DLT end (ICT)</SortHeader>
                <SortHeader column="duration" sort={historySort} onSort={sortHistory} className="hidden w-[10%] lg:table-cell">Duration</SortHeader>
                <SortHeader column="followUp" sort={historySort} onSort={sortHistory} className="w-[45%] md:w-[18%]">Follow-up</SortHeader>
              </tr>}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {view === "live" ? currentRows.map(({ row, status }) => <tr key={row.gpsId} className="hover:bg-slate-50" onClick={() => setDetail({ mode: "live", id: row.gpsId })}>
                <VehicleName registration={row.registration} name={row.name} onOpen={() => setDetail({ mode: "live", id: row.gpsId })} />
                <SiteCell site={row.site} />
                <td className={`${cell} hidden lg:table-cell`}>{status === "stale" ? "Unknown" : row.motion === "moving" ? "Moving" : "Stationary"}</td>
                <td className={cell}><DriverCard vehicle={row} status={status} />
                  <span className="mt-0.5 block text-[10px] tabular-nums text-slate-500 md:hidden">{row.observedAt ? toTimeStr(new Date(row.observedAt)) : "—"}</span></td>
                <td className={`${cell} hidden tabular-nums md:table-cell`}>{sourceStamp(row.observedAt)}</td>
                <td className={`${cell} hidden tabular-nums lg:table-cell`}>{row.speed === null || status === "stale" ? "—" : `${row.speed} km/h`}</td>
              </tr>) : scopedHistory.slice(0, limit).map((row) => {
                const open = () => setDetail({ mode: "history", id: row.id });
                return <tr key={row.id} className="hover:bg-slate-50" onClick={open}>
                  <VehicleName registration={row.registration} name={row.name} onOpen={open} />
                  <SiteCell site={row.site} /><td className={`${cell} hidden tabular-nums md:table-cell`}>{sourceStamp(row.start)}</td>
                  <td className={`${cell} hidden tabular-nums lg:table-cell`}>{sourceStamp(row.end)}</td>
                  <td className={`${cell} hidden tabular-nums lg:table-cell`}>{duration(row.minutes)}</td>
                  <td className={cell}><DltStatus status={row.status} />
                    {row.source !== "dlt" && <span className="mt-0.5 block text-[10px] text-slate-600">{row.source === "saved" ? "Saved evidence" : "Source conflict"}</span>}
                    <span className="mt-0.5 block text-[10px] tabular-nums text-slate-500 md:hidden">{stamp(row.start)}</span>
                  </td>
                </tr>;
              })}
              {!count && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-600">
                {!available ? (updating ? "Loading DTC data…" : "No snapshot available.") : "No records match the current filters."}
              </td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex min-h-8 items-center justify-between gap-2 border-t border-slate-200 px-3 py-1.5 text-xs text-slate-600">
          <span>{available || count ? view === "live" ? `${count} of ${current.length} vehicles` : `${Math.min(count, limit)} of ${count} events` : "—"}</span>
          {view === "history" && count > limit && <button type="button" className="font-semibold text-[#1467b1] hover:underline" onClick={() => setLimit(limit + 100)}>Show 100 more</button>}
        </div>
      </section>
      {detail && (selectedVehicle || selectedEvent) && <VehicleDetails
        key={detail.id}
        vehicle={selectedVehicle} incident={selectedEvent} month={month}
        sites={sites} now={now} onClose={() => setDetail(null)} onSave={saveSite} />}
    </main>
  );
}

function SortHeader<Key extends string>({ column, sort, onSort, className = "", children }: {
  column: Key; sort: Sort<Key> | null; onSort: (key: Key) => void; className?: string; children: ReactNode;
}) {
  const active = sort?.key === column;
  return <th scope="col" aria-sort={active ? sort.descending ? "descending" : "ascending" : undefined} className={`${cell} ${className}`}>
    <button type="button" className="inline-flex max-w-full items-center gap-1 text-left leading-4 hover:text-[#1467b1] focus-visible:outline-2 focus-visible:outline-[#1467b1]" onClick={() => onSort(column)}>
      <span>{children}</span><span aria-hidden="true" className={active ? "text-[#1467b1]" : "text-slate-500"}>{active ? sort.descending ? "↓" : "↑" : "↕"}</span>
    </button>
  </th>;
}

function MobileSort<Key extends string>({ fields, sort, onSort }: { fields: Record<Key, string>; sort: Sort<Key> | null; onSort: (key: Key) => void }) {
  return <div className="inline-flex gap-1 lg:hidden">
    <select className={control} aria-label="Sort by" value={sort?.key ?? ""} onChange={(e) => onSort(e.target.value as Key)}>
      <option value="" disabled>Sort by…</option>
      {Object.entries<string>(fields).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    {sort && <button type="button" className={button} aria-label={sort.descending ? "Switch to ascending" : "Switch to descending"} onClick={() => onSort(sort.key)}>{sort.descending ? "↓" : "↑"}</button>}
  </div>;
}

function VehicleName({ registration, name, onOpen }: { registration?: string; name: string; onOpen: () => void }) {
  return <td className={cell}><button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="block w-full truncate text-left font-semibold text-slate-950 hover:text-[#1467b1] hover:underline" title={registration || name}>
    {registration || name || "—"}</button>{registration && name && registration !== name && <span className="block truncate text-[11px] leading-3.5 text-slate-500" title={name}>{name}</span>}</td>;
}

function SiteCell({ site }: { site: string | null }) {
  return <td className={`${cell} truncate ${site ? "font-medium text-slate-900" : "text-slate-500"}`}>{site ?? "Unassigned"}</td>;
}

function StatusLabel({ status }: { status: VehicleStatus }) {
  return <span className={status === "no-card" ? "rounded-sm bg-rose-50 px-1.5 py-0.5 font-medium text-rose-800" : status === "card-uncertain" ? "text-amber-800" : "text-slate-700"}>{statuses[status]}</span>;
}

function DriverCard({ vehicle, status }: { vehicle: Vehicle; status: VehicleStatus }) {
  const detected = status !== "stale" && vehicle.card === "present";
  const name = detected ? vehicle.driverName : null;
  const label = status === "stale" ? "Unverified" : vehicle.card === "missing" ? "No card data" : detected ? "Card detected" : "Uncertain";
  return <>
    {name && <span className="block truncate font-medium text-slate-950" title={name}>{name}</span>}
    <span className={`${name ? "text-[11px] leading-3.5 text-slate-600" : "text-slate-700"}`}>
      <span className="lg:hidden">{detected && status === "stationary" ? "Stationary · card detected" : <StatusLabel status={status} />}</span>
      <span className={`hidden lg:inline ${status === "no-card" ? "rounded bg-rose-50 px-1.5 py-0.5 font-medium text-rose-800" : ""}`}>{label}</span>
    </span>
  </>;
}

function duration(minutes: number | null) {
  if (minutes === null) return "—";
  const rounded = Math.round(minutes);
  return rounded >= 60 ? `${Math.floor(rounded / 60)}h ${rounded % 60}m` : `${rounded}m`;
}

function onDialogBackdrop(event: PointerEvent<HTMLDialogElement> | MouseEvent<HTMLDialogElement>) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return event.target === event.currentTarget && (event.clientX < bounds.left || event.clientX >= bounds.right || event.clientY < bounds.top || event.clientY >= bounds.bottom);
}

function VehicleDetails({ vehicle, incident, month, sites, now, onClose, onSave }: { vehicle?: LiveRow; incident?: HistoryRow; month: string; sites: VehicleReport<Vehicle>["sites"]; now: number;
  onClose: () => void; onSave: (id: string, site: string | null) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);
  const [cpo, setCpo] = useState(vehicle?.site ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const title = vehicle?.registration || vehicle?.name || incident?.registration || incident?.name || "Vehicle details";

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { element?.close(); };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!vehicle || saving) return;
    setSaving(true);
    setMessage("");
    try { await onSave(vehicle.gpsId, cpo || null); setMessage("CPO saved."); }
    catch { setMessage("Could not save CPO. Try again."); }
    finally { setSaving(false); }
  }

  const facts = vehicle ? [
    ["Latest DTC GPS (ICT)", sourceStamp(vehicle.observedAt)], ["Speed", vehicle.speed === null ? "—" : `${vehicle.speed} km/h`],
    ["Vehicle name", vehicle.name], ["Driver on card", vehicle.driverName], ["DTC status", vehicle.sourceStatus], ["Location", vehicle.location],
  ] : incident ? [["CPO", incident.site ?? "Unassigned"], ["DLT start (ICT)", sourceStamp(incident.start)], ["DLT end (ICT)", sourceStamp(incident.end)],
    ["Reported duration", duration(incident.minutes)], ["Start location", incident.startLocation], ["End location", incident.endLocation]] : [];

  return <dialog ref={dialog} aria-labelledby="vehicle-details-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
    onPointerDown={(event) => { backdropPress.current = onDialogBackdrop(event); }}
    onClick={(event) => { if (backdropPress.current && onDialogBackdrop(event)) onClose(); backdropPress.current = false; }}
    className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[calc(100%_-_1.5rem)] max-w-md overflow-y-auto border-l border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/25">
    <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
      <div><h2 id="vehicle-details-title" className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm">{vehicle ? <StatusLabel status={vehicleStatus(vehicle, now)} /> : "DTC reported no driver identification"}</p></div>
      <button type="button" className={button} onClick={onClose}>Close</button>
    </div>
    {facts.length > 0 && <dl className="divide-y divide-slate-100 py-2 text-sm">{facts.map(([label, value]) => <div key={label} className="grid grid-cols-[8rem_1fr] gap-2 py-2"><dt className="text-slate-600">{label}</dt><dd className="break-words font-medium">{value || "—"}</dd></div>)}</dl>}
    {incident && <VehicleDltActions row={incident} month={month} />}
    {vehicle && <form onSubmit={submit} className="mt-2 border-t border-slate-200 pt-3">
      <label htmlFor="vehicle-cpo" className="mb-1 block text-sm font-medium">Assigned CPO</label>
      <div className="flex gap-2"><select id="vehicle-cpo" value={cpo} className={`${control} min-w-0 flex-1`} onChange={(e) => { setCpo(e.target.value); setMessage(""); }}>
        <option value="">Unassigned</option>{sites.map(({ code, name }) => <option key={code} value={code}>{code} · {name}</option>)}
      </select><button type="submit" className={button} disabled={saving || cpo === (vehicle.site ?? "")}>{saving ? "Saving…" : "Save CPO"}</button></div>
      <p role="status" className="mt-1 text-xs text-slate-600">{message}</p>
    </form>}
  </dialog>;
}
