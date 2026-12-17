"use client";

import { useQueryClient } from "@tanstack/react-query";
import OperationalActionCentre from "./OperationalActionCentre";
import PullDataControl from "./PullDataControl";
import PageLoading from "./PageLoading";
import type { OperationalActionsData } from "@/app/api/operational-actions/route";
import { closedActionStatuses, type OperationalActionRow } from "@/lib/operational-actions";
import { usePageData } from "@/lib/page-data";

export default function OperationalActionView({ month, currentMonth }: { month: string; currentMonth: string }) {
  const queryKey = ["operational-actions", month];
  const query = usePageData<OperationalActionsData>(queryKey, `/api/operational-actions?month=${month}`, (data) => !data.tenkoUnavailable);
  const client = useQueryClient();
  const data = query.data;

  async function onSaved(action: OperationalActionRow) {
    await client.cancelQueries({ queryKey: ["operational-actions"] });
    for (const [key, cached] of client.getQueriesData<OperationalActionsData>({ queryKey: ["operational-actions"] })) {
      if (!cached) continue;
      const period = String(key[1]);
      const included = action.reportDate.startsWith(period) || action.resolvedOn?.startsWith(period) ||
        (action.reportDate < period && !closedActionStatuses.some((status) => status === action.status));
      const rows = cached.rows.filter(({ id }) => id !== action.id);
      client.setQueryData(key, { ...cached, rows: included ? [...rows, action] : rows }, {
        updatedAt: client.getQueryState(key)?.dataUpdatedAt,
      });
    }
  }

  return (
    <>
      <PullDataControl query={query} />
      {data ? <OperationalActionCentre key={month} month={month} currentMonth={currentMonth}
        siteCodes={data.siteCodes} rows={data.rows} tenkoUnavailable={data.tenkoUnavailable} onSaved={onSaved} /> :
        query.isFetching ? <PageLoading label="Loading action queue" /> :
          <p role="alert" className="text-sm text-slate-700">Action queue is unavailable. Try Pull data again.</p>}
    </>
  );
}
