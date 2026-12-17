import { resolveAttendanceMonth } from "@/lib/attendance/month";
import { prisma } from "@/lib/prisma";
import { displaySavedAction, readTenkoActionRows } from "@/lib/operational-actions-data";
import { closedActionStatuses } from "@/lib/operational-actions";
import { listSites } from "@/app/sites/actions";

export const maxDuration = 60;

async function loadActions(month: ReturnType<typeof resolveAttendanceMonth>, pull: boolean) {
  const range = { gte: month.startDate, lte: month.endDate };
  const [live, saved, sites] = await Promise.all([
    readTenkoActionRows(month.startDate, month.endDate, undefined, pull).catch(() => null),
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
  return { rows: [...rows.values()], siteCodes: sites.map(({ code }) => code), tenkoUnavailable: !live };
}

export type OperationalActionsData = Awaited<ReturnType<typeof loadActions>>;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const value = params.get("month");
  const month = resolveAttendanceMonth(value);
  if (value !== month.key) return Response.json({ error: "Invalid attendance month." }, { status: 400 });
  return Response.json(await loadActions(month, params.get("pull") === "1"), { headers: { "Cache-Control": "no-store" } });
}
