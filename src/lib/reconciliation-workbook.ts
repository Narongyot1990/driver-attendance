import type { ReconciliationWorkbook } from "./reconciliation-export";

function excelDate(value: string | number | null, format: string | undefined) {
  if (typeof value !== "string" || !format) return value;
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (date) return new Date(Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3])));
  const timestamp = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!timestamp) return value;
  const [, day, month, year, hour, minute, second] = timestamp.map(Number);
  // Excel has no time zone. Store the Bangkok clock value shown in the preview.
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second));
}

export async function writeReconciliationWorkbook(report: ReconciliationWorkbook, site: string) {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  workbook.title = "Driver Attendance Reconciliation";
  const notes = [
    `Report period ${report.period} · ${site || "All CPOs"} · Asia/Bangkok (ICT) · ${report.tenkoAvailable ? "TENKO source loaded" : "TENKO source unavailable"}`,
    "Planned-shift candidates only. Blank fields are unavailable. DTC running time and month-end continuation are currently unavailable.",
    "Same-date day-shift payment links are provisional. Overnight payments need date confirmation. For operational review only.",
  ];
  const headerRow = notes.length + 1;
  for (const { name, columns, rows } of report.sheets) {
    const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: headerRow }] });
    const formats = columns.map((column) => column.endsWith("(ICT)") ? "dd/mm/yyyy hh:mm:ss"
      : column.toLowerCase().endsWith(" date") ? "dd/mm/yyyy" : undefined);
    sheet.columns = columns.map((column, index) => ({
      width: Math.max(formats[index] ? 22 : 14, Math.min(36, column.length + 4)),
      style: formats[index] ? { numFmt: formats[index] } : {},
    }));
    for (const note of notes) {
      const row = sheet.addRow([note]);
      sheet.mergeCells(row.number, 1, row.number, columns.length);
      row.font = { color: { argb: "FF405B78" }, size: 10 };
    }
    const header = sheet.addRow(columns);
    header.height = 29;
    header.eachCell((cell) => {
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1467B1" } };
    });
    sheet.addRows(rows.map((row) => row.map((value, index) => excelDate(value, formats[index]))));
    sheet.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow + rows.length, column: columns.length } };
  }
  return workbook.xlsx.writeBuffer();
}
