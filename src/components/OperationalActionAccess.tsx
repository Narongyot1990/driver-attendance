"use client";

import { useActionState } from "react";
import { unlockOperationalActions } from "@/app/operational-actions/actions";

export default function OperationalActionAccess({ month }: { month: string }) {
  const [error, submit, pending] = useActionState(unlockOperationalActions, "");
  return (
    <form action={submit} className="grid max-w-md gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="month" value={month} />
      <label className="grid gap-1.5 text-sm font-semibold text-slate-900">
        OAC access password
        <input name="password" type="password" autoComplete="current-password" maxLength={256} required
          className="rounded-lg border border-slate-300 px-3 py-2 font-normal" />
      </label>
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      <button type="submit" disabled={pending} className="justify-self-start rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? "Checking…" : "Open Action Centre"}
      </button>
    </form>
  );
}
