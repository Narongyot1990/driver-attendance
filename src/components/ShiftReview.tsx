"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveShiftConfirmation, type SavedShiftConfirmation } from "@/app/drivers/[id]/shift-actions";
import { shiftLabels, shiftTypes } from "@/lib/attendance/shift";

export type ShiftReviewState = {
  inferred: "DAY" | "NIGHT" | "UNKNOWN";
  effective: "DAY" | "NIGHT" | "UNKNOWN";
  manual: boolean;
  revision: number;
  history: { shift: "DAY" | "NIGHT" | "UNKNOWN"; reason: string; operator: string; recordedAt: string }[];
};

const historyDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const field = "h-9 w-full rounded-md border border-gray-300 bg-white px-2.5 text-xs text-slate-900";

// Collapsed by default per the Driver Details spec ("Place shift
// confirmation/correction in a collapsed disclosure"). Saving never moves
// timestamps or recomputes attendance — it only changes which Day/Night/
// Unknown label is "effective", with the system's own inference and every
// past correction kept visible underneath.
export default function ShiftReview({ employeeId, date, state, onSaved }: {
  employeeId: string;
  date: string; // "YYYY-MM-DD" work date
  state: ShiftReviewState;
  onSaved: () => void;
}) {
  const [shift, setShift] = useState(state.effective);
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ error?: string; text: string } | undefined>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setFeedback(undefined);
    startTransition(async () => {
      try {
        const result = await saveShiftConfirmation(form);
        if ("action" in result) {
          const saved: SavedShiftConfirmation = result.action;
          setFeedback({ text: `Saved — effective shift is now ${shiftLabels[saved.effectiveShift]}.` });
          onSaved();
        } else {
          setFeedback({ error: result.error, text: result.error });
        }
      } catch {
        setFeedback({ error: "Request failed", text: "Unable to save. Your form values are still available." });
      }
    });
  }

  return (
    <details className="rounded-lg border border-gray-200 bg-white">
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-xs font-semibold text-gray-900">
        <span>Shift review</span>
        <span className="font-normal text-gray-600">
          {shiftLabels[state.effective]}{state.manual && " (manual)"} · inferred {shiftLabels[state.inferred]}
        </span>
      </summary>
      <div className="border-t border-gray-100 p-2.5">
        <form onSubmit={submit} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input type="hidden" name="employeeId" value={employeeId} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="inferredShift" value={state.inferred} />
          <input type="hidden" name="revision" value={state.revision} />
          <label className="col-span-2 sm:col-span-1">
            <span className="mb-1 block text-[11px] text-gray-600">Shift</span>
            <select name="shift" value={shift} onChange={(event) => setShift(event.target.value as typeof shift)} className={field}>
              {shiftTypes.map((value) => <option key={value} value={value}>{shiftLabels[value]}</option>)}
            </select>
          </label>
          <label className="col-span-2">
            <span className="mb-1 block text-[11px] text-gray-600">Reason (required)</span>
            <input name="reason" required maxLength={500} className={field} placeholder="Why is this correction needed?" />
          </label>
          <label className="col-span-2 sm:col-span-1">
            <span className="mb-1 block text-[11px] text-gray-600">Your name</span>
            <input name="operator" required maxLength={100} className={field} placeholder="Reviewer name" />
          </label>
          <div className="col-span-2 flex items-end gap-2 sm:col-span-4">
            <button type="submit" disabled={pending} className="h-9 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-50">
              {pending ? "Saving…" : "Save confirmation"}
            </button>
            {feedback && <p role={feedback.error ? "alert" : "status"} className={`text-xs ${feedback.error ? "text-rose-700" : "text-emerald-700"}`}>{feedback.text}</p>}
          </div>
        </form>
        {state.history.length > 0 && (
          <div className="mt-3 border-t border-gray-100 pt-2.5">
            <h4 className="mb-1.5 text-[11px] font-semibold text-gray-700">History</h4>
            <ol className="space-y-1.5">
              {state.history.toReversed().map((entry, i) => (
                <li key={i} className="text-xs text-gray-700">
                  <span className="font-semibold text-gray-900">{shiftLabels[entry.shift]}</span> — {entry.reason}
                  <span className="text-gray-500"> · {entry.operator}, {historyDate.format(new Date(entry.recordedAt))}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </details>
  );
}
