"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import DriverDetailsLink from "./DriverDetailsLink";
import ColumnPicker, { useVisibleColumns } from "./ColumnPicker";
import { formatDuration, formatEndGap } from "@/lib/attendance/duration";
import { formatIncentiveUnits, getIncentiveUnits, getTotalIncentiveUnits, incentiveTypes } from "@/lib/incentives";
import { shiftAttendanceDate } from "@/lib/attendance/month";
import { shiftLabels } from "@/lib/attendance/shift";
import type { OverviewDriver } from "@/lib/attendance/queries";

type DriverStatus = OverviewDriver["status"];
type Site = { code: string; name: string };

const statusStyles = {
  OK: { label: "Complete Records", tone: "bg-[#e1f2e6] text-[#20613b]" },
  ON_SHIFT: { label: "Open Session", tone: "bg-[#e1eefb] text-[#175484]" },
  NEEDS_REVIEW: { label: "Needs Review", tone: "bg-[#fff2d7] text-[#80520f]" },
  NO_DATA: { label: "No Recorded Activity", tone: "bg-[#eaf0f5] text-[#3e5970]" },
  OUTSIDE_SCOPE: { label: "Outside Monitoring Scope", tone: "bg-[#f1eefb] text-[#4d3e82]" },
} as const satisfies Record<DriverStatus, { label: string; tone: string }>;

const incentiveByCol = { ot: 0, ns: 1, lh: 2, hw: 3 } as const;
const shiftOptions = [{ code: "DAY", label: "Day" }, { code: "NIGHT", label: "Night" }, { code: "UNKNOWN", label: "Unknown" }];

// Driver and CPO/Site stay frozen while the rest of the table scrolls
// horizontally — the site column's offset matches the driver column's
// fixed width below so it sits right after it, not on top of it.
const frozenClass = ["sticky left-0 z-1", "sticky left-[11rem] z-1"];

const colWidth: Record<string, string> = {
  driver: "w-[11rem]", site: "w-[3.75rem]", status: "w-[10.5rem]", shift: "w-[6.75rem]", pattern: "w-[5.5rem]",
  tests: "w-[4.5rem]", rawfirst: "w-[9rem]", rawlast: "w-[9rem]", start: "w-[9rem]", end: "w-[9rem]",
  attendance: "w-[6rem]", first: "w-[10.5rem]", last: "w-[10.5rem]", dtc: "w-[5rem]",
  running: "w-[8.5rem]", driving: "w-[8.5rem]", sessions: "w-[5.5rem]",
  startGap: "w-[5rem]", endGap: "w-[5rem]",
  ot: "w-[4.75rem]", ns: "w-[8.25rem]", lh: "w-[5rem]", hw: "w-[6.5rem]", total: "w-[5rem]",
};
const colTitle: Record<string, string> = {
  start: "Inferred TENKO start", end: "Inferred TENKO end",
  dtc: "Total elapsed time of valid DTC card sessions, merging any overlaps",
  endGap: "Time from the last DTC session end to the last TENKO test at or after it on the same Bangkok date",
  startGap: "Time from DTC's first movement that day back to the inferred TENKO start",
  pattern: "Time-of-day pattern read from this day's DTC sessions, not a confirmed schedule",
};

function cellContent(key: string, driver: OverviewDriver): ReactNode {
  switch (key) {
    case "site": return driver.site ?? "—";
    case "status": return <span className={`inline-block rounded px-1.5 py-1 text-[10px] leading-tight font-medium whitespace-nowrap ${statusStyles[driver.status].tone}`}>{statusStyles[driver.status].label}</span>;
    case "shift": return <>{shiftLabels[driver.shift.effective]}{driver.shift.manual && <span className="ml-1 text-[10px] text-[#175484]">(manual)</span>}</>;
    case "pattern": return driver.pattern ? shiftLabels[driver.pattern] : "—";
    case "tests": return driver.testsCount || "—";
    case "rawfirst": return driver.rawFirst ?? "—";
    case "rawlast": return driver.rawLast ?? "—";
    case "start": return driver.lastCheckIn ?? "—";
    case "end": return driver.lastCheckOut ?? "—";
    case "attendance": return formatDuration(driver.attendanceMinutes);
    case "first": return driver.dtcFirst ?? "—";
    case "last": return driver.dtcLast ?? "—";
    case "dtc": return formatDuration(driver.dtcTotalMinutes);
    case "running": return "—"; // DTC's own reported running time isn't in this report — only start/end of each swipe session
    case "driving": return "—"; // verified movement time needs DTC's vendor-confirmed trip data, not available here
    case "sessions": return driver.dtcSessionsCount || "—";
    case "startGap": return formatEndGap(driver.startGapMinutes);
    case "endGap": return formatEndGap(driver.endGapMinutes);
    case "total": return formatIncentiveUnits(getTotalIncentiveUnits(driver.incentives));
    default: {
      const incentiveIndex = incentiveByCol[key as keyof typeof incentiveByCol];
      if (incentiveIndex === undefined) return "—";
      return formatIncentiveUnits(getIncentiveUnits(driver.incentives, incentiveTypes[incentiveIndex].key));
    }
  }
}

export const controlClass = "h-9 rounded-md border border-[#cbd9ea] bg-white px-2.5 text-xs text-slate-900 focus-visible:outline-2 focus-visible:outline-[#1467b1]";
export const buttonClass = `${controlClass} whitespace-nowrap enabled:hover:bg-[#edf5fc] disabled:opacity-50`;
export const labelClass = "mb-1 block text-[11px] font-medium text-[#405b78]";
const cellClass = "border-b border-[#e0e8f0] px-2.5 py-2 align-middle";

function useOverviewFilters() {
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  return { selectedSites, setSelectedSites, search, setSearch };
}

const OverviewFilters = createContext<ReturnType<typeof useOverviewFilters> | null>(null);

export function useOverviewFilterContext() {
  const filters = useContext(OverviewFilters);
  if (!filters) throw new Error("DriverOverviewTable requires DriverOverviewWorkspace");
  return filters;
}

export function DriverOverviewWorkspace({ children }: { children: ReactNode }) {
  const filters = useOverviewFilters();
  return (
    <OverviewFilters.Provider value={filters}>
      <main className="flex w-full min-w-0 flex-1 flex-col gap-3 bg-white px-2.5 py-3 sm:px-4 lg:has-[#monthly-attendance]:h-dvh lg:has-[#monthly-attendance]:flex-none">
        <h1 className="sr-only">Driver Attendance</h1>
        {children}
      </main>
    </OverviewFilters.Provider>
  );
}

export default function DriverOverviewTable({ drivers, sites, workDate, today, notice, sourceNotice, onDateChange }: {
  drivers: OverviewDriver[];
  sites: Site[];
  workDate: string;
  today: string;
  notice?: ReactNode;
  sourceNotice?: ReactNode;
  onDateChange: (date: string) => void;
}) {
  const { selectedSites, setSelectedSites, search, setSearch } = useOverviewFilterContext();
  const [statuses, setStatuses] = useState<string[]>([]);
  const [shifts, setShifts] = useState<string[]>([]);
  const [payments, setPayments] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const yesterday = shiftAttendanceDate(today, -1);
  const query = search.trim().toLowerCase();
  const columnState = useVisibleColumns("daily");
  const visible = columnState.visible;
  const tenkoAvailable = !notice && !sourceNotice;
  const statusOptions = (Object.keys(statusStyles) as DriverStatus[]).map((key) => ({ code: key, label: statusStyles[key].label, disabled: !tenkoAvailable }));
  const paymentsAvailable = drivers.some((driver) => driver.incentives !== null);
  const paymentOptions = incentiveTypes.map(({ key, label }) => ({ code: key, label, disabled: !paymentsAvailable }));
  const activeStatuses = tenkoAvailable ? statuses : [];
  const activeShifts = tenkoAvailable ? shifts : [];

  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [selectedSites, search, statuses, shifts, payments, workDate]);

  const matchingDrivers = drivers.filter((driver) =>
    (selectedSites.length === 0 || (driver.site !== null && selectedSites.includes(driver.site))) &&
    (!query || driver.name.toLowerCase().includes(query) || driver.id.toLowerCase().includes(query)),
  );
  const filtered = matchingDrivers.filter((driver) =>
    (!activeStatuses.length || activeStatuses.includes(driver.status)) &&
    (!activeShifts.length || activeShifts.includes(driver.shift.effective)) &&
    (!paymentsAvailable || !payments.length || incentiveTypes.some(({ key }) => payments.includes(key) && (getIncentiveUnits(driver.incentives, key) ?? 0) > 0)),
  );

  const kpiSum = (f: (driver: OverviewDriver) => number) => matchingDrivers.reduce((sum, driver) => sum + f(driver), 0);
  const candidateWindows = matchingDrivers.filter((driver) => driver.status === "OK" || driver.status === "ON_SHIFT" || driver.status === "NEEDS_REVIEW").length;
  const paymentUnits = matchingDrivers.some((driver) => driver.incentives?.coverageConfirmed)
    ? matchingDrivers.reduce((sum, driver) => sum + (getTotalIncentiveUnits(driver.incentives) ?? 0), 0) : null;
  const kpis = [
    { label: "Drivers in scope", value: notice ? null : matchingDrivers.length },
    { label: "Tenko test records", value: notice ? null : kpiSum((driver) => driver.testsCount) },
    { label: "DTC sessions (selected basis)", value: notice ? null : kpiSum((driver) => driver.dtcSessionsCount) },
    { label: "Candidate windows", value: notice ? null : candidateWindows },
    { label: "Payment units", value: paymentUnits },
  ];

  function chooseDate(date: string) {
    if (date && date <= today && date !== workDate) onDateChange(date);
  }

  function resetFilters() {
    setSelectedSites([]);
    setSearch("");
    setStatuses([]);
    setShifts([]);
    setPayments([]);
  }

  return (
    <section aria-label="Daily attendance" className="flex min-w-0 flex-col gap-3">
      <div className="grid min-w-0 grid-cols-2 items-end gap-3 rounded-lg border border-[#d6e2f0] bg-[#f4f7fb] p-3 md:grid-cols-4 2xl:grid-cols-[auto_auto_repeat(4,minmax(5rem,1fr))_minmax(7rem,2fr)_auto]">
        <div className="col-span-2 min-w-0 2xl:col-span-1">
          <label htmlFor="attendance-work-date" className={labelClass}>Register date</label>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="Previous day" className={`${buttonClass} w-8 px-0`} onClick={() => chooseDate(shiftAttendanceDate(workDate, -1))}>&lsaquo;</button>
            <input id="attendance-work-date" type="date" lang="en-GB" max={today} value={workDate} onChange={(event) => chooseDate(event.target.value)} className={`${controlClass} w-36 min-w-0`} />
            <button type="button" aria-label="Next day" className={`${buttonClass} w-8 px-0`} disabled={workDate >= today} onClick={() => chooseDate(shiftAttendanceDate(workDate, 1))}>&rsaquo;</button>
          </div>
        </div>
        <div className="col-span-2 min-w-0 2xl:col-span-1">
          <span className={labelClass}>Quick selection</span>
          <div role="group" aria-label="Quick selection" className="flex flex-wrap gap-1.5">
            {[{ label: "Today", date: today }, { label: "Yesterday", date: yesterday }].map(({ label, date }) => (
              <button key={label} type="button" aria-pressed={workDate === date} className={`${buttonClass} aria-pressed:border-[#1467b1] aria-pressed:bg-[#eaf3fc] aria-pressed:text-[#175484]`} onClick={() => chooseDate(date)}>{label}</button>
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

      <div aria-label="Attendance summary" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {kpis.map(({ label, value }) => (
          <div key={label} className="flex min-h-[4.5rem] min-w-0 flex-col items-start justify-center gap-1 rounded-lg border border-[#d6e2f0] bg-white px-2.5 py-2 sm:px-3">
            <span className="text-[22px] leading-6 font-bold tabular-nums">{value ?? "—"}</span>
            <span className="text-[11px] leading-tight text-[#405b78]">{label}</span>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-[#405b78]">Daily attendance &amp; payment evidence · click driver name to open details</p>
        <ColumnPicker mode="daily" state={columnState} />
      </div>

      {sourceNotice}
      <div ref={list} role="region" aria-label="Scrollable driver table" tabIndex={0} className="max-h-[65dvh] min-w-0 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-[#1467b1] lg:max-h-[max(18rem,calc(100dvh-13rem))]">
        <table className="w-full min-w-[88rem] table-fixed border-separate border-spacing-0 text-xs">
          <colgroup>
            {visible.map(([key]) => <col key={key} className={colWidth[key] ?? "w-[5rem]"} />)}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[#f1f5fa]">
            <tr>
              {visible.map(([key, header], index) => (
                <th key={key} scope="col" title={colTitle[key]} className={`border-b border-[#dce6f1] px-2.5 py-2.5 text-left text-[11px] leading-tight font-medium whitespace-normal text-[#405b78] ${frozenClass[index] ? `${frozenClass[index]} bg-[#f1f5fa]` : ""}`}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((driver) => (
              <tr key={driver.id} className="group h-14 hover:bg-[#f7faff]">
                {visible.map(([key], index) => index === 0 ? (
                  <th key={key} scope="row" className={`${cellClass} ${frozenClass[0]} bg-white text-left font-normal group-hover:bg-[#f7faff]`}>
                    <DriverDetailsLink id={driver.id} month={workDate.slice(0, 7)} date={workDate} title={driver.name}
                      className="block truncate text-xs leading-[13px] font-semibold text-[#1467b1] hover:underline">
                      {driver.name}
                    </DriverDetailsLink>
                    <div className="mt-0.5 text-[10px] leading-3 text-slate-500">{driver.id}</div>
                    {driver.resignationDate && driver.resignationDate <= workDate && (
                      <span className="mt-1 inline-flex rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-gray-600">Resigned {driver.resignationDate}</span>
                    )}
                  </th>
                ) : index === 1 ? (
                  <td key={key} className={`${cellClass} ${frozenClass[1]} bg-white group-hover:bg-[#f7faff]`}>{cellContent(key, driver)}</td>
                ) : (
                  <td key={key} className={`${cellClass} tabular-nums`}>{cellContent(key, driver)}</td>
                ))}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={visible.length} className="border-b border-[#e0e8f0] p-3 text-sm text-slate-600">
                  <div className="max-w-[calc(100vw-3rem)]">{notice ?? (drivers.length === 0 ? "No employees yet." : "No drivers match the selection.")}</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function OverviewMultiSelect({ label, allLabel = "All", options, selected, onChange, alignStart = false }: {
  label: string;
  allLabel?: string;
  options: { code: string; name?: string; label?: string; disabled?: boolean }[];
  selected: string[];
  onChange?: (selected: string[]) => void;
  alignStart?: boolean;
}) {
  const id = useId();
  const dropdown = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const selectedLabels = selected.map((code) => options.find((option) => option.code === code)?.label ?? code).join(", ");

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      const details = dropdown.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, []);

  return (
    <div className="min-w-0">
      <span id={`${id}-label`} className={labelClass}>{label}</span>
      <details ref={dropdown} className="relative" onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        trigger.current?.focus();
      }}>
        <summary ref={trigger} aria-labelledby={`${id}-label ${id}-selection`} title={selectedLabels || undefined}
          className={`${controlClass} flex cursor-pointer list-none items-center justify-between gap-1 [&::-webkit-details-marker]:hidden`}>
          <span id={`${id}-selection`} className="truncate">{selectedLabels || "All"}</span>
          <span aria-hidden="true" className="shrink-0">▾</span>
        </summary>
        <div className={`absolute top-full z-30 mt-1 w-48 rounded-lg border border-[#cbd9ea] bg-white p-1.5 text-xs text-slate-900 shadow-md ${alignStart ? "left-0" : "right-0 md:right-auto md:left-0"}`}>
          <button type="button" aria-pressed={selected.length === 0} onClick={() => onChange?.([])}
            className="w-full rounded-md px-2 py-1.5 text-left font-medium hover:bg-[#edf5fc] aria-pressed:bg-[#edf5fc] aria-pressed:text-[#175484]">
            {allLabel}
          </button>
          <fieldset className="mt-1 max-h-52 min-w-0 overflow-y-auto border-t border-[#e0e8f0] pt-1">
            <legend className="sr-only">{label}</legend>
            {options.map(({ code, name, label: optionLabel, disabled }) => (
              <label key={code} title={name} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-[#edf5fc] has-disabled:cursor-default has-disabled:text-slate-400">
                <input type="checkbox" checked={selected.includes(code)} disabled={disabled || !onChange} className="size-4 accent-[#1467b1]"
                  onChange={(event) => onChange?.(event.target.checked ? [...selected, code] : selected.filter((value) => value !== code))} />
                {optionLabel ?? code}
              </label>
            ))}
          </fieldset>
        </div>
      </details>
    </div>
  );
}
