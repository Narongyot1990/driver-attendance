# Import Variable Payments with Power Automate

The import reads the full table in the `Variable Payments` worksheet. Each row records incentive units for the actual work date, including retrospective entries. Excel remains the source of reported units.

## Workbook setup

Keep one Excel Table on the worksheet and add a plain text `Entry ID` column. The automation fills this column for new entries and preserves existing IDs. Add optional `Void` and `Duplicate Confirmed` columns with Yes/No values. A voided row keeps its original date, FLS ID, type and quantity. To accept two identical active rows, mark both as confirmed.

If the worksheet is protected, the flow's Excel connection must be able to edit the `Entry ID` column. Keep the register rows in this workbook when adding later months.

## Power Automate flow

Before connecting the flow, apply the Prisma schema to the intended database with `npm run db:push` and deploy the app to a URL Power Automate can reach. Set `INCENTIVE_IMPORT_TOKEN` in that app environment. For local development, the app reads it from the Git-ignored `.env` file alongside the other server settings.

1. Start with a manually triggered cloud flow. Turn on trigger concurrency control and set the degree of parallelism to 1. Set the workbook location to SharePoint or OneDrive for Business.
2. Add the Office Script below. Run it with `initializeIds = true` and `runId` set to the flow run name, for example `workflow()?['run']?['name']`.
3. Read the workbook metadata after the ID changes are saved. Capture both the file revision or ETag and the last modified timestamp. Run the script again with `initializeIds = false`, then read the metadata once more. If the revision changed during the read, stop and run again against the saved workbook.
4. POST to `https://driver-attendance-one.vercel.app/api/incentives/import`. Set `Authorization` to `Bearer <INCENTIVE_IMPORT_TOKEN>` and `Content-Type` to `application/json`. Map the snapshot result and metadata to the JSON below. Keep the token in the flow's secure configuration and set the same value in the app environment.
5. Show the published row count or the validation issues in the flow run. HTTP 201 means a new publication, 200 with `duplicate: true` means that revision was already received, 409 means a version conflict, and 422 contains validation issues for the workbook.

Name the read-only Run script step `Read_Variable_Payments` and the final metadata step `Get_source_metadata_after` to use these Body mappings in the HTTP action.

| Body field | Power Automate expression |
| --- | --- |
| `sourceVersion` | `body('Get_source_metadata_after')?['ETag']` |
| `sourceModifiedAt` | `body('Get_source_metadata_after')?['LastModified']` |
| `expectedRowCount` | `body('Read_Variable_Payments')?['result']?['expectedRowCount']` |
| `rows` | `body('Read_Variable_Payments')?['result']?['rows']` |
| `coveredMonths` | `json('[]')` until coverage is confirmed |

`coveredMonths` is optional. Set it only for months whose register coverage is confirmed. Existing entries still show their quantities in a partial month. Unreported entries display a dash for partial months and zero for confirmed months. The endpoint expects the entire register, including blank table rows, because a work-date change can affect two months in one publication.

```json
{
  "sourceVersion": "sharepoint-file-revision-or-etag",
  "sourceModifiedAt": "2026-12-16T08:00:00Z",
  "expectedRowCount": 1,
  "coveredMonths": [],
  "rows": [
    {
      "entryId": "flow-run-id-0001",
      "workDate": "2026-11-24",
      "flsId": "FLS000",
      "paymentType": "Long Haul",
      "qty": "1",
      "jobReason": "Trip reference",
      "unitRateThb": "500.00",
      "totalPaymentThb": "500.00",
      "voided": false,
      "duplicateConfirmed": false
    }
  ]
}
```

## Office Script

The column lookup accepts the English portions of the bilingual headers in the supplied template. Confirm the exact table headers once on the file connected to the flow.

```typescript
interface PaymentRow {
  entryId: string;
  workDate: string;
  flsId: string;
  paymentType: string;
  qty: string;
  jobReason: string;
  unitRateThb: string;
  totalPaymentThb: string;
  voided: boolean;
  duplicateConfirmed: boolean;
}

interface WorkbookSnapshot {
  expectedRowCount: number;
  rows: PaymentRow[];
}

function main(workbook: ExcelScript.Workbook, runId: string, initializeIds: boolean): WorkbookSnapshot {
  const sheet = workbook.getWorksheet("Variable Payments");
  if (!sheet || sheet.getTables().length !== 1) {
    throw new Error("Expected one Excel Table in the Variable Payments worksheet.");
  }

  const table = sheet.getTables()[0];
  const headers = table.getHeaderRowRange().getTexts()[0].map((header) => header.trim().replace(/\s+/g, " ").toLowerCase());
  const col = (name: string, matchesHeader: (header: string) => boolean): number => {
    for (let index = 0; index < headers.length; index++) {
      if (matchesHeader(headers[index])) return index;
    }
    throw new Error("Missing Excel column " + name);
  };
  const id = col("Entry ID", (h) => h === "entry id");
  const date = col("Date", (h) => h === "date" || h.endsWith("/ date"));
  const fls = col("FLS ID", (h) => h.startsWith("fls id"));
  const type = col("Payment Type", (h) => h.includes("payment type"));
  const qty = col("Qty", (h) => h.startsWith("qty"));
  const job = col("Job / Trip / Reason", (h) => h.includes("job") && h.includes("reason"));
  const rate = col("Unit Rate", (h) => h.includes("unit rate"));
  const total = col("Total Payment", (h) => h.includes("total payment"));
  const voided = headers.indexOf("void");
  const confirmed = headers.indexOf("duplicate confirmed");
  const expectedRowCount = table.getRowCount();
  if (!expectedRowCount) return { expectedRowCount, rows: [] };

  const range = table.getRangeBetweenHeaderAndTotal();
  const values = range.getValues();
  const rows: PaymentRow[] = [];
  let addedIds = false;
  for (let i = 0; i < values.length; i++) {
    const cells = values[i];
    const value = (index: number) => index < 0 ? "" : String(cells[index]).trim();
    let entryId = value(id);
    if (!entryId && (value(date) || value(fls) || value(type) || value(job))) {
      if (!initializeIds || !runId) throw new Error("Missing Entry ID on Excel table row " + (i + 1));
      entryId = runId + "-" + (i + 1);
      cells[id] = entryId;
      addedIds = true;
    }
    rows.push({
      entryId,
      workDate: excelWorkDate(cells[date]),
      flsId: value(fls),
      paymentType: value(type),
      qty: value(qty),
      jobReason: value(job),
      unitRateThb: value(rate),
      totalPaymentThb: value(total),
      voided: isChecked(value(voided)),
      duplicateConfirmed: isChecked(value(confirmed)),
    });
  }
  if (addedIds) table.getColumns()[id].getRangeBetweenHeaderAndTotal().setValues(values.map((row) => [row[id]]));
  return { expectedRowCount, rows };
}

function isChecked(value: string): boolean {
  return ["yes", "true", "1"].includes(value.toLowerCase());
}

function excelWorkDate(value: string | number | boolean): string {
  if (typeof value === "number") return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  const text = String(value).trim();
  if (!text || /^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = /^(\d{1,2})-([a-z]{3})-(\d{4})$/i.exec(text);
  if (!match) return text;
  const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(match[2].toLowerCase()) + 1;
  return month ? match[3] + "-" + String(month).padStart(2, "0") + "-" + match[1].padStart(2, "0") : text;
}
```
