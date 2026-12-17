import type { QueryClient } from "@tanstack/react-query";
import type { DriverAttendanceData } from "./attendance/driver-view-data";
import { pageDataQuery } from "./page-data";

function overviewDriver(client: QueryClient, id: string, month: string) {
  const overview = client.getQueryState<{ driverDetails?: Record<string, DriverAttendanceData> }>(["attendance", month]);
  return { data: overview?.data?.driverDetails?.[id], updatedAt: overview?.dataUpdatedAt };
}

export function driverAttendanceQuery(client: QueryClient, id: string, month: string) {
  const cached = overviewDriver(client, id, month);
  const query = pageDataQuery<DriverAttendanceData>(client, ["driver-attendance", id, month],
    `/api/driver-attendance?${new URLSearchParams({ id, month })}`, (data) => data.tenkoAvailable);
  return { ...query, initialData: cached.data, initialDataUpdatedAt: cached.updatedAt };
}

export function seedDriverAttendanceFromOverview(client: QueryClient, id: string, month: string) {
  const key = ["driver-attendance", id, month];
  const current = client.getQueryState<DriverAttendanceData>(key);
  const overview = overviewDriver(client, id, month);
  if (!overview.data || !overview.updatedAt) return;
  if (current?.data && (current.dataUpdatedAt >= overview.updatedAt ||
      current.data.tenkoAvailable && !overview.data.tenkoAvailable)) return;
  client.setQueryData(key, overview.data, { updatedAt: overview.updatedAt });
}
