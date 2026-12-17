"use client";

import { useState } from "react";
import type { CalendarDay, DayDetail, DayStatus, EventSource } from "@/lib/attendance/view-model";
import { formatDuration, formatEndGap } from "@/lib/attendance/duration";
import { formatIncentiveUnits, getIncentiveUnits, incentiveTypes, type IncentiveUnits } from "@/lib/incentives";
import { toDateStr, toTimeStr } from "@/lib/date";
import ShiftReview, { type ShiftReviewState } from "./ShiftReview";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const timelineDate = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Bangkok",
});

const dayStyles: Record<DayStatus, { label: string; mark: string; tone: string }> = {
  COMPLETE: { label: "Complete", mark: "✓", tone: "bg-emerald-100 text-emerald-800" },
  IN_PROGRESS: { label: "On shift", mark: "•", tone: "bg-blue-100 text-blue-800" },
  NEEDS_REVIEW: { label: "Needs review", mark: "!", tone: "bg-amber-100 text-amber-900" },
  ABSENT: { label: "No data", mark: "×", tone: "bg-rose-100 text-rose-800" },
  FUTURE: { label: "Upcoming", mark: "", tone: "bg-gray-100 text-gray-600" },
};
const calendarLegend = ["COMPLETE", "IN_PROGRESS", "NEEDS_REVIEW", "ABSENT"] as const;
const views = [{ id: "calendar", label: "Calendar view" }, { id: "list", label: "List view" }] as const;
const summaryLabels = ["Date", "Status", "TENKO Start", "TENKO End", "Attendance Duration", "DTC First", "DTC Last", "DTC Total", "End Gap", ...incentiveTypes.map(({ label }) => label)];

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

export default function DriverCalendar({ monthLabel, days, leadingBlanks, detailsByDate, defaultSelected, todayDate, incentivesByDate, employeeId, monthKey, shiftByDate, onShiftSaved }: {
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
  onShiftSaved: () => void;
}) {
  const [selectedDate, setSelectedDate] = useState(defaultSelected);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const day = days[selectedDate - 1];
  const detail = detailsByDate[selectedDate];
  const totals = { COMPLETE: 0, IN_PROGRESS: 0, NEEDS_REVIEW: 0, ABSENT: 0, FUTURE: 0 };
  for (const date of days) totals[date.status]++;

  return (
    <div className="min-w-0 space-y-3 sm:space-y-4">
      <section aria-labelledby="month-summary">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 id="month-summary" className="text-sm font-semibold text-gray-900">Month summary</h2>
          <div role="group" aria-label="Attendance view" className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
            {views.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={view === id} aria-controls="driver-month-view" onClick={() => setView(id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800 sm:px-3 ${view === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {calendarLegend.map((status) => <SummaryStat key={status} status={status} count={totals[status]} />)}
        </dl>
      </section>

      <div className="grid min-w-0 gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <section id="driver-month-view" aria-labelledby="calendar-title" className="min-w-0 rounded-xl border border-gray-200 bg-white p-2.5 sm:p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:mb-3">
            <h2 id="calendar-title" className="text-base font-semibold text-gray-900 sm:text-lg">{monthLabel}</h2>
            <a href="#driver-timeline" className="rounded-md px-1 py-1.5 text-xs font-semibold text-gray-700 underline underline-offset-2 hover:text-gray-950 lg:hidden">
              View timeline ↓
            </a>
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
                  const description = [
                    title,
                    style.label,
                    checkIn && `TENKO Start ${checkIn}`,
                    checkOut && `TENKO End ${checkOut}`,
                  ].filter(Boolean).join(", ");
                  return (
                    <button
                      key={date.date}
                      type="button"
                      aria-label={description}
                      aria-pressed={selected}
                      aria-current={current ? "date" : undefined}
                      aria-controls="driver-timeline"
                      onClick={() => setSelectedDate(date.date)}
                      className={`flex min-h-11 min-w-0 flex-col rounded-md border p-0.5 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gray-900 sm:min-h-[4.5rem] sm:p-1.5 ${selected ? "border-gray-800 bg-gray-100 ring-1 ring-inset ring-gray-800" : date.status === "FUTURE" ? "border-dashed border-gray-200 text-gray-500 hover:bg-gray-50" : "border-gray-200 text-gray-900 hover:bg-gray-50"}`}
                    >
                      <span className="flex w-full flex-col items-center justify-between gap-0.5 sm:flex-row">
                        <span className={`text-xs leading-4 font-semibold tabular-nums ${current ? "underline underline-offset-2" : ""}`}>{date.date}</span>
                        <span aria-hidden="true" className={`flex size-3.5 shrink-0 items-center justify-center rounded text-[10px] leading-none font-bold sm:size-4 ${style.mark ? style.tone : "invisible"}`}>
                          {style.mark}
                        </span>
                      </span>
                      <span aria-hidden="true" className="mt-1 hidden space-y-0.5 text-[10px] leading-tight whitespace-nowrap text-gray-600 tabular-nums sm:block xl:text-[11px]">
                        {checkIn && <span className="block"><span className="hidden xl:inline">In </span>{checkIn}</span>}
                        {checkOut && <span className="block"><span className="hidden xl:inline">Out </span>{checkOut}</span>}
                      </span>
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
              </div>
            </>
          ) : (
            <div role="region" aria-label="Monthly attendance table" tabIndex={0} className="max-h-[min(32rem,65dvh)] overflow-auto rounded-lg border border-gray-200 focus-visible:outline-2 focus-visible:outline-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-gray-50 text-gray-600">
                  <tr>{summaryLabels.map((label) => (
                    <th key={label} scope="col" className={`px-2.5 py-2 font-medium ${label.startsWith("TENKO") ? "bg-teal-50 text-teal-800" : label.startsWith("DTC") ? "bg-violet-50 text-violet-800" : ""}`}>
                      {label}
                    </th>
                  ))}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {days.filter((date) => date.status !== "FUTURE").map((date) => (
                    <tr key={date.date} className={date.date === selectedDate ? "bg-slate-100" : "hover:bg-gray-50"}>
                      <th scope="row" className="px-2.5 py-2.5 font-medium whitespace-nowrap">
                        <button type="button" aria-pressed={date.date === selectedDate} aria-controls="driver-timeline" onClick={() => setSelectedDate(date.date)} className="rounded underline decoration-slate-400 underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">
                          {detailsByDate[date.date].title}
                        </button>
                      </th>
                      <td className="px-2.5 py-2.5"><DayBadge status={date.status} /></td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.checkIn ? toTimeStr(date.checkIn) : "—"}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.checkOut ? toTimeStr(date.checkOut) : "—"}</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">{formatDuration(date.attendanceMinutes)}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.gpsFirst ? toTimeStr(date.gpsFirst) : "—"}</td>
                      <td className="px-2.5 py-2.5 tabular-nums">{date.gpsLast ? toTimeStr(date.gpsLast) : "—"}</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">{formatDuration(date.dtcTotalMinutes)}</td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">
                        {formatEndGap(date.endGapMinutes)}
                      </td>
                      {incentiveTypes.map(({ key }) => (
                        <td key={key} className="px-2.5 py-2.5 tabular-nums">
                          {formatIncentiveUnits(getIncentiveUnits(incentivesByDate[date.date] ?? null, key))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section id="driver-timeline" aria-labelledby="timeline-title" className="min-w-0 scroll-mt-3 overflow-hidden rounded-xl border border-gray-200 bg-white lg:sticky lg:top-4">
          <div className="border-b border-gray-100 px-3 py-3 sm:px-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="timeline-title" className="text-sm font-semibold text-gray-900">Details for</h2>
              <span className="text-[11px] text-gray-600">Bangkok time</span>
            </div>
            <div aria-live="polite" className="mt-0.5 flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-base leading-tight font-semibold text-gray-900 sm:text-lg">{detail.title}</p>
              <DayBadge status={day.status} />
            </div>
            <dl className="mt-2.5 grid grid-cols-2 gap-y-3 rounded-lg bg-gray-50 py-2.5 sm:grid-cols-3">
              <TimelineTime label="TENKO Start" source="TENKO" value={day.checkIn} />
              <TimelineTime label="TENKO End" source="TENKO" value={day.checkOut} fallback={day.status === "IN_PROGRESS" ? "Pending" : undefined} />
              <TimelineTime label="Attendance Duration" value={null} fallback={formatDuration(day.attendanceMinutes)} />
              <TimelineTime label="DTC First" source="DTC_GPS" value={day.gpsFirst} />
              <TimelineTime label="DTC Last" source="DTC_GPS" value={day.gpsLast} />
              <TimelineTime label="DTC Total" value={null} fallback={formatDuration(day.dtcTotalMinutes)} />
              <TimelineTime label="Last TENKO test" source="TENKO" value={day.lastTenkoAt} />
              <TimelineTime label="End Gap" value={null} fallback={formatEndGap(day.endGapMinutes)} />
            </dl>
            <div className="mt-3">
              <h3 className="text-xs font-semibold text-gray-700">Reported incentive units</h3>
              <dl className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {incentiveTypes.map(({ key, label }) => (
                  <TimelineTime key={key} label={label} value={null}
                    fallback={formatIncentiveUnits(getIncentiveUnits(incentivesByDate[selectedDate] ?? null, key))} />
                ))}
              </dl>
            </div>
          </div>
          {day.status !== "FUTURE" && (
            <div className="px-3 pb-3 sm:px-4">
              <ShiftReview employeeId={employeeId} date={`${monthKey}-${String(selectedDate).padStart(2, "0")}`}
                state={shiftByDate[selectedDate]} onSaved={onShiftSaved} />
            </div>
          )}
          <div key={selectedDate} className="p-3 sm:p-4 lg:max-h-[min(27rem,55dvh)] lg:overflow-y-auto">
            {detail.flag && (
              <p className={`mb-3 rounded-md border px-2.5 py-2 text-xs leading-relaxed ${flagTone[detail.flag.tone]}`}>
                {detail.flag.text}
              </p>
            )}
            <h3 className="mb-2.5 text-sm font-semibold text-gray-900">Evidence timeline</h3>
            {detail.timeline.length > 0 ? (
              <ol aria-label="Daily events" className="ml-1.5 space-y-3.5 border-l border-gray-200">
                {detail.timeline.map((event, i) => (
                  <li key={i} className="relative min-w-0 pl-3.5">
                    <span aria-hidden="true" className={`absolute top-1.5 -left-[4.5px] size-2 rounded-full ring-2 ring-white ${event.source === "TENKO" ? "bg-teal-500" : "bg-indigo-500"}`} />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <EventTime start={event.start} end={event.end} />
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${sourceStyle[event.source]}`}>
                        {event.source === "TENKO" ? "TENKO" : "DTC GPS"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed wrap-anywhere text-gray-700">{event.label}</p>
                  </li>
                ))}
              </ol>
            ) : !detail.flag && (
              <p className="py-2 text-sm text-gray-600">No activity recorded on this day.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function SummaryStat({ status, count }: { status: typeof calendarLegend[number]; count: number }) {
  const { label, tone } = dayStyles[status];
  return (
    <div className="min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2">
      <dt className="text-xs font-medium text-gray-600">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-2 text-lg leading-6 font-semibold text-gray-900 tabular-nums">
        <span aria-hidden="true" className={`inline-flex size-4 items-center justify-center rounded text-xs ${tone}`}>{dayStyles[status].mark}</span>
        {count}
      </dd>
    </div>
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
        <span className="font-normal text-gray-600">{timelineDate.format(start)}</span> {toTimeStr(start)}
      </time>
      {end && (
        <>
          <span>–</span>
          <time dateTime={end.toISOString()} className="whitespace-nowrap">
            {spansMidnight && <><span className="font-normal text-gray-600">{timelineDate.format(end)}</span>{" "}</>}
            {toTimeStr(end)}
          </time>
        </>
      )}
    </span>
  );
}

function TimelineTime({ label, value, source, fallback = "—" }: { label: string; value: Date | null; source?: EventSource; fallback?: string }) {
  const dtColor = source === "TENKO" ? "text-teal-700" : source === "DTC_GPS" ? "text-violet-700" : "text-gray-600";
  return (
    <div className="px-2.5">
      <dt className={`text-[11px] font-medium ${dtColor}`}>{label}</dt>
      <dd className="mt-0.5 text-sm leading-tight font-semibold text-gray-900 tabular-nums">
        {value ? (
          <time dateTime={value.toISOString()} className="flex flex-col gap-0.5">
            <span>{toTimeStr(value)}</span>
            <span className="text-[11px] font-normal text-gray-600">{timelineDate.format(value)}</span>
          </time>
        ) : fallback}
      </dd>
    </div>
  );
}
