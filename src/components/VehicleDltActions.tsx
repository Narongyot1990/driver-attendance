"use client";

import { buttonClass, controlClass, labelClass, primaryButtonClass, toolbarClass } from "./ui-styles";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageDataQuery } from "@/lib/page-data";
import { toDateTimeDMYSec } from "@/lib/date";
import { dltActionStatuses, incidentActions, type DltActionDetail, type DltActionStatus, type DltCase, type VehicleReport } from "@/lib/vehicle-monitoring";

const field = controlClass;
const badge: Record<DltActionStatus, string> = {
  "Needs review": "bg-amber-50 text-amber-900",
  "In progress": "bg-blue-50 text-blue-900",
  Resolved: "bg-emerald-50 text-emerald-900",
};

export function DltStatus({ status }: { status: DltActionStatus }) {
  return <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${badge[status]}`}>{status}</span>;
}

export default function VehicleDltActions({ row, month }: { row: DltCase; month: string }) {
  const client = useQueryClient();
  const key = ["vehicle-dlt-action", row.id];
  const query = useQuery({ ...pageDataQuery<DltActionDetail>(client, key, `/api/vehicle-dlt-actions?id=${row.id}`), refetchOnMount: "always" });
  const [operator, setOperator] = useState("");
  const [action, setAction] = useState("");
  const [requestedStatus, setRequestedStatus] = useState<DltActionStatus>();
  const [notes, setNotes] = useState("");
  const [entryId, setEntryId] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const current = query.data?.status ?? row.status;
  const status = requestedStatus ?? current;

  function syncStatus(detail: DltActionDetail) {
    client.setQueriesData<VehicleReport<DltCase>>({ queryKey: ["vehicle-monitoring", "history"] }, (cached) => cached && ({
      ...cached, rows: cached.rows.map((event) => event.id === row.id ? { ...event, status: detail.status } : event),
    }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !query.data || row.source === "conflict") return;
    setSaving(true);
    setMessage("");
    const submission = entryId ?? crypto.randomUUID();
    setEntryId(submission);
    try {
      const response = await fetch("/api/vehicle-dlt-actions", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, month, entryId: submission, revision: query.data.revision, status, operator, action, notes }) });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        if (response.status === 409) {
          const latest = await query.refetch();
          if (latest.data) syncStatus(latest.data);
        }
        throw new Error(result?.error ?? "Could not save the update.");
      }
      const latest: DltActionDetail = await response.json();
      client.setQueryData(key, latest);
      syncStatus(latest);
      setEntryId(undefined);
      setRequestedStatus(undefined);
      setAction("");
      setNotes("");
      setMessage("Action saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the update.");
    } finally { setSaving(false); }
  }

  return <section className="mt-2 border-t border-slate-200 pt-3" aria-label="DLT follow-up">
    <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Follow-up</h3><DltStatus status={current} /></div>
    {row.source !== "dlt" && <p className="mb-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-900">{row.source === "saved" ? "Showing evidence saved with the original action. This event is absent from the latest DLT report." : "DTC returned conflicting rows for this event. Refresh the report before saving an action."}</p>}
    {query.isError && <button type="button" className={`${buttonClass} mb-2 text-rose-800`} onClick={() => void query.refetch()}>Retry loading follow-up</button>}
    {row.source !== "conflict" && <form onSubmit={save} className="space-y-2 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0"><label htmlFor="dlt-operator" className={labelClass}>Your name</label><input id="dlt-operator" className={`${field} mt-1 w-full`} value={operator} maxLength={100} required disabled={saving} onChange={(e) => { setOperator(e.target.value); setEntryId(undefined); }} /></div>
        <div className="min-w-0"><label htmlFor="dlt-status" className={labelClass}>Status</label><select id="dlt-status" className={`${field} mt-1 w-full`} value={status} disabled={saving} onChange={(e) => { setRequestedStatus(e.target.value as DltActionStatus); setEntryId(undefined); }}>{dltActionStatuses.map((option) => <option key={option}>{option}</option>)}</select></div>
      </div>
      <div><label htmlFor="dlt-action" className={labelClass}>Action</label><select id="dlt-action" className={`${field} mt-1 w-full`} value={action} required disabled={saving} onChange={(e) => { setAction(e.target.value); setEntryId(undefined); }}><option value="">Select action</option>{incidentActions.map((option) => <option key={option}>{option}</option>)}</select></div>
      <div><label htmlFor="dlt-notes" className={labelClass}>{status === "Resolved" ? "Outcome and notes" : "Notes"}</label><textarea id="dlt-notes" rows={2} className={`${field} block h-auto min-h-16 w-full py-2`} value={notes} maxLength={2000} required={status === "Resolved" || action === "Other"} disabled={saving} onChange={(e) => { setNotes(e.target.value); setEntryId(undefined); }} /></div>
      <div className="flex items-center gap-2"><button type="submit" className={primaryButtonClass} disabled={saving || query.isFetching || !query.data}>{saving ? "Saving…" : "Save action"}</button><span role="status" className="text-xs text-slate-600">{message}</span></div>
    </form>}
    <details className={`${toolbarClass} mt-3 text-xs`} open>
      <summary className="cursor-pointer font-medium">Action history ({query.data?.updates.length ?? 0})</summary>
      <ol className="mt-1 max-h-48 space-y-2 overflow-auto">{query.data?.updates.slice().reverse().map((update) => <li key={update.id}>
        <span className="font-medium">{update.status} · {update.action}</span><span className="text-slate-600"> · {update.operator} · {toDateTimeDMYSec(new Date(update.recordedAt))}</span>
        {update.notes && <p className="whitespace-pre-wrap break-words">{update.notes}</p>}
      </li>)}</ol>
    </details>
  </section>;
}
