"use client";

import { buttonClass } from "./ui-styles";

import type { UseQueryResult } from "@tanstack/react-query";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

export default function PullDataControl({ query, autoPull = true }: {
  query: Pick<UseQueryResult, "isFetching" | "isError" | "dataUpdatedAt" | "refetch">;
  autoPull?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <button type="button" disabled={query.isFetching} aria-busy={query.isFetching}
        onClick={() => void query.refetch({ cancelRefetch: false })}
        className={`${buttonClass} inline-flex min-w-23 items-center justify-center gap-1.5 font-semibold disabled:cursor-progress`}>
        {query.isFetching && <span aria-hidden="true" className="size-3 animate-spin rounded-full border-2 border-[#d6e2f0] border-t-[#1467b1] motion-reduce:animate-none" />}
        Pull data
      </button>
      <span role="status" className="text-xs text-slate-600">
        {autoPull && "Auto pull every 15 min"}
        {query.dataUpdatedAt > 0 && <>{autoPull && " · "}Last updated <time dateTime={new Date(query.dataUpdatedAt).toISOString()}>{time.format(query.dataUpdatedAt)}</time></>}
        {query.isError && query.dataUpdatedAt > 0 && <span className="text-amber-800"> · Pull failed. Showing last update.</span>}
      </span>
    </div>
  );
}
