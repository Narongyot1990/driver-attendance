"use client";

import { buttonClass, controlClass, labelClass, panelClass, tableHeadClass, tableHeadingClass, titleClass, toolbarClass, workspaceClass } from "./ui-styles";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageDataQuery, useVehicleSiteSave } from "@/lib/page-data";
import { vehicleLiveKey, type Vehicle, type VehicleReport } from "@/lib/vehicle-monitoring";

type Truck = VehicleReport<Vehicle>["rows"][number];
const vehicleWidth = 192;
const cpoWidth = 64;
const unassignedWidth = 104;

export default function TruckListView() {
  const client = useQueryClient();
  const query = useQuery(pageDataQuery<VehicleReport<Vehicle>>(client, vehicleLiveKey, "/api/vehicle-monitoring"));
  const saveSite = useVehicleSiteSave();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const sites = query.data?.sites ?? [];
  const columns = [...sites.map(({ code }) => code), null];
  const tableWidth = vehicleWidth + sites.length * cpoWidth + unassignedWidth;
  const fleet = query.data?.rows ?? [];
  const rows = fleet.filter((row) => `${row.registration} ${row.name}`.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!filter || (row.site ?? "_unassigned") === filter)).sort((a, b) => (a.registration || a.name).localeCompare(b.registration || b.name, "th", { numeric: true }));

  return <main className={`${workspaceClass} h-dvh min-h-0 max-w-[51rem] flex-none overflow-hidden`}>
    <header className="flex items-center justify-between gap-2">
      <div><h1 className={titleClass}>Vehicles</h1><p className="mt-1 text-xs text-slate-600">Choose one CPO per vehicle. Changes save automatically.</p></div>
      <button type="button" className={`${buttonClass} shrink-0 font-medium`} onClick={() => void query.refetch()} disabled={query.isFetching}>{query.isFetching ? "Pulling…" : "Pull data"}</button>
    </header>
    <div className={`${toolbarClass} flex flex-wrap items-end gap-2`}>
      <label className="min-w-36 flex-1"><span className={labelClass}>Vehicle search</span>
        <input className={`${controlClass} w-full`} type="search" aria-label="Find truck" placeholder="Registration or vehicle name" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <label><span className={labelClass}>CPO</span><select className={controlClass} aria-label="Filter by assigned CPO" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="">All CPOs</option>{sites.map(({ code }) => <option key={code} value={code}>{code}</option>)}<option value="_unassigned">Unassigned</option>
      </select></label>
    </div>
    {(query.isError || query.data?.pullFailed) && <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">{query.data?.fetchedAt ? "DTC pull failed. Showing the last fleet snapshot." : "Truck list is temporarily unavailable."}</p>}
    <section aria-label="Truck CPO assignments" className={`${panelClass} flex min-h-0 flex-1 flex-col overflow-hidden`}>
      <div className="min-h-0 flex-1 overflow-auto">
        <table style={{ width: tableWidth }} className="table-fixed border-separate border-spacing-0 text-left text-xs leading-4">
          <colgroup>
            <col style={{ width: vehicleWidth }} />
            {columns.map((code) => <col key={code ?? "none"} style={{ width: code === null ? unassignedWidth : cpoWidth }} />)}
          </colgroup>
          <thead className={`${tableHeadClass} sticky top-0 z-20`}><tr>
            <th scope="col" className={`${tableHeadingClass} ${tableHeadClass} sticky left-0 z-10 border-r border-r-[#dce6f1]`}>Vehicle / registration</th>
            {columns.map((code) => <th key={code ?? "none"} scope="col" className={`${tableHeadingClass} truncate border-r border-r-[#dce6f1] text-center last:border-r-0`} title={sites.find((site) => site.code === code)?.name}>{code ?? "Unassigned"}</th>)}
          </tr></thead>
          <tbody>
            {rows.map((row) => <TruckRow key={row.gpsId} row={row} columns={columns} save={saveSite} />)}
            {!rows.length && <tr><td colSpan={columns.length + 1} className="py-8 text-center text-slate-600">{query.isFetching ? "Loading trucks…" : "No trucks to show."}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-200 px-3 py-1.5 text-xs text-slate-600">{query.data?.fetchedAt ? `${rows.length} of ${fleet.length} trucks` : "—"}</p>
    </section>
  </main>;
}

function TruckRow({ row, columns, save }: { row: Truck; columns: (string | null)[]; save: (gpsId: string, site: string | null) => Promise<void> }) {
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const label = row.registration || row.name || row.gpsId;
  async function assign(code: string | null) {
    setStatus("saving");
    try { await save(row.gpsId, code); setStatus("saved"); }
    catch { setStatus("error"); }
  }
  return <tr className="group hover:bg-[#f7faff]" aria-busy={status === "saving"}>
    <th scope="row" className="sticky left-0 z-10 border-r border-b border-[#e0e8f0] bg-white px-2.5 py-1.5 text-left font-semibold group-hover:bg-[#f7faff] sm:px-3">
      <span className="block truncate" title={label}>{label}</span>
      {row.name && row.name !== label && <span className="block truncate text-[11px] leading-3.5 font-normal text-slate-500" title={row.name}>{row.name}</span>}
      {status === "error" && <span role="alert" className="block text-[11px] font-normal text-rose-800">Save failed. Try again.</span>}
      <span className="sr-only" role="status">{status === "saved" ? "CPO saved" : status === "saving" ? "Saving CPO" : ""}</span>
    </th>
    {columns.map((code) => <td key={code ?? "none"} className={`border-r border-b border-[#e0e8f0] text-center last:border-r-0 ${row.site === code ? "bg-[#eaf3fc]" : ""}`}>
      <label className="relative mx-auto my-0.5 flex size-8 cursor-pointer items-center justify-center rounded hover:bg-slate-200/60 has-disabled:cursor-wait">
        <input type="radio" className="peer sr-only" name={`site-${row.gpsId}`} aria-label={`${label} · ${code ?? "Unassigned"}`}
          checked={row.site === code} disabled={status === "saving"} onChange={() => void assign(code)} />
        <span aria-hidden="true" className="flex size-5 items-center justify-center rounded border border-slate-300 bg-white text-transparent peer-checked:border-[#1467b1] peer-checked:bg-[#1467b1] peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-[#1467b1] peer-focus-visible:ring-offset-2 peer-disabled:opacity-50">✓</span>
      </label>
    </td>)}
  </tr>;
}
