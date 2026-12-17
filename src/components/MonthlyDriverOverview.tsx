"use client";

import { useState, type ReactNode } from "react";
import { buttonClass, controlClass, labelClass, OverviewMultiSelect, useOverviewFilterContext } from "./DriverOverviewTable";
import DriverDetailsLink from "./DriverDetailsLink";
import { shiftAttendanceMonth } from "@/lib/attendance/month";
import { formatIncentiveUnits, getIncentiveUnits, incentiveTypes, type IncentiveType } from "@/lib/incentives";
import type { MonthlyOverviewDriver } from "@/lib/attendance/queries";

type CountField = "recordedDates" | "tenkoDates" | "dtcDates" | "dtcOnlyDates" | "dayShifts" | "nightShifts" | "unknownShifts";
type Metric = { id: string; label: string; field?: CountField; incentive?: IncentiveType; summary?: string; groupStart?: boolean };

const metrics: Metric[] = [
  { id: "recordedDates", label: "Recorded dates", field: "recordedDates", groupStart: true },
  { id: "completeBoth", label: "Complete (both)", summary: "Complete (both)" },
  { id: "tenkoDates", label: "Tenko recorded dates", field: "tenkoDates", summary: "Tenko recorded dates" },
  { id: "dtcDates", label: "DTC recorded dates", field: "dtcDates", summary: "DTC recorded dates" },
  { id: "dtcOnlyDates", label: "DTC only", field: "dtcOnlyDates" },
  { id: "dayShifts", label: "Day shifts", field: "dayShifts" },
  { id: "nightShifts", label: "Night shifts", field: "nightShifts" },
  { id: "unknownShifts", label: "Unknown shifts", field: "unknownShifts" },
  { id: "missingPre", label: "Missing pre-test", summary: "Missing pre-test", groupStart: true },
  { id: "missingPost", label: "Missing post-test" },
  { id: "tenkoWithoutDtc", label: "Tenko / no DTC", summary: "Tenko / no DTC" },
  { id: "noActivity", label: "No recorded activity" },
  { id: "attendance", label: "Attendance total", groupStart: true },
  { id: "dtcDuration", label: "DTC session total" },
  { id: "ot", label: "OT >12h", incentive: "OT_OVER_12H", summary: "OT >12h", groupStart: true },
  { id: "ns", label: "NS Shift Allowance", incentive: "NIGHT_SHIFT_ALLOWANCE", summary: "NS allowance" },
  { id: "longHaul", label: "Long Haul", incentive: "LONG_HAUL", summary: "Long Haul" },
  { id: "holiday", label: "Holiday Work", incentive: "HOLIDAY_WORK", summary: "Holiday Work" },
  { id: "openActions", label: "Open actions", summary: "Open actions", groupStart: true },
  { id: "resolvedActions", label: "Resolved actions" },
];

const summaryOrder = ["completeBoth", "tenkoDates", "dtcDates", "missingPre", "tenkoWithoutDtc", "openActions", "ot", "ns", "longHaul", "holiday"];
const summaryMetrics = summaryOrder.map((id) => metrics.find((metric) => metric.id === id)!);
const pendingOptions = (labels: string[]) => labels.map((label) => ({ code: label, label, disabled: true }));
const shiftOptions = [
  { code: "DAY", label: "Day" },
  { code: "NIGHT", label: "Night" },
  { code: "UNKNOWN", label: "Unknown" },
];
const shiftField: Record<string, CountField> = { DAY: "dayShifts", NIGHT: "nightShifts", UNKNOWN: "unknownShifts" };

const cell = "border-b border-[#e0e8f0] px-2.5 py-2 text-left align-middle";
const groupStart = "border-l border-l-[#e0e8f0]";

function metricValue(driver: MonthlyOverviewDriver, metric: Metric) {
  if (metric.incentive) return getIncentiveUnits(driver.incentives, metric.incentive);
  return metric.field ? driver[metric.field] : null;
}

export default function MonthlyDriverOverview({ drivers, sites, month, currentMonth, tenkoAvailable, notice, onMonthChange }: {
  drivers: MonthlyOverviewDriver[];
  sites: { code: string; name: string }[];
  month: string;
  currentMonth: string;
  tenkoAvailable: boolean;
  notice?: ReactNode;
  onMonthChange: (month: string) => void;
}) {
  const { selectedSites, setSelectedSites, search, setSearch } = useOverviewFilterContext();
  const [statuses, setStatuses] = useState<string[]>([]);
  const [shifts, setShifts] = useState<string[]>([]);
  const [payments, setPayments] = useState<string[]>([]);
  const [sort, setSort] = useState<{ key: string; descending: boolean }>({ key: "driver", descending: false });
  const previousMonth = shiftAttendanceMonth(month, -1);
  const lastMonth = shiftAttendanceMonth(currentMonth, -1);
  const query = search.trim().toLowerCase();
  const statusOptions = [
    { code: "COMPLETE", label: "Complete Records", disabled: true },
    { code: "ON_SHIFT", label: "Open Session", disabled: !tenkoAvailable },
    { code: "NEEDS_REVIEW", label: "Needs Review", disabled: !tenkoAvailable },
    ...pendingOptions(["No Recorded Activity"]),
    { code: "OUTSIDE_SCOPE", label: "Outside Monitoring Scope", disabled: !tenkoAvailable },
  ];
  const activeStatuses = statuses.filter((status) => statusOptions.some((option) => option.code === status && !option.disabled));
  const activeShifts = tenkoAvailable ? shifts : [];
  const paymentsAvailable = drivers.some((driver) => driver.incentives !== null);
  const paymentOptions = incentiveTypes.map(({ key, label }) => ({ code: key, label, disabled: !paymentsAvailable }));

  const filtered = drivers.filter((driver) =>
    (!selectedSites.length || (driver.site !== null && selectedSites.includes(driver.site))) &&
    (!query || `${driver.name} ${driver.id}`.toLowerCase().includes(query)) &&
    (!activeStatuses.length || driver.statuses.some((status) => activeStatuses.includes(status))) &&
    (!activeShifts.length || activeShifts.some((shift) => (driver[shiftField[shift]] ?? 0) > 0)) &&
    (!paymentsAvailable || !payments.length || incentiveTypes.some(({ key }) => payments.includes(key) && (getIncentiveUnits(driver.incentives, key) ?? 0) > 0)),
  );

  const sortedMetric = metrics.find((column) => column.id === sort.key);
  function sortValue(driver: MonthlyOverviewDriver) {
    if (sortedMetric) return metricValue(driver, sortedMetric);
    return sort.key === "site" ? driver.site : driver.id;
  }
  const rows = filtered.toSorted((a, b) => {
    const left = sortValue(a);
    const right = sortValue(b);
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
    return (sort.descending ? -order : order) || a.id.localeCompare(b.id);
  });
  const availableMetrics = new Set(metrics.filter((metric) => filtered.some((driver) => metricValue(driver, metric) !== null)).map((metric) => metric.id));
  const summary = summaryMetrics.map((metric) => ({
    label: metric.summary ?? metric.label,
    value: availableMetrics.has(metric.id) ? filtered.reduce((sum, driver) => sum + (metricValue(driver, metric) ?? 0), 0) : null,
  }));

  function chooseMonth(value: string) {
    if (value && value <= currentMonth && value !== month) onMonthChange(value);
  }

  function resetFilters() {
    setSelectedSites([]);
    setSearch("");
    setStatuses([]);
    setShifts([]);
    setPayments([]);
  }

  function sortableHeading(id: string, label: string, enabled = true, className = "") {
    const active = sort.key === id;
    return (
      <th key={id} scope="col" aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined} className={`${cell} ${className}`}>
        <button type="button" disabled={!enabled}
          onClick={() => setSort({ key: id, descending: active && !sort.descending })}
          className="flex w-full items-center justify-between gap-1 text-left text-[11px] leading-tight font-medium text-[#405b78] enabled:hover:text-[#1467b1] focus-visible:outline-2 focus-visible:outline-[#1467b1]">
          {label}
          {enabled && <span aria-hidden="true" className={active ? "text-[#1467b1]" : "text-slate-400"}>{active ? (sort.descending ? "↓" : "↑") : "↕"}</span>}
        </button>
      </th>
    );
  }

  return (
    <section id="monthly-attendance" aria-label="Monthly attendance" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <div className="grid min-w-0 shrink-0 grid-cols-2 items-end gap-3 rounded-lg border border-[#d6e2f0] bg-[#f4f7fb] p-3 md:grid-cols-4 2xl:grid-cols-[auto_auto_repeat(4,minmax(5rem,1fr))_minmax(7rem,2fr)_auto]">
        <div className="col-span-2 min-w-0 2xl:col-span-1">
          <label htmlFor="attendance-month" className={labelClass}>Month</label>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="Previous month" className={`${buttonClass} w-8 shrink-0 px-0`} onClick={() => chooseMonth(previousMonth)}>&lsaquo;</button>
            <input id="attendance-month" type="month" max={currentMonth} value={month}
              onChange={(event) => chooseMonth(event.target.value)} className={`${controlClass} w-34 min-w-0`} />
            <button type="button" aria-label="Next month" className={`${buttonClass} w-8 shrink-0 px-0`} disabled={month >= currentMonth} onClick={() => chooseMonth(shiftAttendanceMonth(month, 1))}>&rsaquo;</button>
          </div>
        </div>
        <div className="col-span-2 min-w-0 2xl:col-span-1">
          <span className={labelClass}>Quick selection</span>
          <div role="group" aria-label="Quick selection" className="flex flex-wrap gap-1.5">
            {[{ label: "This month", date: currentMonth }, { label: "Last month", date: lastMonth }].map(({ label, date }) => (
              <button key={label} type="button" aria-pressed={month === date}
                className={`${buttonClass} aria-pressed:border-[#1467b1] aria-pressed:bg-[#eaf3fc] aria-pressed:text-[#175484]`} onClick={() => chooseMonth(date)}>{label}</button>
            ))}
          </div>
        </div>
        <OverviewMultiSelect label="CPO" allLabel="All CPOs" options={sites} selected={selectedSites} onChange={setSelectedSites} alignStart />
        <OverviewMultiSelect label="Status" options={statusOptions} selected={activeStatuses} onChange={setStatuses} />
        <OverviewMultiSelect label="Shift" options={tenkoAvailable ? shiftOptions : shiftOptions.map((option) => ({ ...option, disabled: true }))} selected={activeShifts} onChange={setShifts} alignStart />
        <OverviewMultiSelect label="Payment type" options={paymentOptions} selected={paymentsAvailable ? payments : []} onChange={setPayments} />
        <label className="min-w-0 md:col-span-3 2xl:col-span-1">
          <span className={labelClass}>Driver search</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name / FLS ID" className={`${controlClass} w-full`} />
        </label>
        <button type="button" className={`${buttonClass} justify-self-end text-[#175484]`} onClick={resetFilters}>Reset filters</button>
      </div>

      <dl aria-label="Monthly attendance summary" className="flex shrink-0 gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-4 md:overflow-visible md:pb-0 xl:grid-cols-6 2xl:grid-cols-11">
        {[{ label: "Drivers", value: notice ? null : filtered.length }, ...summary].map(({ label, value }) => (
          <div key={label} className="flex min-h-16 w-30 shrink-0 flex-col-reverse justify-center gap-1 rounded-lg border border-[#d6e2f0] bg-white px-2.5 py-2 md:w-auto">
            <dt className="text-[11px] leading-tight text-[#405b78]">{label}</dt>
            <dd className="text-xl leading-none font-bold text-slate-900 tabular-nums">{formatIncentiveUnits(value)}</dd>
          </div>
        ))}
      </dl>

      {!notice && !tenkoAvailable && <p role="status" className="shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">TENKO results are unavailable for this month.</p>}
      <div role="region" aria-label="Scrollable monthly driver table" tabIndex={0} className="max-h-[min(65dvh,38rem)] min-w-0 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-[#1467b1] lg:min-h-0 lg:max-h-none lg:flex-1">
        <table className="w-full min-w-[131rem] table-fixed border-separate border-spacing-0 text-xs">
          <colgroup>
            <col className="w-36" />
            <col className="w-16" />
            {metrics.map(({ id }) => <col key={id} className="w-[5.65rem]" />)}
            <col className="w-20" />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[#f1f5fa]">
            <tr>
              {sortableHeading("driver", "Driver / FLS ID", true, "sticky left-0 z-1 bg-[#f1f5fa]")}
              {sortableHeading("site", "CPO")}
              {metrics.map(({ id, label, groupStart: startsGroup }) => sortableHeading(id, label, availableMetrics.has(id), startsGroup ? groupStart : undefined))}
              <th scope="col" className={`${cell} text-[11px] font-medium text-[#405b78]`}>Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((driver) => (
              <tr key={driver.id} className="group h-12 hover:bg-[#f7faff]">
                <th scope="row" className={`${cell} sticky left-0 z-1 bg-white font-normal group-hover:bg-[#f7faff]`}>
                  <div title={driver.name} className="line-clamp-2 leading-tight font-semibold wrap-anywhere text-slate-900">{driver.name}</div>
                  <div className="mt-0.5 text-[10px] leading-3 text-slate-500">{driver.id}</div>
                </th>
                <td className={cell}>{driver.site ?? "—"}</td>
                {metrics.map((metric) => (
                  <td key={metric.id} className={`${cell} tabular-nums ${metric.groupStart ? groupStart : ""}`}>
                    {formatIncentiveUnits(metricValue(driver, metric))}
                  </td>
                ))}
                <td className={cell}>
                  <DriverDetailsLink id={driver.id} month={month} monthly className={`inline-flex items-center ${buttonClass}`} />
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={metrics.length + 3} className={cell}><div className="max-w-[calc(100vw-6rem)]">{notice ?? "No drivers match the selection."}</div></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
