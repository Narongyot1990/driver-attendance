"use client";

import { panelClass, tableHeadClass, toolbarClass } from "./ui-styles";

import { useState, type ReactNode } from "react";
import { buttonClass, controlClass, labelClass, OverviewMultiSelect, useOverviewFilterContext } from "./DriverOverviewTable";
import ColumnPicker, { useVisibleColumns } from "./ColumnPicker";
import DriverDetailsLink from "./DriverDetailsLink";
import { shiftAttendanceMonth } from "@/lib/attendance/month";
import { formatDuration } from "@/lib/attendance/duration";
import { shiftLabels } from "@/lib/attendance/shift";
import { formatIncentiveUnits, getIncentiveUnits, getTotalIncentiveUnits, incentiveTypes } from "@/lib/incentives";
import type { MonthlyOverviewDriver } from "@/lib/attendance/queries";

type CountField = "dayShifts" | "nightShifts" | "unknownShifts";
const pendingOptions = (labels: string[]) => labels.map((label) => ({ code: label, label, disabled: true }));
const shiftOptions = [
  { code: "DAY", label: "Day" },
  { code: "NIGHT", label: "Night" },
  { code: "UNKNOWN", label: "Unknown" },
];
const shiftField: Record<string, CountField> = { DAY: "dayShifts", NIGHT: "nightShifts", UNKNOWN: "unknownShifts" };

const cell = "border-b border-[#e0e8f0] px-2.5 py-2 text-left align-middle";
// Driver and CPO/Site stay frozen while the rest of the table scrolls
// horizontally — the site column's offset matches the name column's
// fixed width (w-44 = 11rem) below so it sits right after it.
const frozenClass = ["sticky left-0 z-1", "sticky left-44 z-1"];
const incentiveByCol = { ot: 0, ns: 1, lh: 2, hw: 3 } as const;

// Numeric fields read straight off MonthlyOverviewDriver, keyed by our
// column key — covers every column except the few with their own
// rendering (tendency's label, attendance/dtc's duration format, and the
// payment columns, which read from `incentives` instead).
const numericField: Record<string, keyof MonthlyOverviewDriver> = {
  recorded: "recordedDates", complete: "completeBoth", candidate: "candidateWindows", tests: "testsCount",
  tenko: "tenkoDates", dtcDays: "dtcDates", dtcOnly: "dtcOnlyDates",
  day: "dayShifts", night: "nightShifts", unknown: "unknownShifts",
  dtcDayBlocks: "dtcDayBlocks", dtcNightBlocks: "dtcNightBlocks", dtcUnknownBlocks: "dtcUnknownBlocks",
  pre: "missingPreTest", post: "missingPostTest", noDtc: "noDtcDates", noActivity: "noActivityDates", end3: "endGapOver3h",
};

function monthlyCellContent(key: string, driver: MonthlyOverviewDriver): ReactNode {
  if (key === "tendency") return driver.tendency ? shiftLabels[driver.tendency] : "—";
  if (key === "attendance") return formatDuration(driver.attendanceMinutesSum);
  if (key === "dtc") return formatDuration(driver.dtcMinutesSum);
  if (key === "total") return formatIncentiveUnits(getTotalIncentiveUnits(driver.incentives));
  const incentiveIndex = incentiveByCol[key as keyof typeof incentiveByCol];
  if (incentiveIndex !== undefined) return formatIncentiveUnits(getIncentiveUnits(driver.incentives, incentiveTypes[incentiveIndex].key));
  const field = numericField[key];
  return field ? formatIncentiveUnits(driver[field] as number | null) : "—";
}

function monthlySortValue(key: string, driver: MonthlyOverviewDriver): number | string | null {
  if (key === "tendency") return driver.tendency ? shiftLabels[driver.tendency] : null;
  if (key === "attendance") return driver.attendanceMinutesSum;
  if (key === "dtc") return driver.dtcMinutesSum;
  if (key === "total") return getTotalIncentiveUnits(driver.incentives);
  const incentiveIndex = incentiveByCol[key as keyof typeof incentiveByCol];
  if (incentiveIndex !== undefined) return getIncentiveUnits(driver.incentives, incentiveTypes[incentiveIndex].key);
  const field = numericField[key];
  return field ? (driver[field] as number | null) : null;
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
  const [sort, setSort] = useState<{ key: string; descending: boolean }>({ key: "name", descending: false });
  const columnState = useVisibleColumns("monthly");
  const visible = columnState.visible;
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

  function sortValue(driver: MonthlyOverviewDriver) {
    if (sort.key === "name") return driver.id;
    if (sort.key === "site") return driver.site;
    return monthlySortValue(sort.key, driver);
  }
  const rows = filtered.toSorted((a, b) => {
    const left = sortValue(a);
    const right = sortValue(b);
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
    return (sort.descending ? -order : order) || a.id.localeCompare(b.id);
  });
  const sum = (field: keyof MonthlyOverviewDriver) => {
    const values = filtered.map((driver) => driver[field]).filter((v): v is number => typeof v === "number");
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const reportedUnits = filtered.some((driver) => driver.incentives?.coverageConfirmed)
    ? filtered.reduce((sum, driver) => sum + (getTotalIncentiveUnits(driver.incentives) ?? 0), 0) : null;
  const kpis = [
    { label: "Drivers in scope", value: notice ? null : filtered.length },
    { label: "Tenko test records", value: sum("testsCount") },
    { label: "DTC recorded driver-dates", value: sum("dtcDates") },
    { label: "Candidate windows", value: sum("candidateWindows") },
    { label: "Reported payment units", value: reportedUnits },
  ];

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

  function sortableHeading(id: string, label: string, className = "") {
    const active = sort.key === id;
    return (
      <th key={id} scope="col" aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined} className={`${cell} ${className}`}>
        <button type="button"
          onClick={() => setSort({ key: id, descending: active && !sort.descending })}
          className="flex w-full items-start justify-between gap-1 text-left text-[11px] leading-tight font-medium text-[#405b78] hover:text-[#1467b1] focus-visible:outline-2 focus-visible:outline-[#1467b1]">
          <span className="whitespace-normal">{label}</span>
          <span aria-hidden="true" className={active ? "text-[#1467b1]" : "text-slate-400"}>{active ? (sort.descending ? "↓" : "↑") : "↕"}</span>
        </button>
      </th>
    );
  }

  return (
    <section id="monthly-attendance" aria-label="Monthly attendance" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <div className={`${toolbarClass} grid min-w-0 shrink-0 grid-cols-2 items-end gap-3 md:grid-cols-4 2xl:grid-cols-[auto_auto_repeat(4,minmax(5rem,1fr))_minmax(7rem,2fr)_auto]`}>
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

      <dl aria-label="Monthly attendance summary" className="flex shrink-0 gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-5 md:overflow-visible md:pb-0">
        {kpis.map(({ label, value }) => (
          <div key={label} className={`${panelClass} flex min-h-16 w-30 shrink-0 flex-col-reverse justify-center gap-1 px-2.5 py-2 md:w-auto`}>
            <dt className="text-[11px] leading-tight text-[#405b78]">{label}</dt>
            <dd className="text-xl leading-none font-bold text-slate-900 tabular-nums">{formatIncentiveUnits(value)}</dd>
          </div>
        ))}
      </dl>

      {!notice && !tenkoAvailable && <p role="status" className="shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">TENKO results are unavailable for this month.</p>}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="text-[11px] text-[#405b78]">Monthly operational &amp; payment metrics · click driver name to open details</p>
        <ColumnPicker mode="monthly" state={columnState} />
      </div>
      <div role="region" aria-label="Scrollable monthly driver table" tabIndex={0} className="max-h-[min(65dvh,38rem)] min-w-0 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-[#1467b1] lg:min-h-0 lg:max-h-none lg:flex-1">
        <table className="w-full min-w-[131rem] table-fixed border-separate border-spacing-0 text-xs">
          <colgroup>
            {visible.map(([key]) => <col key={key} className={key === "name" ? "w-44" : "w-[5.65rem]"} />)}
          </colgroup>
          <thead className={`${tableHeadClass} sticky top-0 z-10`}>
            <tr>
              {visible.map(([key, label], index) => sortableHeading(key, label, frozenClass[index] ? `${frozenClass[index]} bg-[#f1f5fa]` : ""))}
            </tr>
          </thead>
          <tbody>
            {rows.map((driver) => (
              <tr key={driver.id} className="group h-12 hover:bg-[#f7faff]">
                {visible.map(([key], index) => index === 0 ? (
                  <th key={key} scope="row" className={`${cell} ${frozenClass[0]} bg-white font-normal group-hover:bg-[#f7faff]`}>
                    <DriverDetailsLink id={driver.id} month={month} monthly title={driver.name}
                      className="block truncate leading-tight font-semibold text-[#1467b1] hover:underline">
                      {driver.name}
                    </DriverDetailsLink>
                    <div className="mt-0.5 text-[10px] leading-3 text-slate-500">{driver.id}</div>
                    {driver.resignationDate && driver.resignationDate.slice(0, 7) <= month && (
                      <span className="mt-1 inline-flex rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-gray-600">Resigned {driver.resignationDate}</span>
                    )}
                  </th>
                ) : key === "site" ? (
                  <td key={key} className={`${cell} ${frozenClass[1]} bg-white group-hover:bg-[#f7faff]`}>{driver.site ?? "—"}</td>
                ) : (
                  <td key={key} className={`${cell} tabular-nums`}>{monthlyCellContent(key, driver)}</td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={visible.length} className={cell}><div className="max-w-[calc(100vw-6rem)]">{notice ?? "No drivers match the selection."}</div></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
