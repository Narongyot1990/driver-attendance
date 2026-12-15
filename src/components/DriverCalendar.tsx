"use client";

import { useMemo, useState } from "react";
import type { CalendarDay, DayDetail, DayStatus } from "@/lib/attendance/view-model";

const dayPalette: Record<
  DayStatus,
  { bg: string; border: string; dateColor: string; fg: string; markBg: string; markFg: string; mark: string }
> = {
  COMPLETE: { bg: "bg-white", border: "border border-gray-200", dateColor: "text-gray-900", fg: "text-gray-500", markBg: "bg-emerald-100", markFg: "text-emerald-700", mark: "✓" },
  IN_PROGRESS: { bg: "bg-blue-50", border: "border-[1.5px] border-blue-300", dateColor: "text-blue-700", fg: "text-blue-800", markBg: "bg-blue-200", markFg: "text-blue-700", mark: "●" },
  NEEDS_REVIEW: { bg: "bg-amber-50", border: "border border-amber-300", dateColor: "text-amber-800", fg: "text-amber-800", markBg: "bg-amber-200", markFg: "text-amber-800", mark: "!" },
  ABSENT: { bg: "bg-red-50", border: "border border-red-200", dateColor: "text-red-800", fg: "text-red-800", markBg: "bg-red-200", markFg: "text-red-800", mark: "✕" },
  DAY_OFF: { bg: "bg-gray-50", border: "border border-gray-100", dateColor: "text-gray-400", fg: "text-gray-400", markBg: "bg-gray-200", markFg: "text-gray-400", mark: "-" },
  FUTURE: { bg: "bg-white", border: "border border-dashed border-gray-200", dateColor: "text-gray-300", fg: "text-gray-300", markBg: "bg-gray-100", markFg: "text-gray-300", mark: "·" },
};

const flagTone = {
  info: "border-blue-200 bg-blue-50 text-blue-700",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  error: "border-red-200 bg-red-50 text-red-800",
  neutral: "border-gray-100 bg-gray-50 text-gray-400",
} as const;

const sourceStyle = {
  TENKO: "bg-teal-100 text-teal-800",
  DTC_GPS: "bg-indigo-100 text-indigo-700",
} as const;

const sourceDot = {
  TENKO: "bg-emerald-500",
  DTC_GPS: "bg-blue-500",
} as const;

export default function DriverCalendar({
  days,
  leadingBlanks,
  detailsByDate,
  defaultSelected,
}: {
  days: CalendarDay[];
  leadingBlanks: number;
  detailsByDate: Record<number, DayDetail>;
  defaultSelected: number;
}) {
  const [selectedDate, setSelectedDate] = useState(defaultSelected);
  const detail = detailsByDate[selectedDate];

  const kpis = useMemo(() => {
    const acc = { workdays: 0, complete: 0, review: 0, absent: 0, off: 0 };
    for (const d of days) {
      if (d.status === "DAY_OFF") acc.off++;
      else if (d.status === "FUTURE") continue;
      else {
        acc.workdays++;
        if (d.status === "COMPLETE" || d.status === "IN_PROGRESS") acc.complete++;
        else if (d.status === "NEEDS_REVIEW") acc.review++;
        else if (d.status === "ABSENT") acc.absent++;
      }
    }
    return acc;
  }, [days]);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatCard label="Workdays this month" value={kpis.workdays} />
        <StatCard label="Complete" value={kpis.complete} tone="emerald" />
        <StatCard label="Needs review" value={kpis.review} tone="amber" />
        <StatCard label="No data / Absent" value={kpis.absent} tone="red" />
        <StatCard label="Day off" value={kpis.off} />
      </div>

      <div className="flex flex-wrap items-center gap-3.5 text-xs text-gray-600">
        <Legend mark="✓" bg="bg-emerald-100" fg="text-emerald-700" label="Complete" />
        <Legend mark="●" bg="bg-blue-100" fg="text-blue-700" label="On shift" />
        <Legend mark="!" bg="bg-amber-100" fg="text-amber-800" label="Needs review" />
        <Legend mark="✕" bg="bg-red-100" fg="text-red-800" label="No data / Absent" />
        <Legend mark="-" bg="bg-gray-200" fg="text-gray-400" label="Day off" />
      </div>

      <div className="flex flex-wrap items-start gap-5">
        {/* Calendar */}
        <div className="min-w-0 flex-[999_1_640px] rounded-2xl border border-gray-200 bg-white p-4">
          <div className="mb-2 grid grid-cols-7 gap-1.5">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
              <div key={w} className="py-1 text-center text-xs font-semibold text-gray-400">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: leadingBlanks }).map((_, i) => (
              <div key={`b${i}`} />
            ))}
            {days.map((day) => {
              const p = dayPalette[day.status];
              const isSelected = day.date === selectedDate;
              return (
                <button
                  key={day.date}
                  onClick={() => setSelectedDate(day.date)}
                  className={`flex min-h-[86px] flex-col gap-1 rounded-xl p-2 text-left ${p.bg} ${p.border} ${
                    isSelected ? "ring-2 ring-offset-1 ring-gray-900" : ""
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-bold ${p.dateColor}`}>{day.date}</span>
                    <span className={`flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold ${p.markBg} ${p.markFg}`}>
                      {p.mark}
                    </span>
                  </div>
                  <div className={`text-[10.5px] leading-snug ${p.fg}`}>{day.checkInLabel}</div>
                  <div className={`text-[10.5px] leading-snug ${p.fg}`}>{day.checkOutLabel}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Detail panel */}
        <div className="w-full min-w-[300px] flex-[1_1_320px] rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-xs text-gray-500">Details for</div>
          <div className="mb-3 text-lg font-bold text-gray-900">{detail?.title}</div>

          <div className="mb-3 flex flex-wrap items-center gap-2 text-[10.5px] text-gray-500">
            <span className="rounded bg-teal-100 px-1.5 py-0.5 font-bold text-teal-800">TENKO</span>
            <span>alcohol check-in/out</span>
            <span>&middot;</span>
            <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-bold text-indigo-700">DTC GPS</span>
            <span>vehicle driving session</span>
          </div>

          {detail?.flag && (
            <div className={`mb-3 rounded-lg border px-3 py-2.5 text-[12.5px] leading-relaxed ${flagTone[detail.flag.tone]}`}>
              {detail.flag.text}
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            {detail?.timeline.map((ev, i) => (
              <div key={i} className="flex gap-2.5">
                <div className="relative ml-[5px] w-0.5 flex-none self-stretch rounded bg-gray-200">
                  <span className={`absolute -left-1 top-0.5 h-2.5 w-2.5 rounded-full ${sourceDot[ev.source]}`} />
                </div>
                <div className="flex-1 pb-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-900">{ev.time}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${sourceStyle[ev.source]}`}>
                      {ev.source === "TENKO" ? "TENKO" : "DTC GPS"}
                    </span>
                  </div>
                  <div className="text-[12.5px] leading-snug text-gray-700">{ev.label}</div>
                </div>
              </div>
            ))}
          </div>

          {detail?.timeline.length === 0 && (
            <div className="py-5 text-center text-[12.5px] text-gray-400">No activity recorded on this day</div>
          )}
        </div>
      </div>
    </div>
  );
}

const statTones = {
  default: "border-gray-200 bg-white text-gray-900 [&_.s-label]:text-gray-500",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700 [&_.s-label]:text-emerald-700",
  amber: "border-amber-200 bg-amber-50 text-amber-800 [&_.s-label]:text-amber-700",
  red: "border-red-200 bg-red-50 text-red-800 [&_.s-label]:text-red-700",
} as const;

function StatCard({ label, value, tone = "default" }: { label: string; value: number; tone?: keyof typeof statTones }) {
  return (
    <div className={`rounded-2xl border px-4 py-4 ${statTones[tone]}`}>
      <div className="s-label text-xs">{label}</div>
      <div className="text-2xl font-bold">{value}</div>
    </div>
  );
}

function Legend({ mark, bg, fg, label }: { mark: string; bg: string; fg: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`flex h-3 w-3 items-center justify-center rounded text-[9px] font-bold ${bg} ${fg}`}>{mark}</span>
      <span>{label}</span>
    </div>
  );
}
