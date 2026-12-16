"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import NavigationLink from "./NavigationLink";
import type { OverviewDriver } from "@/lib/attendance/queries";

type DriverStatus = OverviewDriver["status"];
type Site = { code: string; name: string };

const statusLabels: Record<DriverStatus, string> = {
  OK: "Checked out",
  ON_SHIFT: "On shift",
  NEEDS_REVIEW: "Needs review",
  NO_DATA: "No data",
};

const attendanceColors = {
  OK: "bg-emerald-100 text-emerald-700",
  ON_SHIFT: "bg-blue-100 text-blue-700",
  NEEDS_REVIEW: "bg-amber-100 text-amber-800",
  NO_DATA: "bg-red-100 text-red-800",
} as const;

const statusDots: Record<DriverStatus, string> = {
  OK: "bg-emerald-500",
  ON_SHIFT: "bg-blue-500",
  NEEDS_REVIEW: "bg-amber-600",
  NO_DATA: "bg-red-600",
};

const DriverSearch = createContext<readonly [string, (value: string) => void]>(["", () => {}]);

export function DriverOverviewWorkspace({ navigation, monthPicker, children }: { navigation: ReactNode; monthPicker: ReactNode; children: ReactNode }) {
  const search = useState("");
  return (
    <DriverSearch.Provider value={search}>
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6">
        {navigation}
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="mr-auto text-lg font-bold text-gray-900">Driver Attendance</h1>
          {monthPicker}
          <nav aria-label="Manage attendance" className="flex flex-wrap gap-2">
            <NavigationLink href="/sites" className="inline-flex h-9 items-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              Manage sites
            </NavigationLink>
            <NavigationLink href="/employees" className="inline-flex h-9 items-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              Manage employees
            </NavigationLink>
          </nav>
        </header>
        {children}
      </div>
    </DriverSearch.Provider>
  );
}

export default function DriverOverviewTable({ drivers, sites, month, isCurrentMonth, notice }: {
  drivers: OverviewDriver[];
  sites: Site[];
  month: string;
  isCurrentMonth: boolean;
  notice?: ReactNode;
}) {
  const [activeSites, setActiveSites] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<DriverStatus | null>(null);
  const [search, setSearch] = useContext(DriverSearch);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [activeSites, search, statusFilter]);

  function toggleSite(site: string) {
    setActiveSites((prev) => {
      const next = new Set(prev);
      if (next.has(site)) next.delete(site);
      else next.add(site);
      return next;
    });
  }

  const matchingDrivers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drivers.filter((d) => {
      if (activeSites.size > 0 && (!d.site || !activeSites.has(d.site))) return false;
      if (q && !d.name.toLowerCase().includes(q) && !d.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [drivers, activeSites, search]);

  const counts = { OK: 0, ON_SHIFT: 0, NEEDS_REVIEW: 0, NO_DATA: 0 };
  for (const driver of matchingDrivers) counts[driver.status]++;
  const filtered = statusFilter ? matchingDrivers.filter((driver) => driver.status === statusFilter) : matchingDrivers;

  function toggleStatus(status: DriverStatus) {
    setStatusFilter((selected) => selected === status ? null : status);
  }

  return (
    <div className="flex flex-col gap-3">
      <div aria-label="Site filters" className="flex h-8 items-center gap-2 overflow-x-auto whitespace-nowrap [scrollbar-width:none]">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-600">Site</span>
        {sites.map((site) => {
          const active = activeSites.has(site.code);
          return (
            <button
              key={site.code}
              type="button"
              aria-pressed={active}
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
        <button
          type="button"
          disabled={activeSites.size === 0}
          onClick={() => setActiveSites(new Set())}
          className="shrink-0 text-xs text-gray-600 underline disabled:invisible"
        >
          Clear sites
        </button>
      </div>

      <div className={`grid gap-2 sm:gap-3 ${isCurrentMonth ? "grid-cols-3" : "grid-cols-2"}`}>
        <SummaryButton label="Total drivers" value={notice ? undefined : matchingDrivers.length} selected={statusFilter === null} onClick={() => setStatusFilter(null)} />
        {isCurrentMonth && <SummaryButton label="On shift" value={notice ? undefined : counts.ON_SHIFT} tone="blue" selected={statusFilter === "ON_SHIFT"} onClick={() => toggleStatus("ON_SHIFT")} />}
        <SummaryButton label="No data" value={notice ? undefined : counts.NO_DATA} tone="rose" selected={statusFilter === "NO_DATA"} onClick={() => toggleStatus("NO_DATA")} />
      </div>

      <section aria-label="Driver attendance list" className="rounded-xl border border-gray-200 bg-white">
        <div className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-t-xl border-b border-gray-200 px-3 py-2">
          <div className="flex w-full min-w-0 items-center gap-3 md:w-auto md:flex-1">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search driver or ID"
              placeholder="Search driver or ID"
              className="h-8 min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2.5 text-sm sm:max-w-52"
            />
            <p aria-live="polite" className="shrink-0 text-xs font-semibold whitespace-nowrap text-gray-700 tabular-nums">
              {notice ? "— drivers" : `${filtered.length} of ${matchingDrivers.length} drivers`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <StatusButton status="OK" count={notice ? undefined : counts.OK} selected={statusFilter === "OK"} onClick={() => toggleStatus("OK")} />
            <StatusButton status="NEEDS_REVIEW" count={notice ? undefined : counts.NEEDS_REVIEW} selected={statusFilter === "NEEDS_REVIEW"} onClick={() => toggleStatus("NEEDS_REVIEW")} />
            <details className="text-xs text-gray-600">
              <summary className="cursor-pointer rounded-md px-2 py-1.5 font-semibold hover:bg-gray-100">Status guide</summary>
              <dl className="absolute top-full right-2 z-20 mt-1 w-64 space-y-2 rounded-lg border border-gray-200 bg-white p-3 shadow-lg">
                {isCurrentMonth && (
                  <div><dt className="font-semibold text-gray-900">On shift</dt><dd>One TENKO scan group today, with checkout still pending.</dd></div>
                )}
                <div><dt className="font-semibold text-gray-900">No data</dt><dd>No TENKO scans or stored GPS activity {isCurrentMonth ? "today" : "in the selected month"}.</dd></div>
                <div><dt className="font-semibold text-gray-900">Checked out</dt><dd>Two TENKO scan groups used as check-in and checkout, with no attendance rule flagged.</dd></div>
                <div><dt className="font-semibold text-gray-900">Needs review</dt><dd>The attendance rules flagged scan timing, missing scans, or a mismatch with GPS activity.</dd></div>
                <div><dt className="font-semibold text-gray-900">Month totals</dt><dd>Out counts checked-out days, Review counts flagged days, and No data counts days with neither TENKO nor GPS activity — all for the selected month. On shift isn&apos;t included here since it only applies to today.</dd></div>
                {!isCurrentMonth && <div><dt className="font-semibold text-gray-900">Latest activity</dt><dd>Checked out and Needs review refer to each driver’s most recent activity day that month.</dd></div>}
              </dl>
            </details>
          </div>
        </div>
        <div
          ref={list}
          role="region"
          aria-label="Scrollable driver table"
          tabIndex={0}
          className="h-[58dvh] overflow-auto overscroll-contain rounded-b-xl [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-gray-700 md:h-[max(18rem,calc(100dvh-15rem))]"
        >
          <table className="w-full min-w-[68rem] table-fixed border-separate border-spacing-0 text-sm">
            <colgroup>
              <col className="w-[18%]" />
              <col className="w-[6%]" />
              <col className="w-[12%]" />
              <col className="w-[8%]" />
              <col className="w-[8%]" />
              <col className="w-[9%]" />
              <col className="w-[8%]" />
              <col className="w-[8%]" />
            </colgroup>
            <colgroup>
              <col className="w-[4%]" />
              <col className="w-[4%]" />
              <col className="w-[4%]" />
            </colgroup>
            <colgroup>
              <col className="w-[9%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-gray-50">
              <tr>
                <Th>Driver</Th>
                <Th>CPO</Th>
                <Th>Status</Th>
                <th scope="colgroup" colSpan={2} className="bg-teal-50 px-2 pt-2 text-center text-xs font-semibold whitespace-nowrap text-teal-800">
                  TENKO
                </th>
                <Th>Attendance Duration</Th>
                <th scope="colgroup" colSpan={2} className="bg-violet-50 px-2 pt-2 text-center text-xs font-semibold whitespace-nowrap text-violet-800">
                  DTC GPS
                </th>
                <th scope="colgroup" colSpan={3} className="px-2 pt-2 text-center text-xs font-semibold whitespace-nowrap text-gray-700">
                  Month totals
                </th>
                <Th>Details</Th>
              </tr>
              <tr>
                <th scope="col" title="Alcohol-test check-in time (TENKO)" className="border-b border-gray-200 bg-teal-50/60 px-1 pb-2 text-center text-[11px] font-normal whitespace-nowrap text-gray-600">Start</th>
                <th scope="col" title="Alcohol-test check-out time (TENKO)" className="border-b border-gray-200 bg-teal-50/60 px-1 pb-2 text-center text-[11px] font-normal whitespace-nowrap text-gray-600">End</th>
                <th scope="col" title="Earliest GPS driving session this day (DTC)" className="border-b border-gray-200 bg-violet-50/60 px-1 pb-2 text-center text-[11px] font-normal whitespace-nowrap text-gray-600">First</th>
                <th scope="col" title="Latest GPS driving session this day (DTC)" className="border-b border-gray-200 bg-violet-50/60 px-1 pb-2 text-center text-[11px] font-normal whitespace-nowrap text-gray-600">Last</th>
                <th scope="col" title="Days checked out" className="border-b border-gray-200 px-1 pb-2 text-center text-[11px] font-normal whitespace-nowrap text-gray-600">Out</th>
                <th scope="col" title="Days needing review" className="border-b border-gray-200 px-1 pb-2 text-center text-[11px] font-normal whitespace-nowrap text-gray-600">Review</th>
                <th scope="col" title="Days with no TENKO scans or GPS activity" className="border-b border-gray-200 px-1 pb-2 text-center text-[11px] font-normal whitespace-nowrap text-gray-600">No data</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => (
                  <tr key={d.id} className="h-14 hover:bg-gray-50">
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-gray-600">
                          {d.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate leading-5 font-semibold text-gray-900" title={d.name}>{d.name}</div>
                          <div className="truncate text-xs leading-4 text-gray-500" title={d.id}>{d.id}</div>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <span className="inline-block max-w-full truncate rounded-md bg-gray-100 px-1.5 py-1 align-middle text-xs font-semibold text-gray-600" title={d.site ?? undefined}>{d.site ?? "—"}</span>
                    </Td>
                    <Td>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${attendanceColors[d.status]}`}>
                        <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${statusDots[d.status]}`} />
                        {statusLabels[d.status]}
                      </span>
                      {!isCurrentMonth && d.activityDate && <div className="mt-0.5 text-xs leading-4 text-gray-500">{d.activityDate}</div>}
                    </Td>
                    <Td>
                      <AttendanceTime time={d.lastCheckIn} />
                    </Td>
                    <Td>
                      {d.status === "ON_SHIFT" && !d.lastCheckOut
                        ? <span title="Waiting for check-out" className="text-xs font-medium text-gray-700">Pending</span>
                        : <AttendanceTime time={d.lastCheckOut} />}
                    </Td>
                    <Td>
                      {d.attendanceMinutes === null ? (
                        <span title="Requires a matched TENKO Start and End" className="text-gray-500">—</span>
                      ) : (
                        <span title="TENKO End minus TENKO Start" className="whitespace-nowrap font-medium tabular-nums">
                          {Math.floor(d.attendanceMinutes / 60)}h {String(d.attendanceMinutes % 60).padStart(2, "0")}m
                        </span>
                      )}
                    </Td>
                    <Td>
                      <AttendanceTime time={d.gpsFirst} />
                    </Td>
                    <Td>
                      <AttendanceTime time={d.gpsLast} />
                    </Td>
                    <MonthCount count={d.monthComplete} label="checked out" />
                    <MonthCount count={d.monthReview} label="needing review" />
                    <MonthCount count={d.monthAbsent} label="with no data" />
                    <Td>
                      <NavigationLink
                        href={`/drivers/${encodeURIComponent(d.id)}?month=${month}`}
                        className="inline-block rounded-lg border border-gray-300 px-2 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        View &rarr;
                      </NavigationLink>
                    </Td>
                  </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={12} className="p-3 text-sm text-gray-600">
                    <div className="max-w-[calc(100vw-4rem)]">
                      {notice ?? (drivers.length === 0 ? "No employees yet — add some from “Manage employees”." : "No drivers match this filter.")}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Th({ children }: { children: ReactNode }) {
  return (
    <th scope="col" rowSpan={2} className="border-b border-gray-200 px-2 py-2.5 text-left text-xs leading-tight font-semibold text-gray-600">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="border-b border-gray-100 px-2 py-2 align-middle">{children}</td>;
}

function AttendanceTime({ time }: { time: string | null }) {
  if (!time) return <span className="text-gray-500">—</span>;
  return <span className="text-gray-900 tabular-nums">{time}</span>;
}

function MonthCount({ label, count }: { label: string; count: number }) {
  const description = `${count} ${count === 1 ? "day" : "days"} ${label} in the selected month`;
  return (
    <td
      title={description}
      className={`relative border-b border-gray-100 px-2 py-2 text-center align-middle tabular-nums ${count === 0 ? "text-gray-500" : "font-medium text-gray-900"}`}
    >
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{description}</span>
    </td>
  );
}

const summaryTones = {
  neutral: "border-gray-200 bg-white text-gray-900",
  blue: "border-blue-200 bg-blue-50 text-blue-900",
  rose: "border-rose-200 bg-rose-50 text-rose-900",
};

function SummaryButton({ label, value, tone = "neutral", selected, onClick }: {
  label: string;
  value?: number;
  tone?: keyof typeof summaryTones;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={value === undefined}
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-w-0 flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors sm:px-4 ${summaryTones[tone]} ${selected && value !== undefined ? "ring-1 ring-inset ring-current" : "enabled:hover:brightness-95"}`}
    >
      <span className="text-xs font-semibold">{label}</span>
      <span className="text-2xl leading-7 font-bold tabular-nums">{value ?? "—"}</span>
    </button>
  );
}

function StatusButton({ status, count, selected, onClick }: {
  status: "OK" | "NEEDS_REVIEW";
  count?: number;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={count === undefined}
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex w-28 items-center justify-between gap-1 rounded-md px-1.5 py-1.5 text-xs font-semibold whitespace-nowrap enabled:hover:brightness-95 sm:w-31 sm:px-2 ${attendanceColors[status]} ${selected ? "ring-1 ring-inset ring-current" : ""}`}
    >
      {statusLabels[status]} <span className="tabular-nums">{count ?? "—"}</span>
    </button>
  );
}
