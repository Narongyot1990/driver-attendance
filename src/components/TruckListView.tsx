"use client";

import { buttonClass, controlClass, labelClass, tableHeadClass, tableHeadingClass, toolbarClass } from "./ui-styles";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageDataQuery, useVehicleSiteSave } from "@/lib/page-data";
import { vehicleLiveKey, type Vehicle, type VehicleReport } from "@/lib/vehicle-monitoring";
import { MasterDataLayout, MasterDataTable, masterDataCellClass, masterDataTableClass } from "./MasterDataLayout";
import PullDataControl from "./PullDataControl";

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
  const updatedAt = query.data?.fetchedAt ? Date.parse(query.data.fetchedAt) : 0;
  const fleet = query.data?.rows ?? [];
  const rows = fleet.filter((row) => `${row.registration} ${row.name}`.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!filter || (row.site ?? "_unassigned") === filter)).sort((a, b) => (a.registration || a.name).localeCompare(b.registration || b.name, "th", { numeric: true }));

  return <MasterDataLayout title="Vehicles" actions={<PullDataControl query={{ ...query, dataUpdatedAt: updatedAt }} autoPull={false} />}>
    <div className={`${toolbarClass} flex shrink-0 flex-wrap items-end gap-2`}>
      <label className="min-w-36 grow"><span className={labelClass}>Vehicle search</span>
        <input className={`${controlClass} w-full`} type="search" placeholder="Registration or vehicle name" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <label><span className={labelClass}>CPO</span><select className={controlClass} aria-label="Filter by assigned CPO" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="">All CPOs</option>{sites.map(({ code }) => <option key={code} value={code}>{code}</option>)}<option value="_unassigned">Unassigned</option>
      </select></label>
      <button type="button" className={buttonClass} disabled={!search && !filter}
        onClick={() => { setSearch(""); setFilter(""); }}>Reset filters</button>
    </div>
    {(query.isError || query.data?.pullFailed) && <p role="status" className="shrink-0 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">{query.data?.fetchedAt ? "DTC pull failed. Showing the last fleet snapshot." : "Vehicle list is temporarily unavailable."}</p>}
    <p className="shrink-0 text-xs text-[#405b78]" id="vehicle-assignment-help">Choose one CPO per vehicle. Changes save automatically.</p>
    <MasterDataTable label="Vehicles" visible={rows.length} total={fleet.length}>
        <table style={{ minWidth: tableWidth }} className={masterDataTableClass} aria-describedby="vehicle-assignment-help">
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
            {!rows.length && <tr><td colSpan={columns.length + 1} className="px-3 py-8 text-center text-[#405b78]">{query.isFetching ? "Loading vehicles…" : "No vehicles match your filters."}</td></tr>}
          </tbody>
        </table>
    </MasterDataTable>
  </MasterDataLayout>;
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
    <th scope="row" className={`${masterDataCellClass} sticky left-0 z-10 border-r bg-white text-left font-semibold group-hover:bg-[#f7faff]`}>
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
