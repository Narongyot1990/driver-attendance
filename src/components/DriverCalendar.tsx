"use client";

import { buttonClass, panelClass, rowBorderClass, tabClass, tabGroupClass, tableHeadClass, tableHeadingClass, tableHoverClass } from "./ui-styles";

import { useState } from "react";
import type { CalendarDay, DayDetail, DayStatus, EventSource } from "@/lib/attendance/view-model";
import { formatDuration, formatEndGap } from "@/lib/attendance/duration";
import { formatIncentiveUnits, getIncentiveUnits, getTotalIncentiveUnits, incentiveTypes, type IncentiveType, type IncentiveUnits } from "@/lib/incentives";
import { shiftLabels } from "@/lib/attendance/shift";
import { shiftPlanCodes, type ShiftPlanCode } from "@/lib/shift-planner";
import { bangkokMidnight, toDateDMY, toDateStr, toTimeStr } from "@/lib/date";
import ShiftReview, { type ShiftReviewState } from "./ShiftReview";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dayStyles: Record<DayStatus, { label: string; mark: string; tone: string }> = {
  COMPLETE: { label: "Complete", mark: "✓", tone: "bg-emerald-100 text-emerald-800" },
  IN_PROGRESS: { label: "On shift", mark: "•", tone: "bg-blue-100 text-blue-800" },
  NEEDS_REVIEW: { label: "Needs review", mark: "!", tone: "bg-amber-100 text-amber-900" },
  ABSENT: { label: "No data", mark: "×", tone: "bg-rose-100 text-rose-800" },
  FUTURE: { label: "Upcoming", mark: "", tone: "bg-gray-100 text-gray-600" },
};
const calendarLegend = ["COMPLETE", "IN_PROGRESS", "NEEDS_REVIEW", "ABSENT"] as const;
const views = [{ id: "calendar", label: "Calendar" }, { id: "list", label: "List" }, { id: "payments", label: "Payments" }] as const;
const paymentTone = "border-amber-200 bg-amber-50 text-amber-950";
const monthTableScroll = `${panelClass} overflow-auto focus-visible:outline-2 focus-visible:outline-[#1467b1] lg:max-h-[clamp(14rem,calc(100dvh-25rem),50rem)]`;
const summaryLabels = [
  "Date", "Shift", "Status", "Tenko records", "Tenko start*", "Tenko end*", "Attendance window",
  "DTC first", "DTC last", "DTC sessions", "DTC session total", "DTC reported running", "Driving time (verified)",
  "Start gap", "End gap", ...incentiveTypes.map(({ label }) => label), "Total units",
];

export type MonthEvidence = {
  testsCount: number;
  testedDates: number;
  noTestDatesObserved: number;
  nonZeroReadings: number;
  dtcSessionsCount: number;
  dtcSessionTotalMinutes: number;
  candidateWindows: number;
  candidateAttendanceTotalMinutes: number;
};
export type PaymentRegisterRow = { date: string; paymentType: IncentiveType; qty: number; jobReason: string | null };

const flagTone = {
  info: "border-blue-200 bg-blue-50 text-blue-900",
  warn: "border-amber-200 bg-amber-50 text-amber-900",
  error: "border-rose-200 bg-rose-50 text-rose-900",
  neutral: "border-gray-200 bg-gray-50 text-gray-700",
};

const sourceStyle = {
  TENKO: "bg-teal-100 text-teal-800",
  DTC_GPS: "bg-indigo-100 text-indigo-800",
};

export default function DriverCalendar({ monthLabel, days, leadingBlanks, detailsByDate, defaultSelected, todayDate, incentivesByDate, employeeId, monthKey, shiftByDate, shiftPlanByDate, onShiftSaved, monthEvidence, paymentRegisterRows, dtcLinkStatus, tenkoAvailable }: {
  monthLabel: string;
  days: CalendarDay[];
  leadingBlanks: number;
  detailsByDate: Record<number, DayDetail>;
  defaultSelected: number;
  todayDate?: number;
  incentivesByDate: Record<number, IncentiveUnits | null>;
  employeeId: string;
  monthKey: string;
  shiftByDate: Record<number, ShiftReviewState>;
  shiftPlanByDate: Record<number, ShiftPlanCode | null>;
  onShiftSaved: () => void;
  monthEvidence: MonthEvidence;
  paymentRegisterRows: PaymentRegisterRow[];
  dtcLinkStatus: "linked" | "unmapped";
  tenkoAvailable: boolean;
}) {
  const planLabelByCode = Object.fromEntries(shiftPlanCodes.map((c) => [c.code, c.label]));
  // A colored left edge, not a full-cell tint — a tinted background read
  // as confusing once every cell in the month had one (hard to tell it
  // apart from the day's own status). A thin accent on just one edge
  // still carries the color at a glance without competing with the
  // status mark, times or incentive badge for the rest of the cell.
  const planEdgeByCode: Record<ShiftPlanCode, string> = {
    DS: "border-l-amber-400", NS: "border-l-indigo-400", OFF: "border-l-slate-400",
    AN: "border-l-emerald-400", SL: "border-l-rose-400", PL: "border-l-sky-400",
  };
  const planSwatchByCode: Record<ShiftPlanCode, string> = {
    DS: "bg-amber-400", NS: "bg-indigo-400", OFF: "bg-slate-400", AN: "bg-emerald-400", SL: "bg-rose-400", PL: "bg-sky-400",
  };
  const [selectedDate, setSelectedDate] = useState(defaultSelected);
  const [view, setView] = useState<(typeof views)[number]["id"]>("calendar");
  const day = days[selectedDate - 1];
  const detail = detailsByDate[selectedDate];
  const totals = { COMPLETE: 0, IN_PROGRESS: 0, NEEDS_REVIEW: 0, ABSENT: 0, FUTURE: 0 };
  for (const date of days) totals[date.status]++;
  const selectedIncentives = incentivesByDate[selectedDate] ?? null;
  const selectedUnits = getTotalIncentiveUnits(selectedIncentives);
  const selectedPayments = paymentRegisterRows.filter((row) => Number(row.date.slice(-2)) === selectedDate);
  const hasRegister = Object.values(incentivesByDate).some((units) => units?.coverageConfirmed) || paymentRegisterRows.length > 0;
  const monthlyUnits = paymentRegisterRows.reduce((total, row) => total + row.qty, 0);

  function revealMobilePanel(panelId: string) {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(panelId)?.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "start" });
    }
  }

  function selectDay(date: number) {
    setSelectedDate(date);
    revealMobilePanel("driver-timeline");
  }

  function openMonthlyRegister() {
    setView("payments");
    revealMobilePanel("driver-month-view");
  }

  return (
    <div className="min-w-0 space-y-3">
      <section aria-label="Month summary" className="grid grid-cols-3 gap-1.5 sm:gap-2 md:grid-cols-5">
        {calendarLegend.map((status) => <SummaryStat key={status} status={status} count={totals[status]} />)}
        <button type="button" onClick={openMonthlyRegister} aria-controls="driver-month-view"
          className={`col-span-2 flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 md:col-span-1 ${monthlyUnits ? paymentTone : "border-slate-200 bg-white text-slate-700"}`}>
          <span className="text-xs font-semibold">Incentive units</span>
          <span className="text-lg leading-6 font-semibold tabular-nums">{formatIncentiveUnits(hasRegister ? monthlyUnits : null)}</span>
        </button>
      </section>

      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1.06fr)_minmax(0,1fr)] lg:items-start 2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] 2xl:gap-4">
        <section id="driver-month-view" aria-labelledby="calendar-title" className={`${panelClass} min-w-0 p-3 sm:p-3.5 2xl:p-4`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="calendar-title" className="text-sm font-semibold text-slate-900 sm:text-base">{monthLabel}</h2>
            <div role="group" aria-label="Attendance view" className={tabGroupClass}>
              {views.map(({ id, label }) => (
                <button key={id} type="button" aria-pressed={view === id} aria-controls="driver-month-view" onClick={() => setView(id)}
                  className={tabClass(view === id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {view === "calendar" ? (
            <>
              <div aria-hidden="true" className="mb-1.5 grid grid-cols-7 gap-1 sm:gap-1.5">
                {weekdays.map((weekday) => (
                  <span key={weekday} className="text-center text-[11px] font-medium text-gray-600">{weekday}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {Array.from({ length: leadingBlanks }, (_, i) => <div key={i} aria-hidden="true" />)}
                {days.map((date) => {
                  const style = dayStyles[date.status];
                  const selected = date.date === selectedDate;
                  const current = date.date === todayDate;
                  const title = detailsByDate[date.date].title;
                  const checkIn = date.checkIn ? toTimeStr(date.checkIn) : null;
                  const checkOut = date.checkOut ? toTimeStr(date.checkOut) : null;
                  const units = getTotalIncentiveUnits(incentivesByDate[date.date] ?? null) ?? 0;
                  const plannedCode = shiftPlanByDate[date.date] ?? null;
                  const description = [
                    title,
                    style.label,
                    plannedCode && `Planned ${planLabelByCode[plannedCode]}`,
                    checkIn && `TENKO Start ${checkIn}`,
                    checkOut && `TENKO End ${checkOut}`,
                    units > 0 && `${formatIncentiveUnits(units)} incentive ${units === 1 ? "unit" : "units"}`,
                  ].filter(Boolean).join(", ");
                  return (
                    <button
                      key={date.date}
                      type="button"
                      aria-label={description}
                      aria-pressed={selected}
                      aria-current={current ? "date" : undefined}
                      aria-controls="driver-timeline"
                      onClick={() => selectDay(date.date)}
                      className={`flex min-h-12 min-w-0 flex-col rounded-md border p-1 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700 sm:min-h-[3.45rem] sm:px-1.5 2xl:min-h-[clamp(3.5rem,7dvh,5.25rem)] 2xl:p-2 ${plannedCode ? `border-l-4 ${planEdgeByCode[plannedCode]}` : ""} ${selected ? "border-[#1467b1] bg-[#eaf3fc] ring-1 ring-inset ring-[#1467b1]" : date.status === "FUTURE" ? "border-dashed border-slate-200 text-slate-500 hover:bg-slate-50" : "border-slate-200 text-slate-900 hover:border-blue-300 hover:bg-slate-50"}`}
                    >
                      <span className="flex w-full items-center justify-between gap-1">
                        <span className={`text-xs leading-4 font-semibold tabular-nums 2xl:text-sm ${current ? "underline underline-offset-2" : ""}`}>{date.date}</span>
                        <span aria-hidden="true" className={`flex size-3.5 shrink-0 items-center justify-center rounded text-[10px] leading-none font-bold sm:size-4 ${style.mark ? style.tone : "invisible"}`}>
                          {style.mark}
                        </span>
                      </span>
                      {checkIn && <span aria-hidden="true" className="mt-0.5 hidden text-[10px] leading-3 text-slate-600 tabular-nums sm:block 2xl:mt-1 2xl:text-xs">
                        {checkIn}{checkOut && <>–<wbr />{checkOut}</>}
                      </span>}
                      {units > 0 && <span aria-hidden="true" className="mt-auto inline-flex w-fit items-center rounded bg-amber-100 px-1 text-[10px] leading-[14px] font-semibold text-amber-950 tabular-nums 2xl:px-1.5 2xl:text-xs">
                        +{formatIncentiveUnits(units)}
                      </span>}
                    </button>
                  );
                })}
              </div>
              <div aria-label="Calendar legend" className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-gray-600 sm:mt-3 sm:gap-x-3">
                {calendarLegend.map((status) => {
                  const { label, mark, tone } = dayStyles[status];
                  return (
                    <span key={status} className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className={`inline-flex size-3.5 items-center justify-center rounded leading-none font-bold ${tone}`}>{mark}</span>
                      {label}
                    </span>
                  );
                })}
                <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="rounded bg-amber-100 px-1 font-semibold text-amber-950">+</span> Incentive units</span>
                <span className="inline-flex items-center gap-2 border-l border-gray-200 pl-2.5">
                  <span aria-hidden="true" className="flex items-center gap-1">
                    {shiftPlanCodes.map(({ code }) => <span key={code} title={planLabelByCode[code]} className={`size-3 rounded-sm ${planSwatchByCode[code]}`} />)}
                  </span>
                  Planned shift (Shift Planner)
                </span>
                <a href="#driver-timeline" className="ml-auto font-semibold text-blue-800 underline underline-offset-2 lg:hidden">Day details ↓</a>
              </div>
            </>
          ) : view === "list" ? (
            <div role="region" aria-label="Monthly attendance table" tabIndex={0} className={`max-h-96 ${monthTableScroll}`}>
              <table className="w-full text-left text-xs">
                <thead className={`${tableHeadClass} sticky top-0 z-10`}>
                  <tr>{summaryLabels.map((label) => (
                    <th key={label} scope="col" className={`${tableHeadingClass} whitespace-normal ${label.startsWith("Tenko") ? "bg-teal-50 text-teal-800" : label.startsWith("DTC") || label === "Driving time (verified)" ? "bg-violet-50 text-violet-800" : ""}`}>
                      {label}
                    </th>
                  ))}</tr>
                </thead>
                <tbody className={rowBorderClass}>
                  {days.filter((date) => date.status !== "FUTURE").map((date) => (
                    <tr key={date.date} className={date.date === selectedDate ? "bg-[#eaf3fc]" : tableHoverClass}>
                      <th scope="row" className="px-2.5 py-2.5 font-medium whitespace-nowrap">
                        <button type="button" aria-pressed={date.date === selectedDate} aria-controls="driver-timeline" onClick={() => selectDay(date.date)} className="rounded underline decoration-slate-400 underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">
                          {detailsByDate[date.date].title}
                        </button>
                      </th>
                      <td className="px-2.5 py-2.5 whitespace-nowrap">{shiftLabels[date.shift.effective]}{date.shift.manual && " (manual)"}</td>
                      <td className="px-2.5 py-2.5"><DayBadge status={date.status} /></td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.testsCount || "—"}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.checkIn ? toTimeStr(date.checkIn) : "—"}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.checkOut ? toTimeStr(date.checkOut) : "—"}</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">{formatDuration(date.attendanceMinutes)}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.gpsFirst ? toTimeStr(date.gpsFirst) : "—"}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.gpsLast ? toTimeStr(date.gpsLast) : "—"}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.dtcSessionsCount || "—"}</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">{formatDuration(date.dtcTotalMinutes)}</td>
                      <td className="px-2.5 py-2.5 text-gray-500">—</td>
                      <td className="px-2.5 py-2.5 text-gray-500">—</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">{formatEndGap(date.startGapMinutes)}</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">
                        {formatEndGap(date.endGapMinutes)}
                      </td>
                      {incentiveTypes.map(({ key }) => (
                        <td key={key} className="px-2.5 py-2.5 tabular-nums">
                          {formatIncentiveUnits(getIncentiveUnits(incentivesByDate[date.date] ?? null, key))}
                        </td>
                      ))}
                      <td className="px-2.5 py-2.5 tabular-nums">
                        {formatIncentiveUnits(getTotalIncentiveUnits(incentivesByDate[date.date] ?? null))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <PaymentRegister rows={paymentRegisterRows} available={hasRegister} selectedDate={selectedDate} onSelect={selectDay} />
          )}
          <details className="mt-3 border-t border-slate-100 pt-2 2xl:hidden">
            <summary className="cursor-pointer text-xs font-semibold text-slate-700">
              Monthly evidence <span className="ml-1 font-normal text-slate-500">· DTC {dtcLinkStatus === "linked" ? "linked" : "unmapped"}</span>
            </summary>
            <MonthlyEvidenceStats evidence={monthEvidence} tenkoAvailable={tenkoAvailable} />
          </details>
        </section>

        <div className="min-w-0 space-y-3 2xl:space-y-4">
          <section id="driver-timeline" aria-labelledby="timeline-title" className={`${panelClass} flex min-w-0 scroll-mt-3 flex-col overflow-hidden lg:max-h-[max(25rem,calc(100dvh-10rem))] 2xl:max-h-[max(19rem,calc(100dvh-23rem))]`}>
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 sm:px-3.5 2xl:px-4">
              <div aria-live="polite" className="flex flex-wrap items-center gap-2">
                <h2 id="timeline-title" className="text-sm font-semibold text-slate-900 sm:text-base">{detail.title}</h2>
                <DayBadge status={day.status} />
              </div>
              <div role="group" aria-label="Select day" className="inline-flex items-center gap-1">
                <a href="#driver-month-view" className="mr-1 text-[11px] font-semibold text-blue-900 underline underline-offset-2 lg:hidden">Back to month</a>
                <DayStep label="Previous day" disabled={selectedDate <= 1} onClick={() => setSelectedDate(selectedDate - 1)}>&lsaquo;</DayStep>
                <DayStep label="Next day" disabled={selectedDate >= days.length} onClick={() => setSelectedDate(selectedDate + 1)}>&rsaquo;</DayStep>
              </div>
            </header>
            <div key={selectedDate} className="min-h-0 space-y-2.5 px-3 py-2.5 sm:px-3.5 lg:overflow-y-auto lg:overscroll-contain 2xl:space-y-3 2xl:px-4 2xl:py-3">
              <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                <TimelineTime label="TENKO start" source="TENKO" value={day.checkIn} selectedDay={day.date} />
                <TimelineTime label="TENKO end" source="TENKO" value={day.checkOut} selectedDay={day.date} fallback={day.status === "IN_PROGRESS" ? "Pending" : undefined} />
                <TimelineTime label="Attendance" value={null} fallback={formatDuration(day.attendanceMinutes)} />
                <TimelineTime label="DTC total" source="DTC_GPS" value={null} fallback={formatDuration(day.dtcTotalMinutes)} />
              </dl>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <span>Start gap <b className="text-slate-800">{formatEndGap(day.startGapMinutes)}</b></span>
                <span>End gap <b className="text-slate-800">{formatEndGap(day.endGapMinutes)}</b></span>
                <details>
                  <summary className="cursor-pointer font-semibold text-blue-900">More timing</summary>
                  <dl className="mt-1.5 grid grid-cols-3 gap-1.5">
                    <TimelineTime label="DTC first" source="DTC_GPS" value={day.gpsFirst} selectedDay={day.date} />
                    <TimelineTime label="DTC last" source="DTC_GPS" value={day.gpsLast} selectedDay={day.date} />
                    <TimelineTime label="Last TENKO test" source="TENKO" value={day.lastTenkoAt} selectedDay={day.date} />
                  </dl>
                </details>
              </div>
              {selectedPayments.length > 0 && (
                <div className={`rounded-lg border px-2.5 py-2 ${paymentTone}`}>
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <h3 className="text-xs font-semibold">Incentives <span className="ml-1 font-normal">· {formatIncentiveUnits(selectedUnits)} {selectedUnits === 1 ? "unit" : "units"}</span></h3>
                    <button type="button" className="text-[11px] font-semibold underline underline-offset-2" onClick={openMonthlyRegister}>Monthly register</button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {incentiveTypes.map(({ key, label }) => {
                      const quantity = getIncentiveUnits(selectedIncentives, key);
                      return quantity ? <span key={key} className="rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-medium">{label} <b className="ml-0.5 tabular-nums">{formatIncentiveUnits(quantity)}</b></span> : null;
                    })}
                  </div>
                  {selectedPayments.some((row) => row.jobReason) && (
                    <details className="mt-1.5 text-[11px]">
                      <summary className="cursor-pointer font-medium">Payment entries</summary>
                      <ul className="mt-1 space-y-0.5">
                        {selectedPayments.map((row, index) => <li key={index} className="wrap-anywhere">{paymentLabel(row.paymentType)} ×{formatIncentiveUnits(row.qty)}{row.jobReason && ` · ${row.jobReason}`}</li>)}
                      </ul>
                    </details>
                  )}
                </div>
              )}
              {day.status !== "FUTURE" && (
                <ShiftReview employeeId={employeeId} date={`${monthKey}-${String(selectedDate).padStart(2, "0")}`}
                  state={shiftByDate[selectedDate]} onSaved={onShiftSaved} />
              )}
              {detail.flag && (
                <p className={`rounded-md border px-2.5 py-1.5 text-xs leading-relaxed ${flagTone[detail.flag.tone]}`}>
                  {detail.flag.text}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2">
                <h3 className="text-xs font-semibold text-slate-900">Evidence timeline</h3>
                <span className="text-[11px] text-slate-600">{day.testsCount} TENKO · {day.dtcSessionsCount} DTC · Bangkok time</span>
              </div>
              {detail.timeline.length > 0 ? (
                <ol aria-label="Daily events" className="ml-1.5 space-y-2 border-l border-slate-200">
                  {detail.timeline.map((event, i) => (
                    <li key={i} className="relative min-w-0 pl-3.5 2xl:grid 2xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] 2xl:items-baseline 2xl:gap-x-2.5">
                      <span aria-hidden="true" className={`absolute top-1.5 -left-[4.5px] size-2 rounded-full ring-2 ring-white ${event.source === "TENKO" ? "bg-teal-500" : "bg-indigo-500"}`} />
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <EventTime start={event.start} end={event.end} />
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${sourceStyle[event.source]}`}>
                          {event.source === "TENKO" ? "TENKO" : "DTC GPS"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed wrap-anywhere text-gray-700 2xl:mt-0 2xl:text-[13px]">{event.label}</p>
                    </li>
                  ))}
                </ol>
              ) : !detail.flag && (
                <p className="py-2 text-sm text-gray-600">No activity recorded on this day.</p>
              )}
            </div>
          </section>
          <aside aria-labelledby="wide-monthly-evidence" className={`${panelClass} hidden p-4 2xl:block`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="wide-monthly-evidence" className="text-sm font-semibold text-slate-900">Monthly evidence</h3>
              <span className="text-xs text-slate-600">DTC {dtcLinkStatus === "linked" ? "linked" : "unmapped"}</span>
            </div>
            <MonthlyEvidenceStats evidence={monthEvidence} tenkoAvailable={tenkoAvailable} />
          </aside>
        </div>
      </div>

    </div>
  );
}

function paymentLabel(type: IncentiveType) {
  return incentiveTypes.find(({ key }) => key === type)?.label ?? type;
}

function PaymentRegister({ rows, available, selectedDate, onSelect }: {
  rows: PaymentRegisterRow[]; available: boolean; selectedDate: number; onSelect: (date: number) => void;
}) {
  return (
    <section aria-label="Monthly payment register">
      <dl className="mb-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {incentiveTypes.map(({ key, label }) => {
          const entries = rows.filter((row) => row.paymentType === key);
          return <EvidenceStat key={key} label={label} value={formatIncentiveUnits(available ? entries.reduce((sum, row) => sum + row.qty, 0) : null)} />;
        })}
      </dl>
      {rows.length ? (
        <div role="region" aria-label="Payment register rows" tabIndex={0} className={`max-h-80 ${monthTableScroll}`}>
          <table className="w-full text-left text-xs 2xl:text-[13px]">
            <thead className={`${tableHeadClass} sticky top-0 z-10`}>
              <tr>{["Date", "Payment type", "Qty", "Job / Trip / Reason"].map((label) => <th key={label} scope="col" className="px-2 py-2 font-semibold">{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, index) => {
                const date = Number(row.date.slice(-2));
                return (
                  <tr key={index} className={date === selectedDate ? "bg-blue-50" : undefined}>
                    <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                      <button type="button" aria-controls="driver-timeline" aria-pressed={date === selectedDate}
                        className="font-medium text-blue-900 underline underline-offset-2" onClick={() => onSelect(date)}>
                        {toDateDMY(bangkokMidnight(row.date))}
                      </button>
                    </td>
                    <td className="px-2 py-1.5">{paymentLabel(row.paymentType)}</td>
                    <td className="px-2 py-1.5 font-semibold tabular-nums">{formatIncentiveUnits(row.qty)}</td>
                    <td className="px-2 py-1.5 wrap-anywhere text-slate-700">{row.jobReason ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="py-2 text-xs text-slate-600">{available ? "No incentive entries for this month." : "Payment register unavailable for this month."}</p>}
    </section>
  );
}

function DayStep({ label, disabled, onClick, children }: {
  label: string; disabled: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return <button type="button" aria-label={label} disabled={disabled} onClick={onClick}
    className={`${buttonClass} size-7 px-0 text-base leading-none font-semibold`}>{children}</button>;
}

function SummaryStat({ status, count }: { status: typeof calendarLegend[number]; count: number }) {
  const { label, tone } = dayStyles[status];
  return (
    <dl className={`${panelClass} flex min-w-0 items-center justify-between gap-1 px-1.5 py-1.5 sm:gap-1.5 sm:px-3 sm:py-2`}>
      <dt className="flex min-w-0 items-center gap-1 text-[11px] leading-tight font-medium text-slate-700 sm:gap-1.5 sm:text-xs">
        <span aria-hidden="true" className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded text-xs sm:size-4 ${tone}`}>{dayStyles[status].mark}</span>
        {label}
      </dt>
      <dd className="text-sm leading-6 font-semibold text-slate-900 tabular-nums sm:text-lg">{count}</dd>
    </dl>
  );
}

function EvidenceStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-0 rounded-md bg-slate-50 px-2 py-1.5">
      <dt className="text-[11px] leading-tight font-medium text-slate-600">{label}</dt>
      <dd className="mt-0.5 text-sm leading-5 font-semibold text-slate-900 tabular-nums">{value}</dd>
    </div>
  );
}

function MonthlyEvidenceStats({ evidence, tenkoAvailable }: { evidence: MonthEvidence; tenkoAvailable: boolean }) {
  return (
    <dl className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      <EvidenceStat label="TENKO tests" value={tenkoAvailable ? evidence.testsCount : "—"} />
      <EvidenceStat label="Tested dates" value={tenkoAvailable ? evidence.testedDates : "—"} />
      <EvidenceStat label="Dates without tests" value={tenkoAvailable ? evidence.noTestDatesObserved : "—"} />
      <EvidenceStat label="Flagged / non-zero" value={tenkoAvailable ? evidence.nonZeroReadings : "—"} />
      <EvidenceStat label="DTC sessions" value={evidence.dtcSessionsCount} />
      <EvidenceStat label="DTC session total" value={formatDuration(evidence.dtcSessionTotalMinutes)} />
      <EvidenceStat label="Candidate windows" value={tenkoAvailable ? evidence.candidateWindows : "—"} />
      <EvidenceStat label="Candidate attendance" value={formatDuration(tenkoAvailable ? evidence.candidateAttendanceTotalMinutes : null)} />
    </dl>
  );
}

function DayBadge({ status }: { status: DayStatus }) {
  const { label, tone } = dayStyles[status];
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${tone}`}>{label}</span>;
}

function EventTime({ start, end }: { start: Date; end?: Date }) {
  const spansMidnight = end && toDateStr(start) !== toDateStr(end);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1 gap-y-0.5 text-xs font-semibold text-gray-900 tabular-nums">
      <time dateTime={start.toISOString()} className="whitespace-nowrap">
        <span className="font-normal text-gray-600">{toDateDMY(start)}</span> {toTimeStr(start)}
      </time>
      {end && (
        <>
          <span>–</span>
          <time dateTime={end.toISOString()} className="whitespace-nowrap">
            {spansMidnight && <><span className="font-normal text-gray-600">{toDateDMY(end)}</span>{" "}</>}
            {toTimeStr(end)}
          </time>
        </>
      )}
    </span>
  );
}

function TimelineTime({ label, value, source, fallback = "—", selectedDay }: { label: string; value: Date | null; source?: EventSource; fallback?: string; selectedDay?: number }) {
  const dtColor = source === "TENKO" ? "text-teal-700" : source === "DTC_GPS" ? "text-violet-700" : "text-gray-600";
  return (
    <div className="min-w-0 rounded-md bg-slate-50 px-2 py-1.5">
      <dt className={`text-[11px] font-medium ${dtColor}`}>{label}</dt>
      <dd className="mt-0.5 text-sm leading-tight font-semibold text-gray-900 tabular-nums">
        {value ? (
          <time dateTime={value.toISOString()} className="flex flex-wrap gap-x-1 gap-y-0.5">
            <span>{toTimeStr(value)}</span>
            {Number(toDateStr(value).slice(-2)) !== selectedDay && <span className="text-[11px] font-normal text-gray-600">{toDateDMY(value)}</span>}
          </time>
        ) : fallback}
      </dd>
    </div>
  );
}
