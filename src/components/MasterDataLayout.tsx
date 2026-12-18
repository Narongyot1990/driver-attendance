import type { ReactNode } from "react";
import { panelClass, titleClass } from "./ui-styles";

export const masterDataCellClass = "h-11 border-b border-[#e0e8f0] px-3 align-middle";
export const masterDataTableClass = "w-full table-fixed border-separate border-spacing-0 text-left text-xs";
export const masterDataBadgeClass = "inline-flex rounded px-2 py-0.5 text-[11px] font-semibold";

export function MasterDataLayout({ title, actions, children }: { title: string; actions: ReactNode; children: ReactNode }) {
  return (
    <main className="flex h-dvh min-w-0 shrink-0 flex-col gap-3 overflow-hidden bg-white px-2.5 py-3 sm:px-4">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <h1 className={titleClass}>{title}</h1>
        {actions}
      </header>
      {children}
    </main>
  );
}

export function MasterDataTable({ label, visible, total, children }: {
  label: string; visible: number; total: number; children: ReactNode;
}) {
  return (
    <section aria-label={label} className={`${panelClass} flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden`}>
      <p role="status" className="shrink-0 border-b border-[#dce6f1] px-3 py-2 text-xs font-medium text-[#405b78]">
        {visible === total ? visible : `${visible} of ${total}`} {label.toLowerCase()}
      </p>
      <div role="region" aria-label={`${label} table`} tabIndex={0} className="min-h-0 flex-1 overflow-auto overscroll-contain">
        {children}
      </div>
    </section>
  );
}
