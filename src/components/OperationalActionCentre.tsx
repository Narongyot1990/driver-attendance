"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import AttendanceMonthPicker from "./AttendanceMonthPicker";
import { controlClass, labelClass } from "./DriverOverviewTable";
import { saveOperationalAction } from "@/app/operational-actions/actions";
import { toDateTimeDMY } from "@/lib/date";
import {
  actionOutcomes, actionOwners, actionStatuses, actionStatusDetails, closedActionStatuses,
  initialActionStatus, reviewActionStatus, type OperationalActionRow,
} from "@/lib/operational-actions";

const panel = "rounded-xl border border-slate-200 bg-white shadow-sm";
const field = `${controlClass} min-w-0`;

function offsetMonth(month: string, offset: number) {
  const day = new Date(month + "-01T00:00:00Z");
  day.setUTCMonth(day.getUTCMonth() + offset);
  return day.toISOString().slice(0, 7);
}

function statusLabel(row: OperationalActionRow) {
  return actionStatusDetails(row.status)?.label ?? row.status ?? (needsReview(row) ? "Needs review" : "Recorded");
}

function needsReview(row: OperationalActionRow) {
  return row.alcoholValue > 0 || row.alcoholState !== 0;
}

function inReviewQueue(row: OperationalActionRow) {
  return row.status === reviewActionStatus.id || (!row.status && needsReview(row));
}

function AlcoholResult({ row }: { row: OperationalActionRow }) {
  const amount = `${row.alcoholValue > 0 && row.alcoholValue < 0.001 ? "<0.001" : row.alcoholValue.toFixed(3)} mg%`;
  return row.alcoholValue > 0
    ? <span className="inline-flex rounded-md bg-rose-100 px-2 py-0.5 font-semibold whitespace-nowrap text-rose-900" title={`TENKO reported ${row.alcoholValue} mg%`}>Alcohol &gt; 0 · {amount}</span>
    : <span>{row.alcoholState === 0 ? "Recorded" : "Flagged"} · {amount}</span>;
}

export default function OperationalActionCentre({ month, currentMonth, siteCodes, rows, tenkoUnavailable, onSaved }: {
  month: string;
  currentMonth: string;
  siteCodes: string[];
  rows: OperationalActionRow[];
  tenkoUnavailable: boolean;
  onSaved: (action: OperationalActionRow) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [site, setSite] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [carryOver, setCarryOver] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; text: string }>();
  const [pending, startTransition] = useTransition();

  const matches = rows.filter((row) => {
    const inScope = row.reportDate.startsWith(month) || row.resolvedOn?.startsWith(month) || carryOver;
    const query = search.trim().toLowerCase();
    return inScope && (showAll || row.status || needsReview(row)) &&
      (!site || row.siteCode === site) &&
      [row.employeeCode, row.employeeName, row.id].some((value) => value.toLowerCase().includes(query));
  });
  const visible = matches.filter((row) => {
    if (status === "alcohol") return row.alcoholValue > 0;
    if (status === reviewActionStatus.id) return inReviewQueue(row);
    if (closedActionStatuses.some((id) => id === status)) return row.status === status && row.resolvedOn?.startsWith(month);
    return !status || row.status === status;
  }).sort((a, b) => Number(b.alcoholValue > 0) - Number(a.alcoholValue > 0) || b.testAt.localeCompare(a.testAt));
  const selected = visible.find((row) => row.id === selectedId) ?? visible[0];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setFeedback(undefined);
    startTransition(async () => {
      try {
        const result = await saveOperationalAction(data);
        if (result.action) {
          const saved = result.action;
          await onSaved(saved);
          setSelectedId(saved.id);
          setFeedback({ text: `Action saved for TENKO record ${saved.id}.` });
        } else {
          setFeedback({ error: result.error, text: result.error });
        }
      } catch {
        setFeedback({ error: "Request failed", text: "Unable to submit. Your form values are still available." });
      }
    });
  }

  const counts = [
    { ...reviewActionStatus, count: matches.filter(inReviewQueue).length },
    { id: "alcohol", label: "Alcohol > 0", tone: "border-rose-200 bg-rose-100 text-rose-950", count: matches.filter((row) => row.alcoholValue > 0).length },
    ...actionStatuses.filter((value) => value.id !== reviewActionStatus.id).map((value) => ({
      ...value, label: value.closesCase ? `${value.label} in month` : value.label,
      count: matches.filter((row) => row.status === value.id && (!value.closesCase || row.resolvedOn?.startsWith(month))).length,
    })),
  ];

  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <span className={labelClass}>Month</span>
          <div className="flex items-center gap-1">
            <Link href={`?month=${offsetMonth(month, -1)}`} prefetch={false} aria-label="Previous month" className={`${field} inline-flex items-center`}>←</Link>
            <AttendanceMonthPicker path="/operational-actions" month={month} currentMonth={currentMonth} compact />
            {month < currentMonth && <Link href={`?month=${offsetMonth(month, 1)}`} prefetch={false} aria-label="Next month" className={`${field} inline-flex items-center`}>→</Link>}
          </div>
        </div>
        <div>
          <label htmlFor="oac-cpo" className={labelClass}>CPO</label>
          <select id="oac-cpo" value={site} onChange={(event) => setSite(event.target.value)} className={field}>
            <option value="">All CPOs</option>
            {siteCodes.map((value) => <option key={value}>{value}</option>)}
            {!siteCodes.includes("Unassigned") && rows.some((row) => row.siteCode === "Unassigned") && <option>Unassigned</option>}
          </select>
        </div>
        <div className="min-w-48 grow">
          <label htmlFor="oac-search" className={labelClass}>Search</label>
          <input id="oac-search" type="search" placeholder="Driver, FLS ID or record ID" value={search} onChange={(event) => setSearch(event.target.value)} className={`${field} w-full`} />
        </div>
        <label className="flex h-9 items-center gap-1.5 text-xs text-slate-700"><input type="checkbox" checked={carryOver} onChange={(event) => setCarryOver(event.target.checked)} /> Include unresolved earlier months</label>
        <label className="flex h-9 items-center gap-1.5 text-xs text-slate-700"><input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} /> Include regular TENKO tests</label>
      </div>
      {tenkoUnavailable && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">Live TENKO data is unavailable. Saved cases are shown.</p>}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 lg:gap-4">
        {counts.map((item) => (
          <button key={item.id} type="button" aria-pressed={status === item.id} onClick={() => setStatus(status === item.id ? "" : item.id)}
            className={`rounded-xl border px-3 py-2.5 text-left shadow-sm aria-pressed:ring-2 aria-pressed:ring-[#1467b1] ${item.tone}`}>
            <span className="block text-xs font-medium sm:text-sm">{item.label}</span>
            <span className="text-xl font-bold tabular-nums sm:text-2xl">{item.count}</span>
          </button>
        ))}
      </div>
      <p role={feedback?.error ? "alert" : "status"} className={feedback ? "rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800" : "sr-only"}>{feedback?.text}</p>
      <div className="grid min-h-0 min-w-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <section aria-labelledby="action-queue" className={`${panel} flex min-h-0 min-w-0 flex-col`}>
          <h2 id="action-queue" className="p-3 font-bold text-slate-950">Action Queue <span className="text-xs font-medium text-slate-600">({visible.length})</span></h2>
          <div role="region" aria-label="Scrollable action queue" tabIndex={0} className="max-h-[54dvh] min-h-0 overflow-auto overscroll-contain rounded-b-xl lg:max-h-none lg:flex-1">
            <table className="w-full min-w-[32rem] text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600"><tr>{["Driver", "CPO", "TENKO result", "Event time", "Owner", "Status"].map((label) => <th key={label} scope="col" className="px-2.5 py-2.5">{label}</th>)}</tr></thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id} className={row.id === selected?.id ? "bg-[#eaf3fc]" : "hover:bg-slate-50"}>
                    <td className="border-t border-slate-100 p-2.5"><button type="button" aria-pressed={row.id === selected?.id} onClick={() => { setSelectedId(row.id); setFeedback(undefined); }} className="text-left font-semibold hover:underline">{row.employeeName}<span className="block font-normal text-slate-600">{row.employeeCode}</span></button></td>
                    <td className="border-t border-slate-100 p-2.5">{row.siteCode}</td>
                    <td className="border-t border-slate-100 p-2.5"><AlcoholResult row={row} /></td>
                    <td className="border-t border-slate-100 p-2.5">{toDateTimeDMY(new Date(row.testAt))}</td>
                    <td className="border-t border-slate-100 p-2.5">{row.owner}</td>
                    <td className="border-t border-slate-100 p-2.5"><CaseStatus row={row} /></td>
                  </tr>
                ))}
                {visible.length === 0 && <tr><td colSpan={6} className="p-4 text-slate-600">No records match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        {selected && (
          <section aria-labelledby="action-detail" className={`${panel} min-h-0 min-w-0 space-y-3 p-3 sm:p-4 lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-gutter:stable]`}>
            <div className="flex flex-wrap items-center gap-2"><h2 id="action-detail" className="text-lg font-bold">{selected.employeeName}</h2><CaseStatus row={selected} /></div>
            <p className="text-xs text-slate-600">{selected.employeeCode} · {selected.siteCode} · TENKO #{selected.id}</p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <h3 className="font-semibold">TENKO evidence</h3>
              <time dateTime={selected.testAt}>{toDateTimeDMY(new Date(selected.testAt))}</time>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <AlcoholResult row={selected} />
                <span className="text-xs text-slate-600">Source state {selected.alcoholState}</span>
              </div>
            </div>
            <form key={selected.id + ":" + selected.revision} onSubmit={submit} className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3">
              <input type="hidden" name="id" value={selected.id} />
              <input type="hidden" name="date" value={selected.reportDate} />
              <input type="hidden" name="revision" value={selected.revision} />
              <label className="col-span-2 grid gap-1 text-xs">Recorded by<input name="operator" maxLength={100} required defaultValue={selected.history.at(-1)?.operator} className={field} /></label>
              <label className="grid min-w-0 gap-1 text-xs">Assigned to<select name="owner" defaultValue={selected.owner} className={field}>{actionOwners.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label className="grid min-w-0 gap-1 text-xs">Update status<select name="status" defaultValue={actionStatusDetails(selected.status)?.id ?? initialActionStatus} className={field}>
                {actionStatuses.filter((value) => selected.status || value.id !== reviewActionStatus.id).map((value) => (
                  <option key={value.id} value={value.id}>{value.id === reviewActionStatus.id ? "Return to Needs review" : value.label}</option>
                ))}
              </select></label>
              <label className="col-span-2 grid gap-1 text-xs">Investigation result<select name="outcome" defaultValue={selected.history.at(-1)?.outcome ?? ""} className={field}><option value="">Select result</option>{actionOutcomes.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label className="col-span-2 grid gap-1 text-xs">Action taken / notes<textarea name="notes" rows={3} maxLength={2000} className="rounded-lg border border-slate-200 p-2 text-sm" /></label>
              <button type="submit" disabled={pending} className="col-span-2 justify-self-end rounded-lg bg-[#1467b1] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : selected.status ? "Save update" : "Save first action"}</button>
            </form>
            <details className="rounded-lg bg-slate-50 p-2.5 text-xs">
              <summary className="cursor-pointer font-semibold">Action history ({selected.history.length})</summary>
              {selected.history.length > 0 ? (
                <div role="region" aria-label="Action history entries" tabIndex={0}
                  className="mt-2 max-h-[min(14rem,35dvh)] overflow-y-auto overscroll-contain rounded-md pr-2 [scrollbar-gutter:stable]">
                  <ol className="space-y-2">{selected.history.map((entry, index) => <li key={index}>
                    <p className="font-semibold">{actionStatusDetails(entry.status)?.label ?? entry.status} · {entry.owner}</p>
                    <p className="text-slate-600">{entry.operator} · {toDateTimeDMY(new Date(entry.recordedAt))}</p>
                    {entry.outcome && <p>{entry.outcome}</p>}
                    {entry.notes && <p className="whitespace-pre-wrap break-words">{entry.notes}</p>}
                  </li>)}</ol>
                </div>
              ) : <p className="mt-2 text-slate-600">No updates yet.</p>}
            </details>
          </section>
        )}
      </div>
    </>
  );
}

function CaseStatus({ row }: { row: OperationalActionRow }) {
  const tone = actionStatusDetails(row.status)?.tone ?? (needsReview(row) ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-slate-700");
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${tone}`}>{statusLabel(row)}</span>;
}
