"use client";

import { queryOptions, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import type { DltCase, Vehicle, VehicleReport } from "./vehicle-monitoring";

const pullInterval = 15 * 60_000;

class PageDataError extends Error {
  constructor(public status: number) {
    super("Could not load data.");
  }
}

export function pageDataQuery<T>(client: QueryClient, key: QueryKey, source: string | (() => Promise<T>), sourceAvailable?: (data: T) => boolean) {
  return queryOptions<T>({
    queryKey: key,
    queryFn: async () => {
      if (typeof source === "function") return source();
      const previous = client.getQueryData<T>(key);
      const url = new URL(source, window.location.origin);
      if (previous || client.getQueryState(key)?.error) url.searchParams.set("pull", "1");
      const response = await fetch(url, { signal: AbortSignal.timeout(65_000), cache: "no-store" });
      if (!response.ok) throw new PageDataError(response.status);
      const next: T = await response.json();
      if (sourceAvailable && previous && sourceAvailable(previous) && !sourceAvailable(next)) {
        throw new Error("Live data is unavailable.");
      }
      return next;
    },
  });
}

export function usePageData<T>(key: QueryKey, source: string | (() => Promise<T>), sourceAvailable?: (data: T) => boolean) {
  const client = useQueryClient();
  return useActivePageData(pageDataQuery(client, key, source, sourceAvailable));
}

export function useActivePageData<T>(options: ReturnType<typeof pageDataQuery<T>>) {
  return useQuery({
    ...options,
    refetchInterval: pullInterval,
    refetchIntervalInBackground: false,
  });
}

export function useMasterDataChanged() {
  const client = useQueryClient();
  return async (kind: "sites" | "employees") => {
    const keys: QueryKey[] = [[kind], ["attendance"], ["driver-attendance"], ["operational-actions"], ["daily-monitoring"], ["shift-planner"]];
    await Promise.all(keys.map(async (queryKey) => {
      client.removeQueries({ queryKey, type: "inactive" });
      await client.invalidateQueries({ queryKey, type: "active" });
    }));
  };
}

export function useVehicleSiteSave() {
  const client = useQueryClient();
  return async (gpsId: string, site: string | null) => {
    const response = await fetch("/api/vehicle-monitoring", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gpsId, site }) });
    if (!response.ok) throw new Error("Could not save CPO.");
    client.setQueriesData<VehicleReport<Vehicle | DltCase>>({ queryKey: ["vehicle-monitoring"] }, (cached) => cached && ({
      ...cached, rows: cached.rows.map((row) => row.gpsId === gpsId && (!("source" in row) || row.source !== "saved") ? { ...row, site } : row),
    }));
  };
}
