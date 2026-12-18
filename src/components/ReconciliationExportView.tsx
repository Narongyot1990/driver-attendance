"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageDataQuery } from "@/lib/page-data";
import type { ReconciliationWorkbook } from "@/lib/reconciliation-export";
import PageLoading from "./PageLoading";
import {
  buttonClass, controlClass, labelClass, panelClass, primaryButtonClass,
  tabClass, tableHeadClass, tableHeadingClass, tableHoverClass, toolbarClass,
} from "./ui-styles";

const rowsPerPage = 50;
const columnWidths: Record<string, number> = {
  CPO: 88,
  "FLS ID": 90,
  Driver: 180,
  "Register coverage": 128,
  "Detected shift": 110,
  "Reviewed shift": 110,
  "Date match status": 156,
  "Evidence completeness": 160,
  "Review outcome": 130,
  "Record type": 160,
};
const detailColumns = new Set([
  "Finding", "Source reference", "TENKO references", "DTC references", "Payment references",
  "Original evidence / job reason", "Reason / next action",
]);

function columnWidth(column: string) {
  if (detailColumns.has(column)) return 240;
  if (column.endsWith("(ICT)")) return 164;
  if (column.endsWith(" date")) return 132;
  return columnWidths[column] ?? 112;
}

function SheetPreview({ sheet }: { sheet: ReconciliationWorkbook["sheets"][number] }) {
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<{ column: string; value: string } | null>(null);
  const detailDialog = useRef<HTMLDialogElement>(null);
  const tableFrame = useRef<HTMLDivElement>(null);
  const start = page * rowsPerPage;
  const rows = sheet.rows.slice(start, start + rowsPerPage);
  const widths = sheet.columns.map(columnWidth);

  function changePage(next: number) {
    setPage(next);
    if (tableFrame.current) tableFrame.current.scrollTop = 0;
  }

  return (
    <>
      <div className="flex h-11 min-w-0 items-center justify-between gap-2 border-b border-[#d6e2f0] px-3">
        <h2 className="truncate text-sm font-semibold" title={sheet.name}>{sheet.name}</h2>
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-[#405b78]">
          {sheet.rows.length ? `${start + 1}–${start + rows.length} of ${sheet.rows.length}` : "0 rows"}
          {sheet.rows.length > rowsPerPage && <>
            <button type="button" className={buttonClass} disabled={!page} onClick={() => changePage(page - 1)} aria-label="Previous rows">‹</button>
            <button type="button" className={buttonClass} disabled={start + rowsPerPage >= sheet.rows.length} onClick={() => changePage(page + 1)} aria-label="Next rows">›</button>
          </>}
        </div>
      </div>
      <div ref={tableFrame} className="min-h-0 min-w-0 overflow-auto overscroll-contain" tabIndex={0} role="region" aria-label={`${sheet.name} table`}>
        <table className={`table-fixed border-separate border-spacing-0 text-left text-xs ${sheet.name === "Management Summary" ? "min-w-full" : ""}`}
          style={{ width: widths.reduce((total, width) => total + width, 0) }}>
          <colgroup>{widths.map((width, index) => <col key={sheet.columns[index]} style={{ width }} />)}</colgroup>
          <thead className={`sticky top-0 z-10 ${tableHeadClass}`}>
            <tr>{sheet.columns.map((column) => <th key={column} scope="col" className={`${tableHeadingClass} h-12 py-1`}>{column}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={start + index} className={tableHoverClass}>
                {row.map((cell, index) => {
                  const column = sheet.columns[index];
                  const text = cell === null ? "—" : String(cell);
                  return (
                    <td key={column} className={`h-9 border-b border-[#e0e8f0] px-2.5 tabular-nums ${typeof cell === "number" ? "text-right" : ""}`}>
                      {typeof cell === "string" && detailColumns.has(column)
                        ? <button type="button" className="block w-full truncate text-left text-[#1467b1] hover:underline"
                            title={text} onClick={() => { setDetail({ column, value: text }); detailDialog.current?.showModal(); }}>
                            {text}
                          </button>
                        : <span className="block truncate" title={typeof cell === "string" ? text : undefined}>{text}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!rows.length && (
              <tr><td className="px-3 py-5 text-[#405b78]" colSpan={sheet.columns.length}>
                {sheet.name === "Daily Reconciliation"
                  ? "No Day or Night shifts planned in this scope. See Unmatched Records for source evidence."
                  : "No records in this scope."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <dialog ref={detailDialog} aria-labelledby="reconciliation-cell-title"
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-[#d6e2f0] bg-white p-4 text-slate-900 shadow-lg backdrop:bg-slate-950/30">
        <div className="flex items-center justify-between gap-3">
          <h3 id="reconciliation-cell-title" className="text-sm font-semibold">{detail?.column}</h3>
          <form method="dialog"><button className={buttonClass}>Close</button></form>
        </div>
        <p className="mt-3 max-h-[60dvh] overflow-auto whitespace-pre-wrap break-words text-sm">{detail?.value}</p>
      </dialog>
    </>
  );
}

export default function ReconciliationExportView({ currentMonth }: { currentMonth: string }) {
  const client = useQueryClient();
  const [month, setMonth] = useState(currentMonth);
  const [site, setSite] = useState("");
  const [sheetIndex, setSheetIndex] = useState(2);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const query = useQuery(pageDataQuery<ReconciliationWorkbook>(client, ["reconciliation-export", month], `/api/reconciliation-export?month=${month}`));
  const report = query.data;
  const activeSite = report?.sites.includes(site) ? site : "";
  const sheets = report?.sheets.map((sheet) => activeSite
    ? { ...sheet, rows: sheet.rows.filter(([cpo]) => cpo === activeSite) } : sheet);
  const sheet = sheets?.[sheetIndex];

  async function download() {
    if (!report || !sheets || downloading) return;
    setDownloading(true);
    setDownloadError(false);
    try {
      const { writeReconciliationWorkbook } = await import("@/lib/reconciliation-workbook");
      const buffer = await writeReconciliationWorkbook({ ...report, sheets }, activeSite);
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `reconciliation-${report.period}${activeSite ? `-${activeSite}` : ""}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="grid h-dvh min-w-0 shrink-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-3 overflow-hidden bg-white px-2.5 py-3 sm:px-4">
      <header className="flex min-w-0 flex-col gap-3">
        <h1 className="sr-only">Excel Reconciliation Export</h1>
        <div className={`${toolbarClass} flex flex-wrap items-end gap-2`}>
          <div>
            <label htmlFor="reconciliation-month" className={labelClass}>Report month</label>
            <input id="reconciliation-month" type="month" max={currentMonth} value={month} className={controlClass}
              onChange={(event) => {
                const value = event.target.value;
                if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value) && value <= currentMonth) setMonth(value);
              }} />
          </div>
          <div>
            <label htmlFor="reconciliation-cpo" className={labelClass}>CPO</label>
            <select id="reconciliation-cpo" value={activeSite} onChange={(event) => setSite(event.target.value)} disabled={!report} className={`${controlClass} min-w-28`}>
              <option value="">All CPOs</option>
              {report?.sites.map((code) => <option key={code}>{code}</option>)}
            </select>
          </div>
          <button type="button" className={buttonClass} onClick={() => void query.refetch()} disabled={query.isFetching}>
            {query.isFetching ? "Loading…" : "Refresh"}
          </button>
          <button type="button" className={`${primaryButtonClass} sm:ml-auto`} onClick={() => void download()} disabled={!report || downloading}>
            {downloading ? "Preparing Excel…" : "Download Excel"}
          </button>
        </div>
        {query.isError && <p role="alert" className="text-sm text-rose-800">Could not load the report. Select Refresh to try again.</p>}
        {downloadError && <p role="alert" className="text-sm text-rose-800">Could not create the Excel file. Try downloading again.</p>}
        {report && !report.tenkoAvailable && <p role="alert" className="text-xs text-amber-900">TENKO is unavailable for this period. The workbook marks affected evidence as unavailable.</p>}
      </header>
      {report && sheet && sheets ? (
        <section className={`${panelClass} grid min-h-0 min-w-0 grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden`} aria-label="Workbook preview">
          <div className="flex flex-wrap gap-1 border-b border-[#d6e2f0] bg-[#f4f7fb] p-1.5" role="group" aria-label="Worksheets">
            {sheets.map(({ name }, index) => (
              <button type="button" key={name} aria-pressed={sheetIndex === index}
                className={tabClass(sheetIndex === index)} onClick={() => setSheetIndex(index)}>{name}</button>
            ))}
          </div>
          <SheetPreview key={`${report.period}/${activeSite}/${sheetIndex}/${query.dataUpdatedAt}`} sheet={sheet} />
        </section>
      ) : (
        <div className="min-h-0 overflow-hidden">
          {query.isPending && query.isFetching && <PageLoading label="Loading reconciliation evidence" />}
        </div>
      )}
      <p className="text-xs text-[#405b78]">Payment links are provisional. Unallocated entries are listed with their original register date in Unmatched Records.</p>
    </main>
  );
}
