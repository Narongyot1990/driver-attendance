"use client";

import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { buttonClass, panelClass, primaryButtonClass } from "./ui-styles";

export default function MasterDataDialog({ title, children, saving, error, onClose, onSubmit }: {
  title: string; children: ReactNode; saving: boolean; error: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} aria-label={title} onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}
      className={`${panelClass} m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md p-0 text-slate-950 shadow-xl backdrop:bg-slate-950/35`}>
      <form onSubmit={onSubmit} className="flex flex-col">
        <h2 className="border-b border-[#dce6f1] px-4 py-3 text-base font-semibold">{title}</h2>
        <div className="grid gap-3 p-4">
          {children}
          {error && <p role="alert" className="text-xs text-rose-800">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-[#dce6f1] bg-[#f4f7fb] px-4 py-3">
          <button type="button" onClick={onClose} disabled={saving} className={buttonClass}>Cancel</button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </dialog>
  );
}
