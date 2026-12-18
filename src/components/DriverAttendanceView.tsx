"use client";

import { useEffect } from "react";
import AttendanceMonthPicker, { AttendanceMonthUnavailable } from "./AttendanceMonthPicker";
import DriverCalendar from "./DriverCalendar";
import NavigationLink from "./NavigationLink";
import PageLoading from "./PageLoading";
import PullDataControl from "./PullDataControl";
import { useQueryClient } from "@tanstack/react-query";
import { useActivePageData } from "@/lib/page-data";
import { driverAttendanceQuery, prefetchAdjacentDriverMonths } from "@/lib/driver-attendance-query";

function date(value: string | null) {
  return value === null ? null : new Date(value);
}

export default function DriverAttendanceView({ id, month, currentMonth, backHref, selectedDate }: {
  id: string; month: string; currentMonth: string; backHref: string; selectedDate?: string;
}) {
  const client = useQueryClient();
  const query = useActivePageData(driverAttendanceQuery(client, id, month));
  const data = query.data;

  useEffect(() => {
    if (data) prefetchAdjacentDriverMonths(client, id, month, currentMonth);
  }, [client, id, month, currentMonth, data]);

  return (
    <main className="mx-auto flex w-full max-w-[92rem] flex-col gap-2.5 px-3 py-3 sm:px-4 lg:px-5 2xl:max-w-none 2xl:gap-3 2xl:px-7">
      <NavigationLink href={backHref} prefetch className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-blue-900">
        &larr; Back to all drivers
      </NavigationLink>
      <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold text-blue-900">
            {`${data?.firstName[0] ?? ""}${data?.lastName[0] ?? ""}`.toUpperCase()}
          </div>
          <div>
            {data && <h1 className="text-lg leading-tight font-bold wrap-anywhere text-gray-900 sm:text-xl">{data.firstName} {data.lastName}</h1>}
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <span>{id}</span>
              {data?.siteCode && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">{data.siteCode}</span>}
              {data?.resignationDate && data.resignationDate.slice(0, 7) <= month && (
                <span className="rounded bg-gray-100 px-1.5 py-0.5 font-semibold text-gray-600">Resigned {data.resignationDate}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <AttendanceMonthPicker path={`/drivers/${encodeURIComponent(id)}`} month={month} currentMonth={currentMonth} compact showSubmit={false} />
          <PullDataControl query={query} />
        </div>
      </header>
      {!data ? query.isFetching ? <PageLoading label="Loading driver attendance" /> :
        <p role="alert" className="text-sm text-slate-700">{query.error && "status" in query.error && query.error.status === 404 ? "Driver not found." : "Driver attendance is unavailable. Try Pull data again."}</p> : (
        <>
          {!data.tenkoAvailable && <AttendanceMonthUnavailable retry={() => void query.refetch()} disabled={query.isFetching} />}
          <DriverCalendar key={`${id}:${month}:${selectedDate ?? ""}`} monthLabel={data.monthLabel}
            days={data.days.map((row) => ({
              ...row, checkIn: date(row.checkIn), checkOut: date(row.checkOut),
              gpsFirst: date(row.gpsFirst), gpsLast: date(row.gpsLast), lastTenkoAt: date(row.lastTenkoAt),
            }))}
            detailsByDate={Object.fromEntries(Object.entries(data.detailsByDate).map(([day, detail]) => [
              day, { ...detail, timeline: detail.timeline.map((event) => ({
                ...event, start: new Date(event.start), end: event.end ? new Date(event.end) : undefined,
              })) },
            ]))}
            incentivesByDate={data.incentivesByDate} leadingBlanks={data.leadingBlanks}
            defaultSelected={selectedDate ? Number(selectedDate.slice(-2)) : data.defaultSelected}
            todayDate={data.todayDate} employeeId={id} monthKey={month} shiftByDate={data.shiftByDate}
            monthEvidence={data.monthEvidence} paymentRegisterRows={data.paymentRegisterRows ?? []} dtcLinkStatus={data.dtcLinkStatus}
            tenkoAvailable={data.tenkoAvailable}
            onShiftSaved={() => void query.refetch()} />
        </>
      )}
    </main>
  );
}
