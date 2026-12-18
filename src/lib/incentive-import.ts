import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { resolveAttendanceDate, resolveAttendanceMonth } from "@/lib/attendance/month";
import { todayBangkok } from "@/lib/date";
import { incentiveTypes } from "@/lib/incentives";
import { prisma } from "@/lib/prisma";

const register = "INCENTIVE_VARIABLE_PAYMENTS";
const siteRegisterPrefix = `${register}:`;
const workbookRegisterPrefix = `${register}_WORKBOOK:`;
const scopedRegisters = [{ source: { startsWith: siteRegisterPrefix } }, { source: { startsWith: workbookRegisterPrefix } }];
const paymentTypes = new Map(incentiveTypes.map(({ key, label }) => [label.toLowerCase(), key]));

type Issue = { row?: number; entryId?: string; reason: string };
type Entry = Omit<Prisma.IncentiveEntryCreateManyInput, "id" | "importId">;

export class IncentiveImportError extends Error {
  constructor(public status: number, message: string, public issues: Issue[] = []) {
    super(message);
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function hasValue(value: unknown) {
  return value != null && (typeof value !== "string" || value.trim() !== "");
}

function number(value: unknown) {
  if (typeof value === "number") return value;
  const input = text(value);
  return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(input) ? Number(input.replaceAll(",", "")) : NaN;
}

function satang(value: unknown) {
  if (value == null || value === "") return null;
  const amount = number(value) * 100;
  const rounded = Math.round(amount);
  return rounded >= 0 && rounded <= 2_147_483_647 && Math.abs(amount - rounded) < 0.00001 ? rounded : NaN;
}

function workbookDate(value: string) {
  const match = /^(\d{1,2})-([a-z]{3})-(\d{4})$/i.exec(value);
  if (!match) return value;
  const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(match[2].toLowerCase()) + 1;
  return month ? `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}` : value;
}

function identifyWorkbookSite(workbookName: string, sites: string[], employeeSites: (string | null)[]) {
  // Car Carrier's workbook includes CHO in its name, but the site code is CC.
  const siteLabel = workbookName.replace(/(^|[^a-z0-9])CHO[ _-]+CAR[ _-]+CARRIER(?=$|[^a-z0-9])/gi, "$1CC");
  const named = sites.filter((code) => {
    const escaped = code.replace(/[^A-Z0-9]/gi, "\\$&");
    return new RegExp(`(?:^|[^A-Z0-9])${escaped}(?:$|[^A-Z0-9])`, "i").test(siteLabel);
  });
  const matched = new Set(employeeSites.filter((code): code is string => code !== null && sites.includes(code)));
  if (named.length === 1) {
    if (matched.size && !matched.has(named[0])) {
      throw new IncentiveImportError(422, `The workbook name indicates ${named[0]}, but its known drivers belong to ${[...matched].sort().join(", ")}.`);
    }
    return named[0];
  }
  if (named.length === 0 && matched.size === 1) return [...matched][0];
  throw new IncentiveImportError(422, "The workbook Site could not be determined. Use one registered Site code in the workbook name.");
}

function parseImport(body: unknown, today: string) {
  const source = object(body);
  const automatic = source?.format === "excel-vba";
  const workbookName = text(source?.workbookName);
  const siteCode = text(source?.siteCode).toUpperCase();
  const sourceVersion = automatic ? `excel-vba-${randomUUID()}` : text(source?.sourceVersion);
  const sourceModified = automatic ? new Date().toISOString() : text(source?.sourceModifiedAt);
  const sourceModifiedAt = new Date(sourceModified);
  const rows = source?.rows;
  const expectedRowCount = source?.expectedRowCount;
  const coveredMonths = source?.coveredMonths ?? [];
  const preserveCoveredMonths = !automatic && source?.preserveCoveredMonths === true;
  const readOnlySnapshot = automatic || source?.readOnlySnapshot === true;
  if (automatic && (!workbookName || workbookName.length > 260)) {
    throw new IncentiveImportError(400, "Expected the Excel workbook name.");
  }
  if (!sourceVersion || !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(sourceModified) || !Number.isFinite(+sourceModifiedAt) ||
      !Array.isArray(rows) || !Array.isArray(coveredMonths)) {
    throw new IncentiveImportError(400, "Expected sourceVersion, sourceModifiedAt, expectedRowCount and rows.");
  }
  if (!Number.isSafeInteger(expectedRowCount) || expectedRowCount !== rows.length) {
    throw new IncentiveImportError(422, "The received row count does not match the Excel table row count.");
  }
  if (source?.siteCode !== undefined && !/^[A-Z0-9_-]{1,32}$/.test(siteCode)) {
    throw new IncentiveImportError(422, "Provide a valid Site code.");
  }
  if (!coveredMonths.every((month) => typeof month === "string" && resolveAttendanceMonth(month, today).key === month)) {
    throw new IncentiveImportError(422, "coveredMonths must contain valid YYYY-MM periods up to the current month.");
  }

  const issues: Issue[] = [];
  const possibleDuplicateRows: number[] = [];
  const ids = new Set<string>();
  const fingerprints = new Map<string, { entryId: string; confirmed: boolean }>();
  const entries: Entry[] = [];
  let blankRows = 0;
  let noteRows = 0;
  rows.forEach((value, index) => {
    const row = object(value);
    const rowNumber = index + 1;
    if (!row) {
      issues.push({ row: rowNumber, reason: "Expected an Excel row object." });
      return;
    }

    const suppliedId = readOnlySnapshot ? "" : text(row.entryId);
    const employeeId = text(row.flsId).toUpperCase();
    const rawDate = text(row.workDate);
    const rawType = text(row.paymentType);
    const jobReason = text(row.jobReason) || null;
    const voided = row.voided === true;
    const duplicateConfirmed = row.duplicateConfirmed === true;
    const hasPaymentFields = automatic && (
      [row.paymentType, row.qty, row.unitRateThb, row.totalPaymentThb].some(hasValue) ||
      (row.voided !== undefined && row.voided !== false) ||
      (row.duplicateConfirmed !== undefined && row.duplicateConfirmed !== false)
    );
    if (!suppliedId && !employeeId && !rawDate && !rawType && !jobReason && !voided && !hasPaymentFields) {
      blankRows++;
      return;
    }
    if (automatic && !hasPaymentFields) {
      noteRows++;
      return;
    }
    const entryId = readOnlySnapshot ? `row-${rowNumber}` : suppliedId;
    const workDate = resolveAttendanceDate(automatic ? workbookDate(rawDate) : rawDate, today);
    const paymentType = paymentTypes.get(rawType.toLowerCase());
    const qty = number(row.qty);
    const rateSatang = satang(row.unitRateThb);
    const totalSatang = satang(row.totalPaymentThb);
    if (!entryId || !employeeId || !workDate || !paymentType || !Number.isFinite(qty) || qty <= 0) {
      const required = readOnlySnapshot ? "FLS ID" : "a stable Entry ID, FLS ID";
      issues.push({ row: rowNumber, entryId, reason: `Provide ${required}, actual work date, supported payment type and positive Qty.` });
      return;
    }
    if ((row.voided !== undefined && typeof row.voided !== "boolean") ||
        (row.duplicateConfirmed !== undefined && typeof row.duplicateConfirmed !== "boolean")) {
      issues.push({ row: rowNumber, entryId, reason: "voided and duplicateConfirmed must be JSON booleans." });
      return;
    }
    if (ids.has(entryId)) {
      issues.push({ row: rowNumber, entryId, reason: "This Entry ID occurs more than once in the workbook." });
      return;
    }
    ids.add(entryId);
    if (Number.isNaN(rateSatang) || Number.isNaN(totalSatang) ||
        ((rateSatang === null) !== (totalSatang === null)) ||
        (rateSatang !== null && Math.round(qty * rateSatang) !== totalSatang)) {
      issues.push({ row: rowNumber, entryId, reason: "Total Payment must equal Qty × Unit Rate, or both money columns must be empty." });
      return;
    }

    if (!voided) {
      const fingerprint = JSON.stringify([employeeId, workDate, paymentType, qty, jobReason?.toLowerCase(), rateSatang, totalSatang]);
      const match = fingerprints.get(fingerprint);
      if (match && (!match.confirmed || !duplicateConfirmed)) {
        if (readOnlySnapshot) {
          possibleDuplicateRows.push(rowNumber);
        } else {
          issues.push({ row: rowNumber, entryId, reason: `Possible duplicate of ${match.entryId}. Confirm both entries or void the duplicate.` });
        }
      } else if (!match) {
        fingerprints.set(fingerprint, { entryId, confirmed: duplicateConfirmed });
      }
    }
    entries.push({ entryId, employeeId, workDate, paymentType, qty, jobReason, rateSatang, totalSatang, voided, duplicateConfirmed });
  });

  if (issues.length) throw new IncentiveImportError(422, "Excel validation failed.", issues);
  if (automatic && !entries.length) throw new IncentiveImportError(422, "The workbook has no payment rows.");
  const months = [...new Set(automatic ? entries.map((row) => row.workDate.slice(0, 7)) : coveredMonths as string[])].sort();
  const payloadHash = createHash("sha256")
    .update(JSON.stringify([
      sourceModifiedAt.toISOString(), rows.length, months,
      entries.toSorted((a, b) => a.entryId.localeCompare(b.entryId)),
      ...(preserveCoveredMonths ? [true] : []),
      ...(readOnlySnapshot ? ["readOnlySnapshot"] : []),
      ...(siteCode ? [`site:${siteCode}`] : []),
    ]))
    .digest("hex");
  return { sourceVersion, sourceModifiedAt, months, preserveCoveredMonths, readOnlySnapshot, entries, blankRows, noteRows, payloadHash, possibleDuplicateRows, siteCode, automatic, workbookName };
}

export async function importIncentives(body: unknown, db: PrismaClient = prisma) {
  const { sourceVersion, sourceModifiedAt, months, preserveCoveredMonths, readOnlySnapshot, entries, blankRows, noteRows, payloadHash, possibleDuplicateRows, siteCode: providedSite, automatic, workbookName } = parseImport(body, todayBangkok());
  const employeeIds = [...new Set(entries.filter((entry) => !entry.voided).map((entry) => entry.employeeId))];
  const summary = { sourceVersion, rows: entries.length, blankRows, voidedRows: entries.filter((entry) => entry.voided).length, possibleDuplicateRows };
  const workbookSource = automatic ? workbookRegisterPrefix + workbookName.normalize("NFC").toLowerCase() : null;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const existing = await tx.incentiveImport.findUnique({ where: { id: sourceVersion }, select: { payloadHash: true } });
        if (existing) {
          if (existing.payloadHash !== payloadHash) throw new IncentiveImportError(409, "This source version was already saved with different data.");
          return { ...summary, siteCode: providedSite || null, duplicate: true };
        }

        const employees = await tx.employee.findMany({ where: { id: { in: employeeIds } }, select: { id: true, siteCode: true } });
        const workbookPointer = workbookSource ? await tx.syncState.findUnique({ where: { source: workbookSource }, select: { lastCursor: true } }) : null;
        const lastWorkbook = workbookPointer?.lastCursor ? await tx.incentiveImport.findUniqueOrThrow({
          where: { id: workbookPointer.lastCursor }, select: { siteCode: true, sourceModifiedAt: true, coveredMonths: true },
        }) : null;
        let siteCode = lastWorkbook?.siteCode ?? providedSite;
        if (automatic && !lastWorkbook?.siteCode) {
          const sites = await tx.site.findMany({ select: { code: true } });
          siteCode = identifyWorkbookSite(workbookName, sites.map(({ code }) => code), employees.map((row) => row.siteCode));
        }
        const source = workbookSource ?? (siteCode ? siteRegisterPrefix + siteCode : register);
        if (!automatic && siteCode && !await tx.site.findUnique({ where: { code: siteCode }, select: { code: true } })) {
          throw new IncentiveImportError(422, `Site ${siteCode} was not found in the site register.`);
        }
        if (!siteCode && await tx.syncState.findFirst({ where: { OR: scopedRegisters }, select: { source: true } })) {
          throw new IncentiveImportError(422, "Site code is required. Use the site-aware import script.");
        }
        const pointer = automatic ? workbookPointer : await tx.syncState.findUnique({ where: { source }, select: { lastCursor: true } });
        const matched = new Set(employees.map(({ id }) => id));
        const unmatchedFlsIds = employeeIds.filter((id) => !matched.has(id)).sort();
        const unmatchedRows = entries.filter((entry) => !entry.voided && !matched.has(entry.employeeId));
        if (unmatchedRows.length && !readOnlySnapshot) {
          throw new IncentiveImportError(422, "Some FLS IDs do not match the employee register.",
            unmatchedRows.map(({ entryId, employeeId }) => ({ entryId, reason: `Unknown FLS ID ${employeeId}.` })));
        }
        const result = {
          ...summary, siteCode: siteCode || null, ...(automatic ? { workbookName, importedMonths: months, noteRows, replaced: !!workbookPointer?.lastCursor } : {}),
          duplicate: false, unmatchedFlsIds, unmatchedRowCount: unmatchedRows.length,
        };
        let coveredMonths = months;
        if (pointer?.lastCursor) {
          const current = lastWorkbook ?? await tx.incentiveImport.findUniqueOrThrow({
            where: { id: pointer.lastCursor },
            select: { sourceModifiedAt: true, coveredMonths: true },
          });
          if (preserveCoveredMonths) coveredMonths = [...new Set([...current.coveredMonths, ...months])].sort();
          if (sourceModifiedAt <= current.sourceModifiedAt) {
            throw new IncentiveImportError(409, "This workbook version is older than or concurrent with the current publication.");
          }
          if (!readOnlySnapshot) {
            const entryIds = new Set(entries.map((entry) => entry.entryId));
            const previousActive = await tx.incentiveEntry.findMany({
              where: { importId: pointer.lastCursor, voided: false },
              select: { entryId: true },
            });
            const missing = previousActive.filter(({ entryId }) => !entryIds.has(entryId));
            if (missing.length) throw new IncentiveImportError(422, "Previously published entries are missing. Send the full table and mark cancellations as void.", missing.map(({ entryId }) => ({ entryId, reason: "Missing published Entry ID." })));
          }
        }

        await tx.incentiveImport.create({
          data: { id: sourceVersion, sourceModifiedAt, coveredMonths, rowCount: entries.length, payloadHash,
            ...(automatic ? { workbookName, siteCode } : {}) },
        });
        if (entries.length) await tx.incentiveEntry.createMany({ data: entries.map((entry) => ({ ...entry, importId: sourceVersion })) });
        if (pointer) {
          await tx.syncState.update({ where: { source }, data: { lastCursor: sourceVersion, lastSyncedAt: new Date() } });
        } else {
          await tx.syncState.create({ data: { source, lastCursor: sourceVersion, lastSyncedAt: new Date() } });
        }
        if (automatic && pointer?.lastCursor) {
          await tx.incentiveEntry.deleteMany({ where: { importId: pointer.lastCursor } });
          await tx.incentiveImport.delete({ where: { id: pointer.lastCursor } });
        }
        return result;
      }, { timeout: 25_000 });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || !["P2002", "P2034"].includes(error.code)) throw error;
    }
  }
  throw new IncentiveImportError(409, "Another import was published concurrently. Retry using the current workbook version.");
}

export async function readIncentiveMonth(month: string, employeeId?: string, db: PrismaClient = prisma) {
  return db.$transaction(async (tx) => {
    const pointers = await tx.syncState.findMany({
      where: { OR: [{ source: register }, ...scopedRegisters] },
      select: { source: true, lastCursor: true },
    });
    const ids = pointers.flatMap(({ lastCursor }) => lastCursor ? [lastCursor] : []);
    const batches = await tx.incentiveImport.findMany({
      where: { id: { in: ids } }, select: { id: true, siteCode: true, coveredMonths: true, workbookName: true },
    });
    const byId = new Map(batches.map((batch) => [batch.id, batch]));
    const workbooks = pointers.flatMap(({ source, lastCursor }) => {
      const batch = lastCursor ? byId.get(lastCursor) : undefined;
      return source.startsWith(workbookRegisterPrefix) && batch?.siteCode ? [batch] : [];
    });
    const year = month.slice(0, 4);
    const workbookSites = new Set(workbooks.filter(({ coveredMonths }) =>
      coveredMonths.some((period) => period.startsWith(`${year}-`))).map(({ siteCode }) => siteCode));
    const siteImports = pointers.flatMap(({ source, lastCursor }) => {
      const batch = lastCursor ? byId.get(lastCursor) : undefined;
      const siteCode = source.slice(siteRegisterPrefix.length);
      return source.startsWith(siteRegisterPrefix) && batch ? [{ ...batch, siteCode }] : [];
    });
    const scoped = [...workbooks, ...siteImports.filter(({ siteCode }) => !workbookSites.has(siteCode))];
    const legacyId = pointers.find(({ source }) => source === register)?.lastCursor;
    const legacy = !workbooks.length && !siteImports.length && legacyId ? byId.get(legacyId) : undefined;
    const importIds = [...new Set(scoped.map(({ id }) => id).concat(legacy ? [legacy.id] : []))];
    const confirmedSites = new Set(scoped.filter(({ coveredMonths }) => coveredMonths.includes(month)).map(({ siteCode }) => siteCode));
    const rows = await tx.incentiveEntry.findMany({
      where: { importId: { in: importIds }, workDate: { startsWith: `${month}-` }, employeeId, voided: false },
      select: { importId: true, entryId: true, employeeId: true, workDate: true, paymentType: true, qty: true, jobReason: true },
    });
    return {
      coverageForSite: (site: string | null) => legacy?.coveredMonths.includes(month) || confirmedSites.has(site),
      sources: new Map(scoped.concat(legacy ? [legacy] : []).map(({ id, workbookName, siteCode }) => [id, { workbookName, siteCode }])),
      rows,
    };
  }, { timeout: 15_000 });
}
