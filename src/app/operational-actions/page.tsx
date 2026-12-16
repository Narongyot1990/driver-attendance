import AttendanceNavigation from "@/components/AttendanceNavigation";
import OperationalActionCentre from "@/components/OperationalActionCentre";
import OperationalActionAccess from "@/components/OperationalActionAccess";
import { resolveAttendanceMonth, type AttendanceMonth } from "@/lib/attendance/month";
import { prisma } from "@/lib/prisma";
import { displaySavedAction, readTenkoActionRows, validActionDate } from "@/lib/operational-actions-data";
import { closedActionStatuses } from "@/lib/operational-actions";
import { listSites } from "@/app/sites/actions";
import { Suspense } from "react";
import { getOperationalActionAccess } from "@/lib/operational-action-access";
import { lockOperationalActions } from "./actions";

export const metadata = { title: "Operational Action Centre" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function OperationalActionsPage({ searchParams }: PageProps<"/operational-actions">) {
  const { month: requestedMonth, date } = await searchParams;
  const legacyMonth = typeof date === "string" && validActionDate(date) ? date.slice(0, 7) : undefined;
  const month = resolveAttendanceMonth(requestedMonth ?? legacyMonth);
  const access = await getOperationalActionAccess();
  return (
    <main className="mx-auto flex h-dvh min-h-0 w-full max-w-[104rem] flex-col gap-4 overflow-hidden px-4 py-5 sm:px-6 xl:px-10">
      <AttendanceNavigation active="/operational-actions" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-slate-950">Operational Action Centre</h1>
        {access === "signed-in" && (
          <form action={lockOperationalActions}>
            <button type="submit" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold">Sign out of OAC</button>
          </form>
        )}
      </div>
      {access === "local" || access === "signed-in" ? (
        <Suspense key={month.key} fallback={<p role="status" className="rounded-xl border border-slate-200 bg-white p-4">Loading TENKO records…</p>}>
          <ActionResults month={month} />
        </Suspense>
      ) : access === "locked" ? <OperationalActionAccess month={month.key} /> : (
        <p role="alert" className="rounded-xl border border-slate-200 bg-white p-4">The Action Centre access password has not been configured for this environment.</p>
      )}
    </main>
  );
}

async function ActionResults({ month }: { month: AttendanceMonth }) {
  const range = { gte: month.startDate, lte: month.endDate };
  const [live, saved, sites] = await Promise.all([
    readTenkoActionRows(month.startDate, month.endDate).catch(() => null),
    prisma.operationalAction.findMany({
      where: {
        OR: [
          { reportDate: range },
          { resolvedOn: range },
          { reportDate: { lt: month.startDate }, status: { notIn: closedActionStatuses } },
        ],
      },
    }),
    listSites(),
  ]);
  const rows = new Map((live ?? []).map((record) => [record.id, record]));
  for (const action of saved) rows.set(action.id, displaySavedAction(action));
  return <OperationalActionCentre month={month.key} currentMonth={month.currentMonth} siteCodes={sites.map(({ code }) => code)} initialRows={[...rows.values()]} tenkoUnavailable={!live} />;
}
