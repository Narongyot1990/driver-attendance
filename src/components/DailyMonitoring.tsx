"use client";

import { useState } from "react";
import DriverDetailsLink from "./DriverDetailsLink";
import { controlClass, labelClass, panelClass as panel, tableHeadClass, tableHeadingClass, tableHoverClass, toolbarClass } from "./ui-styles";
import { formatDuration, formatEndGap } from "@/lib/attendance/duration";
import type { DailyMonitoringData, MonitoringRow, MonitoringStatus } from "@/lib/attendance/daily-monitoring";

const field = `${controlClass} min-w-0`;

type Cohort = "day" | "night" | "previous";

const statusDetails: Record<MonitoringStatus, { label: string; tone: string }> = {
  recorded: { label: "Recorded", tone: "bg-emerald-50 text-emerald-900" },
  urgent: { label: "Urgent review", tone: "bg-rose-100 text-rose-950" },
  contact: { label: "Contact driver", tone: "bg-amber-100 text-amber-950" },
  verify: { label: "Verify assignment", tone: "bg-amber-100 text-amber-950" },
  complete: { label: "Completed", tone: "bg-emerald-50 text-emerald-900" },
  post: { label: "Verify post-test", tone: "bg-amber-100 text-amber-950" },
  scheduled: { label: "Not due", tone: "bg-slate-100 text-slate-700" },
};

// Mirrors the case descriptions a dispatcher needs before acting — status
// alone ("Contact driver") doesn't say why; this does.
const findingText: Partial<Record<MonitoringStatus, { finding: string; action: string }>> = {
  urgent: { finding: "No recorded pre-shift test before DTC activity.", action: "Verify immediately; follow the approved safety procedure." },
  contact: { finding: "Scheduled driver: no Tenko or DTC record.", action: "Contact the driver and verify working status and source records." },
  verify: { finding: "Tenko recorded; no DTC activity.", action: "Confirm assignment or non-driving duties. Do not assume a missing swipe." },
  post: { finding: "Previous night shift: post-test unconfirmed.", action: "Confirm shift completion and verify the post-shift test." },
};

function StatusPill({ status }: { status: MonitoringStatus }) {
  const { label, tone } = statusDetails[status];
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${tone}`}>{label}</span>;
}

function Cell({ value }: { value: string | null }) {
  return <span className={value ? "" : "text-slate-500"}>{value ?? "No record"}</span>;
}

function MonitoringTable({ rows, workMonth, site, missingOnly, attentionOnly }: {
  rows: MonitoringRow[]; workMonth: string; site: string; missingOnly: boolean; attentionOnly: boolean;
}) {
  const visible = rows.filter((row) => (!site || row.site === site) &&
    (!missingOnly || row.testsCount === 0) &&
    (!attentionOnly || !["recorded", "complete", "scheduled"].includes(row.status)));
  return (
    <div className="max-h-[60dvh] min-h-0 overflow-auto lg:max-h-none">
      <table className="w-full min-w-[56rem] text-left text-xs">
        <thead className={`${tableHeadClass} sticky top-0 z-10`}>
          <tr>{["Driver / ID", "Planned", "Tenko start", "First DTC in", "Latest DTC out", "Tenko end", "Start gap", "End gap", "DTC session total", "Status", ""].map((label) => (
            <th key={label} scope="col" className={tableHeadingClass}>{label}</th>
          ))}</tr>
        </thead>
        <tbody>
          {visible.map((row) => {
            const finding = findingText[row.status];
            return (
              <tr key={row.id} className={tableHoverClass}>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2">
                  <DriverDetailsLink id={row.id} month={workMonth} className="text-left font-semibold text-[#1467b1] hover:underline">{row.name}</DriverDetailsLink>
                  <small className="block font-normal text-slate-600">{row.id} · {row.site ?? "Unassigned"}</small>
                </td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2">{row.planned === "DS" ? "Day shift" : "Night shift"}</td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2"><Cell value={row.pre} /></td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2"><Cell value={row.dtcFirst} /></td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2"><Cell value={row.dtcLast} /></td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2"><Cell value={row.post} /></td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2">{formatEndGap(row.startGapMinutes)}</td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2">{formatEndGap(row.endGapMinutes)}</td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2">{formatDuration(row.dtcTotalMinutes)}</td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2"><StatusPill status={row.status} /></td>
                <td className="border-b border-[#e0e8f0] px-2.5 py-2">
                  {finding && <DriverDetailsLink id={row.id} month={workMonth} className={`${field} inline-flex items-center`} title={finding.finding}>Review case</DriverDetailsLink>}
                </td>
              </tr>
            );
          })}
          {visible.length === 0 && <tr><td colSpan={11} className="p-4 text-slate-600">No matching drivers.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function DailyMonitoring({ data }: { data: DailyMonitoringData }) {
  const [cohort, setCohort] = useState<Cohort>("day");
  const [site, setSite] = useState("");
  const [missingOnly, setMissingOnly] = useState(false);
  const [attentionOnly, setAttentionOnly] = useState(false);

  const workMonth = (cohort === "previous" ? data.previousDate : data.date).slice(0, 7);
  const rows = cohort === "day" ? data.day : cohort === "night" ? data.night : data.previousNight;
  const missingPreTest = data.day.filter((row) => (!site || row.site === site) && row.testsCount === 0).length;

  const cards: { key: Cohort | "missing"; label: string; count: number; detail: string; tone?: string }[] = [
    { key: "day", label: "Day shift", count: data.day.filter((row) => !site || row.site === site).length, detail: "Planned today" },
    { key: "night", label: "Night shift", count: data.night.filter((row) => !site || row.site === site).length, detail: "Planned tonight" },
    { key: "previous", label: "Previous night shift", count: data.previousNight.filter((row) => !site || row.site === site).length, detail: "Completion review" },
    { key: "missing", label: "Day shift · missing pre-test", count: missingPreTest, detail: "Contact / verify evidence", tone: "text-rose-700" },
  ];

  const titles: Record<Cohort, { title: string; desc: string }> = {
    day: { title: "Day shift · planned today", desc: "Standard 07:00–19:00. Missing records are candidates for contact, not confirmed misconduct." },
    night: { title: "Night shift · planned tonight", desc: "Standard 19:00–07:00 next day. Evidence not yet due still shows as Not due, not missing." },
    previous: { title: `Previous night shift · completion review`, desc: `Evidence window ${data.previousDate} 17:00 to ${data.date} 07:00 ICT.` },
  };

  return (
    <>
      {!data.tenkoAvailable && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">Live TENKO data is unavailable. Evidence shown may be stale.</p>}
      <div className={`${toolbarClass} flex shrink-0 flex-wrap items-end gap-2`}>
        <label><span className={labelClass}>CPO</span><select aria-label="CPO" value={site} onChange={(event) => setSite(event.target.value)} className={field}>
          <option value="">All CPOs</option>
          {data.siteCodes.map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <label className="flex h-9 items-center gap-1.5 text-xs"><input type="checkbox" checked={attentionOnly} onChange={(event) => setAttentionOnly(event.target.checked)} /> Requires attention only</label>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {cards.map((card) => (
          <button key={card.key} type="button" aria-pressed={cohort === card.key}
            onClick={() => { if (card.key === "missing") { setCohort("day"); setMissingOnly(true); } else { setCohort(card.key); setMissingOnly(false); } }}
            className={`${panel} px-3 py-2 text-left aria-pressed:border-[#1467b1] aria-pressed:bg-[#eaf3fc]`}>
            <span className="block text-xs font-medium sm:text-sm">{card.label}</span>
            <span className={`text-xl font-bold tabular-nums sm:text-2xl ${card.tone ?? ""}`}>{card.count}</span>
            <span className="block text-xs text-slate-600">{card.detail}</span>
          </button>
        ))}
      </div>
      <div className={`${panel} flex min-h-0 min-w-0 flex-col`}>
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div>
            <h2 className="font-bold text-slate-950">{titles[cohort].title}</h2>
            <p className="text-xs text-slate-600">{titles[cohort].desc}</p>
          </div>
          {missingOnly && <button type="button" onClick={() => setMissingOnly(false)} className={field}>Missing pre-test only ×</button>}
        </div>
        <MonitoringTable rows={rows} workMonth={workMonth} site={site} missingOnly={missingOnly} attentionOnly={attentionOnly} />
      </div>
    </>
  );
}
