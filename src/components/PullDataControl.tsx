"use client";

import type { UseQueryResult } from "@tanstack/react-query";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

export default function PullDataControl({ query }: {
  query: Pick<UseQueryResult, "isFetching" | "isError" | "dataUpdatedAt" | "refetch">;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <button type="button" disabled={query.isFetching} aria-busy={query.isFetching}
        onClick={() => void query.refetch({ cancelRefetch: false })}
        className="inline-flex min-w-23 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 enabled:hover:bg-slate-100 disabled:cursor-progress">
        {query.isFetching && <span aria-hidden="true" className="size-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700 motion-reduce:animate-none" />}
        Pull data
      </button>
      <span role="status" className="text-xs text-slate-600">
        Auto pull every 15 min
        {query.dataUpdatedAt > 0 && <> · Last updated <time dateTime={new Date(query.dataUpdatedAt).toISOString()}>{time.format(query.dataUpdatedAt)}</time></>}
        {query.isError && query.dataUpdatedAt > 0 && <span className="text-amber-800"> · Pull failed. Showing last update.</span>}
      </span>
    </div>
  );
}
