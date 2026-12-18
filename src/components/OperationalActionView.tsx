"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import OperationalActionCentre from "./OperationalActionCentre";
import DailyMonitoring from "./DailyMonitoring";
import PullDataControl from "./PullDataControl";
import PageLoading from "./PageLoading";
import type { OperationalActionsData } from "@/app/api/operational-actions/route";
import type { DailyMonitoringData } from "@/lib/attendance/daily-monitoring";
import { closedActionStatuses, type OperationalActionRow } from "@/lib/operational-actions";
import { pageDataQuery, usePageData } from "@/lib/page-data";
import { shiftAttendanceMonth } from "@/lib/attendance/month";

type Tab = "monitor" | "action";

export default function OperationalActionView({ month, currentMonth }: { month: string; currentMonth: string }) {
  const [tab, setTab] = useState<Tab>("monitor");
  const queryKey = ["operational-actions", month];
  const query = usePageData<OperationalActionsData>(queryKey, `/api/operational-actions?month=${month}`, (data) => !data.tenkoUnavailable);
  const monitoringQuery = usePageData<DailyMonitoringData>(["daily-monitoring"], "/api/daily-monitoring", (data) => data.tenkoAvailable);
  const client = useQueryClient();
  const data = query.data;
  const monitoringData = monitoringQuery.data;

  // Once the current month is showing, quietly warm the previous and
  // next month too — switching months then reads from cache instead of
  // starting a cold fetch.
  useEffect(() => {
    if (!data) return;
    for (const target of [shiftAttendanceMonth(month, -1), shiftAttendanceMonth(month, 1)]) {
      if (target > currentMonth || target === month) continue;
      void client.prefetchQuery(pageDataQuery<OperationalActionsData>(client, ["operational-actions", target], `/api/operational-actions?month=${target}`));
    }
  }, [client, data, month, currentMonth]);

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
      <div role="tablist" aria-label="Operational view" className="flex w-fit gap-1 rounded-lg border border-[#d6e2f0] bg-[#f4f7fb] p-1">
        {([["monitor", "Daily Monitoring"], ["action", "Action Queue"]] as const).map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#1467b1] ${tab === id ? "bg-[#1467b1] text-white" : "text-[#405b78] hover:bg-[#eaf3fc]"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "monitor" ? (
        <>
          <PullDataControl query={monitoringQuery} />
          {monitoringData ? <DailyMonitoring data={monitoringData} /> :
            monitoringQuery.isFetching ? <PageLoading label="Loading daily monitoring" /> :
              <p role="alert" className="text-sm text-slate-700">Daily monitoring is unavailable. Try Pull data again.</p>}
        </>
      ) : (
        <>
          <PullDataControl query={query} />
          {data ? <OperationalActionCentre key={month} month={month} currentMonth={currentMonth}
            siteCodes={data.siteCodes} rows={data.rows} tenkoUnavailable={data.tenkoUnavailable} onSaved={onSaved} /> :
            query.isFetching ? <PageLoading label="Loading action queue" /> :
              <p role="alert" className="text-sm text-slate-700">Action queue is unavailable. Try Pull data again.</p>}
        </>
      )}
    </>
  );
}
