import { getOverviewSources } from "@/lib/attendance/queries";
import { isValidDtcSession, summarizeDtcSessions } from "@/lib/attendance/compute";
import { matchPlannedShifts, type PlannedShiftMatch } from "@/lib/attendance/plan-shift";
import { readShiftConfirmationsForMonth } from "@/lib/attendance/shift-confirmations";
import { inferShiftType } from "@/lib/attendance/shift";
import { shiftAttendanceDate, type AttendanceMonth } from "@/lib/attendance/month";
import { toDateStr, toDateTimeDMYSec } from "@/lib/date";
import { readIncentiveMonth } from "@/lib/incentive-import";
import { incentiveTypes, type IncentiveType } from "@/lib/incentives";
import { readShiftPlanForDates } from "@/lib/shift-planner-data";
import { prisma } from "@/lib/prisma";

type Cell = string | number | null;
type Sheet = { name: string; columns: string[]; rows: Cell[][] };
export type ReconciliationWorkbook = {
  period: string;
  sites: string[];
  tenkoAvailable: boolean;
  sheets: Sheet[];
};

type Sources = Awaited<ReturnType<typeof getOverviewSources>>;
type Scan = NonNullable<Sources[1]>[number];
type Session = Sources[2][number];
type Payment = Awaited<ReturnType<typeof readIncentiveMonth>>["rows"][number];
type Candidate = {
  match: PlannedShiftMatch;
  scans: Scan[];
  sessions: Session[];
  payments: Payment[];
};
type Scope = { site: string; id: string; name: string | null };
type Daily = Scope & {
  cells: Cell[];
  paired: boolean;
  missingPre: boolean;
  missingPost: boolean;
  missingDtc: boolean;
  startGap: number | null;
  endGap: number | null;
  combinedGap: number | null;
  otAtOrBelowThreshold: number;
  review: boolean;
  payments: Payment[];
};
type Unmatched = Scope & { cells: Cell[]; payment?: Payment };

const unassigned = "Unassigned";
const minutesBetween = (end: Date, start: Date) => (+end - +start) / 60_000;
const stamp = (date: Date | null) => date ? toDateTimeDMYSec(date) : null;
const round = (minutes: number) => Math.round(minutes * 100) / 100;
const paymentLabel = (key: IncentiveType) => incentiveTypes.find(({ key: type }) => type === key)?.label ?? key;

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

function paymentUnits(rows: Payment[], type: IncentiveType, coverage: boolean) {
  const matching = rows.filter(({ paymentType }) => paymentType === type);
  return matching.length || coverage ? round(matching.reduce((sum, row) => sum + row.qty, 0)) : null;
}

function inWindow(candidate: Candidate, at: Date) {
  const { windowStart, windowEnd } = candidate.match;
  return windowStart && windowEnd && at >= windowStart && at <= windowEnd;
}

function pairedAttendance({ preTestAt: pre, postTestAt: post }: PlannedShiftMatch) {
  if (!pre || !post) return null;
  const minutes = minutesBetween(post, pre);
  return minutes > 0 && minutes <= 960 ? minutes : null;
}

function dailyRow(scope: Scope, candidate: Candidate, reviewedShift: string | null, tenkoAvailable: boolean, paymentCoverage: boolean, paymentReference: (row: Payment) => string): Daily {
  const { match, scans, sessions, payments } = candidate;
  const { date, code, preTestAt: pre, postTestAt: post } = match;
  const attendance = pairedAttendance(match);
  const dtc = summarizeDtcSessions(sessions);
  const firstDtc = dtc.gpsFirstStart;
  const lastDtc = sessions.reduce<Date | null>((last, { endTime }) => !last || endTime > last ? endTime : last, null);
  const startGap = pre && firstDtc ? round(minutesBetween(firstDtc, pre)) : null;
  const endGap = attendance !== null && post && lastDtc ? round(minutesBetween(post, lastDtc)) : null;
  const combinedGap = startGap !== null && endGap !== null ? round(startGap + endGap) : null;
  const betweenSwipes = attendance !== null && firstDtc && lastDtc && dtc.dtcTotalMinutes !== null
    ? round(Math.max(0, minutesBetween(lastDtc, firstDtc) - dtc.dtcTotalMinutes)) : null;
  const ot = paymentUnits(payments, "OT_OVER_12H", false);
  const otAtOrBelowThreshold = attendance !== null && attendance <= 720 && ot ? 1 : 0;
  const findings = [
    !tenkoAvailable ? "TENKO unavailable" : null,
    tenkoAvailable && !pre ? "Missing pre-test candidate" : null,
    tenkoAvailable && !post ? "Missing post-test candidate" : null,
    pre && post && attendance === null ? "Implausible boundary interval" : null,
    scans.some((scan) => scan.alcState !== 0 || scan.alcoholValue > 0) ? "Flagged TENKO reading" : null,
    !firstDtc ? "No attributable DTC session" : null,
    (startGap !== null && startGap < 0) || (endGap !== null && endGap < 0) ? "Boundary ordering discrepancy" : null,
    endGap !== null && endGap > 120 ? "End gap >2h" : null,
    otAtOrBelowThreshold ? "Reported OT with candidate window ≤12h" : null,
  ].filter(Boolean);
  return {
    ...scope,
    cells: [
      scope.site, scope.id, scope.name, date, code, inferShiftType(pre), reviewedShift,
      stamp(pre), stamp(post), stamp(firstDtc), stamp(lastDtc), sessions.length || null,
      dtc.dtcTotalMinutes === null ? null : round(dtc.dtcTotalMinutes), null,
      attendance === null ? null : round(attendance), startGap, endGap, betweenSwipes, combinedGap,
      ...incentiveTypes.map(({ key }) => paymentUnits(payments, key, paymentCoverage && code === "DS" && attendance !== null)),
      payments.length ? date : null, payments.length ? "Same-date candidate" : null,
      !tenkoAvailable ? "TENKO unavailable" : attendance === null ? "Incomplete candidate" : "Paired candidate",
      findings.join("; ") || null, findings.length ? "Pending review" : "Candidate",
      scans.map(({ sourceId }) => sourceId).join(", ") || null,
      sessions.map(({ id }) => id).join(", ") || null,
      payments.map(paymentReference).join(", ") || null,
    ],
    paired: attendance !== null, missingPre: tenkoAvailable && !pre, missingPost: tenkoAvailable && !post,
    missingDtc: !firstDtc, startGap, endGap, combinedGap, otAtOrBelowThreshold, review: findings.length > 0, payments,
  };
}

function metric(rows: Daily[], key: "startGap" | "endGap" | "combinedGap") {
  const values = rows.flatMap((row) => row[key] === null ? [] : [row[key]]);
  const total = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  return [values.length, total === null ? null : round(total / values.length), total === null ? null : round(total)];
}

function gapBand(rows: Daily[], threshold: number) {
  return rows.some(({ endGap }) => endGap !== null)
    ? rows.filter(({ endGap }) => endGap !== null && endGap > threshold).length : null;
}

export async function readReconciliationWorkbook(month: AttendanceMonth): Promise<ReconciliationWorkbook> {
  const dates = Array.from({ length: Number(month.endDate.slice(-2)) }, (_, index) => shiftAttendanceDate(month.startDate, index));
  const [[employees, scans, sessions], plan, confirmations, register, sites, vehicleSites] = await Promise.all([
    getOverviewSources(month),
    readShiftPlanForDates(dates),
    readShiftConfirmationsForMonth(month.key),
    readIncentiveMonth(month.key),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { code: true } }),
    prisma.vehicleSite.findMany({ select: { gpsId: true, siteCode: true } }),
  ]);
  const scopes = new Map(employees.map((employee) => [employee.id, {
    id: employee.id, name: `${employee.firstName} ${employee.lastName}`.trim(), site: employee.siteCode ?? unassigned,
  }]));
  const driverByCard = new Map(employees.flatMap(({ id, nationalId }) => nationalId ? [[nationalId, id] as const] : []));
  const siteByVehicle = new Map(vehicleSites.map(({ gpsId, siteCode }) => [gpsId, siteCode]));
  const scansByDriver = groupBy(scans ?? [], ({ employeeCode }) => employeeCode);
  const sessionsByDriver = groupBy(sessions, ({ driverPersonalCard }) => driverByCard.get(driverPersonalCard) ?? "");
  const paymentsByDriver = groupBy(register.rows, ({ employeeId }) => employeeId);
  const daily: Daily[] = [];
  const unmatched: Unmatched[] = [];
  const paymentReference = ({ importId, entryId }: Payment) => `${register.sources.get(importId)?.workbookName ?? importId} / ${entryId}`;

  function addUnmatched(scope: Scope, reference: string, sourceDate: string, type: string, reason: string, evidence: string | null, payment?: Payment) {
    unmatched.push({ ...scope, payment, cells: [scope.site, reference, scope.id || null, scope.name, sourceDate, type, payment?.qty ?? null, evidence, reason] });
  }

  for (const [id, driverScans] of scansByDriver) {
    if (scopes.has(id)) continue;
    for (const scan of driverScans) {
      addUnmatched({ site: unassigned, id, name: null }, scan.sourceId, toDateStr(scan.checkinAt), "TENKO", "FLS ID outside the report roster", stamp(scan.checkinAt));
    }
  }
  for (const session of sessionsByDriver.get("") ?? []) {
    if (session.startTime < month.start) continue;
    addUnmatched({ site: siteByVehicle.get(session.gpsId) ?? unassigned, id: "", name: null }, session.id, toDateStr(session.startTime),
      "DTC", "No driver match in the report roster", `${stamp(session.startTime)} → ${stamp(session.endTime)}`);
  }

  for (const scope of scopes.values()) {
    const tests = scansByDriver.get(scope.id) ?? [];
    const driving = sessionsByDriver.get(scope.id) ?? [];
    const candidates = Array.from(matchPlannedShifts(plan[scope.id] ?? {}, tests, []).values(), (match): Candidate => ({
      match, scans: [], sessions: [], payments: [],
    }));
    const byDate = new Map(candidates.map((candidate) => [candidate.match.date, candidate]));
    for (const scan of tests) {
      // Exact boundary ownership takes precedence over overlap in fallback windows.
      const boundary = candidates.find(({ match }) => +scan.checkinAt === +(match.preTestAt ?? 0) || +scan.checkinAt === +(match.postTestAt ?? 0));
      const matches = boundary ? [boundary] : candidates.filter((candidate) => inWindow(candidate, scan.checkinAt));
      if (matches.length === 1) matches[0].scans.push(scan);
      else addUnmatched(scope, scan.sourceId, toDateStr(scan.checkinAt), "TENKO",
        matches.length ? "Overlapping planned windows" : "No attributable planned shift", stamp(scan.checkinAt));
    }
    for (const session of driving) {
      const valid = isValidDtcSession(session);
      const matches = valid ? candidates.filter((candidate) => {
        const { windowStart } = candidate.match;
        return inWindow(candidate, session.startTime)
          || (!!windowStart && session.startTime < windowStart && inWindow(candidate, session.endTime));
      }) : [];
      if (matches.length === 1) {
        matches[0].sessions.push(session);
      } else if (session.startTime >= month.start) {
        addUnmatched(scope, session.id, toDateStr(session.startTime), "DTC", !valid ? "Invalid swipe interval"
          : matches.length ? "Overlapping planned windows" : "No attributable planned shift",
        `${stamp(session.startTime)} → ${stamp(session.endTime)}`);
      }
    }
    for (const row of paymentsByDriver.get(scope.id) ?? []) {
      const workbookSite = register.sources.get(row.importId)?.siteCode;
      const candidate = byDate.get(row.workDate);
      const siteMismatch = workbookSite && workbookSite !== scope.site;
      if (!siteMismatch && candidate?.match.code === "DS" && pairedAttendance(candidate.match) !== null) {
        candidate.payments.push(row);
      } else {
        const reason = siteMismatch ? "Workbook CPO differs from driver CPO"
          : candidate?.match.code === "NS" ? "Confirm overnight payroll date allocation"
          : "No paired day shift on the original register date";
        addUnmatched({ ...scope, site: workbookSite ?? scope.site }, paymentReference(row), row.workDate, paymentLabel(row.paymentType), reason, row.jobReason, row);
      }
    }
    for (const candidate of candidates) {
      const reviewed = confirmations.get(scope.id)?.find(({ date }) => date === candidate.match.date)?.effectiveShift ?? null;
      daily.push(dailyRow(scope, candidate, reviewed, scans !== null, register.coverageForSite(scope.site === unassigned ? null : scope.site), paymentReference));
    }
  }
  for (const row of register.rows) {
    if (scopes.has(row.employeeId)) continue;
    const site = register.sources.get(row.importId)?.siteCode ?? unassigned;
    addUnmatched({ site, id: row.employeeId, name: null }, paymentReference(row), row.workDate,
      paymentLabel(row.paymentType), "FLS ID outside the report roster", row.jobReason, row);
  }

  const dailyBySite = groupBy(daily, ({ site }) => site);
  const unmatchedBySite = groupBy(unmatched, ({ site }) => site);
  const includedSites = [...new Set([...sites.map(({ code }) => code), ...dailyBySite.keys(), ...unmatchedBySite.keys()])].sort();
  const management = includedSites.map((site) => {
    const rows = dailyBySite.get(site) ?? [];
    const unresolved = unmatchedBySite.get(site) ?? [];
    const matchedPayments = rows.flatMap(({ payments }) => payments);
    const unallocatedPayments = unresolved.flatMap(({ payment }) => payment ? [payment] : []);
    const paired = rows.filter((row) => row.paired).length;
    const coverage = register.coverageForSite(site === unassigned ? null : site);
    return [site, rows.length, scans === null ? null : paired, scans === null ? null : rows.length - paired, coverage ? "Reported" : "Unconfirmed",
      paymentUnits([...matchedPayments, ...unallocatedPayments], "OT_OVER_12H", coverage),
      paymentUnits(matchedPayments, "OT_OVER_12H", false), paymentUnits(unallocatedPayments, "OT_OVER_12H", false),
      rows.reduce((sum, row) => sum + row.otAtOrBelowThreshold, 0), gapBand(rows, 120), rows.filter((row) => row.review).length, unresolved.length];
  });
  const driverKey = ({ site, id }: Scope) => `${site}\0${id}`;
  const dailyByDriver = groupBy(daily, driverKey);
  const unmatchedPaymentsByDriver = groupBy(unmatched.filter(({ payment }) => payment), driverKey);
  const driverSummary = [...new Set([...dailyByDriver.keys(), ...unmatchedPaymentsByDriver.keys()])].sort().map((key) => {
    const rows = dailyByDriver.get(key) ?? [];
    const unresolved = unmatchedPaymentsByDriver.get(key) ?? [];
    const { site, id, name } = rows[0] ?? unresolved[0];
    const paired = rows.filter((row) => row.paired).length;
    const payments = [...rows.flatMap((row) => row.payments), ...unresolved.flatMap(({ payment }) => payment ? [payment] : [])];
    return [site, id, name, rows.length, scans === null ? null : paired, scans === null ? null : rows.length - paired,
      scans === null ? null : rows.filter((row) => row.missingPre).length, scans === null ? null : rows.filter((row) => row.missingPost).length,
      rows.filter((row) => row.missingDtc).length, ...metric(rows, "startGap"), ...metric(rows, "endGap"), metric(rows, "combinedGap")[2],
      ...[60, 120, 180].map((threshold) => gapBand(rows, threshold)),
      ...incentiveTypes.map(({ key }) => paymentUnits(payments, key, register.coverageForSite(site === unassigned ? null : site))),
      unresolved.length, rows.filter((row) => row.review).length];
  });

  return {
    period: month.key, sites: includedSites, tenkoAvailable: scans !== null,
    sheets: [
      { name: "Management Summary", columns: ["CPO", "Planned sessions", "Paired candidates", "Incomplete candidates", "Register coverage", "Reported OT units", "Same-date candidate OT units", "Unallocated OT units", "OT candidate windows ≤12h", "End gap >2h", "Pending review", "Unmatched records"], rows: management },
      { name: "Driver Summary", columns: ["CPO", "FLS ID", "Driver", "Planned sessions", "Paired candidates", "Incomplete candidates", "Missing pre-test", "Missing post-test", "No associated DTC", "Start gap observations", "Avg start gap (min)", "Start gap sum (min)", "End gap observations", "Avg end gap (min)", "End gap sum (min)", "Combined gap sum (min)", "End gap >1h", "End gap >2h", "End gap >3h", ...incentiveTypes.map(({ label }) => `${label} units`), "Unallocated payments", "Pending review"], rows: driverSummary },
      { name: "Daily Reconciliation", columns: ["CPO", "FLS ID", "Driver", "Operational work date", "Planned shift", "Detected shift", "Reviewed shift", "TENKO start (ICT)", "TENKO end (ICT)", "First DTC in (ICT)", "Last DTC out (ICT)", "DTC blocks", "DTC session total (min)", "DTC running reported (min)", "Attendance window (min)", "Start gap (min)", "End gap (min)", "Between-swipes gap (min)", "Combined boundary gaps (min)", ...incentiveTypes.map(({ label }) => `${label} units`), "Original register date", "Date match status", "Evidence completeness", "Finding", "Review outcome", "TENKO references", "DTC references", "Payment references"], rows: daily.map(({ cells }) => cells) },
      { name: "Unmatched Records", columns: ["CPO", "Source reference", "FLS ID", "Driver", "Original source date", "Record type", "Units", "Original evidence / job reason", "Reason / next action"], rows: unmatched.map(({ cells }) => cells) },
    ],
  };
}
