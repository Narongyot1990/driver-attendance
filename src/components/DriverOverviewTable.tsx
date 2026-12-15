"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { OverviewDriver } from "@/lib/attendance/queries";

type DriverStatus = OverviewDriver["status"];
type Site = { code: string; name: string };

const statusStyle: Record<DriverStatus, { label: string; bg: string; fg: string; dot: string }> = {
  OK: { label: "OK", bg: "bg-emerald-100", fg: "text-emerald-700", dot: "bg-emerald-500" },
  ON_SHIFT: { label: "On shift", bg: "bg-blue-100", fg: "text-blue-700", dot: "bg-blue-500" },
  NEEDS_REVIEW: { label: "Needs review", bg: "bg-amber-100", fg: "text-amber-800", dot: "bg-amber-600" },
  NO_DATA: { label: "No data", bg: "bg-red-100", fg: "text-red-800", dot: "bg-red-600" },
};

function initials(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function DriverOverviewTable({ drivers, sites }: { drivers: OverviewDriver[]; sites: Site[] }) {
  const [activeSites, setActiveSites] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  function toggleSite(site: string) {
    setActiveSites((prev) => {
      const next = new Set(prev);
      if (next.has(site)) next.delete(site);
      else next.add(site);
      return next;
    });
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drivers.filter((d) => {
      if (activeSites.size > 0 && (!d.site || !activeSites.has(d.site))) return false;
      if (q && !d.name.toLowerCase().includes(q) && !d.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [drivers, activeSites, search]);

  const kpis = {
    total: filtered.length,
    ok: filtered.filter((d) => d.status === "OK").length,
    onShift: filtered.filter((d) => d.status === "ON_SHIFT").length,
    review: filtered.filter((d) => d.status === "NEEDS_REVIEW").length,
    noData: filtered.filter((d) => d.status === "NO_DATA").length,
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Driver Attendance Monitor</h1>
          <p className="text-sm text-gray-500">Data from TENKO (alcohol check) and DTC (GPS)</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search driver or ID"
            className="min-w-[200px] rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm"
          />
          <Link
            href="/sites"
            className="whitespace-nowrap rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Manage sites
          </Link>
          <Link
            href="/employees"
            className="whitespace-nowrap rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Manage employees
          </Link>
        </div>
      </div>

      {/* Site filter — multi-select */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">Site</span>
        {sites.map((site) => {
          const active = activeSites.has(site.code);
          return (
            <button
              key={site.code}
              onClick={() => toggleSite(site.code)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                active
                  ? "border-gray-900 bg-gray-900 text-white"
                  : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              {site.code}
            </button>
          );
        })}
        {activeSites.size > 0 && (
          <button onClick={() => setActiveSites(new Set())} className="text-xs text-gray-400 underline">
            Clear
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <KpiCard label="Total drivers" value={kpis.total} />
        <KpiCard label="OK today" value={kpis.ok} tone="emerald" />
        <KpiCard label="On shift now" value={kpis.onShift} tone="blue" />
        <KpiCard label="Needs review" value={kpis.review} tone="amber" />
        <KpiCard label="No data today" value={kpis.noData} tone="red" />
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <Th>Driver</Th>
                <Th>Site</Th>
                <Th>Today</Th>
                <Th>Last check-in</Th>
                <Th>Last check-out</Th>
                <Th>This month</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => {
                const s = statusStyle[d.status];
                return (
                  <tr key={d.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-gray-600">
                          {initials(d.name)}
                        </div>
                        <div>
                          <div className="font-semibold text-gray-900">{d.name}</div>
                          <div className="text-xs text-gray-400">{d.id}</div>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <span className="rounded-md bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-600">{d.site ?? "—"}</span>
                    </Td>
                    <Td>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${s.bg} ${s.fg}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                        {s.label}
                      </span>
                    </Td>
                    <Td>
                      <TimeWithSource time={d.lastCheckIn} />
                    </Td>
                    <Td>
                      <TimeWithSource time={d.lastCheckOut} fallback={d.status === "ON_SHIFT" ? "On shift" : undefined} />
                    </Td>
                    <Td>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="font-semibold text-emerald-700">{d.monthComplete} ok</span>
                        <span className="font-semibold text-amber-700">{d.monthReview} flag</span>
                        <span className="font-semibold text-red-700">{d.monthAbsent} absent</span>
                      </div>
                    </Td>
                    <Td>
                      <Link
                        href={`/drivers/${d.id}`}
                        className="inline-block rounded-lg border border-gray-300 px-3.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        View &rarr;
                      </Link>
                    </Td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3.5 py-10 text-center text-sm text-gray-400">
                    {drivers.length === 0 ? "No employees yet — add some from “Manage employees”." : "No drivers match this filter."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th className="whitespace-nowrap border-b border-gray-200 px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3.5 py-3 align-middle">{children}</td>;
}

function TimeWithSource({ time, fallback }: { time: string | null; fallback?: string }) {
  if (!time) {
    return <span className="text-gray-900">{fallback ?? "—"}</span>;
  }
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-gray-900">{time}</span>
      <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">TENKO</span>
    </div>
  );
}

const kpiTones = {
  default: "border-gray-200 bg-white text-gray-900 [&_.kpi-label]:text-gray-500",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700 [&_.kpi-label]:text-emerald-700",
  blue: "border-blue-200 bg-blue-50 text-blue-700 [&_.kpi-label]:text-blue-700",
  amber: "border-amber-200 bg-amber-50 text-amber-800 [&_.kpi-label]:text-amber-700",
  red: "border-red-200 bg-red-50 text-red-800 [&_.kpi-label]:text-red-700",
} as const;

function KpiCard({ label, value, tone = "default" }: { label: string; value: number; tone?: keyof typeof kpiTones }) {
  return (
    <div className={`rounded-2xl border px-4 py-4 ${kpiTones[tone]}`}>
      <div className="kpi-label text-xs">{label}</div>
      <div className="text-2xl font-bold">{value}</div>
    </div>
  );
}
