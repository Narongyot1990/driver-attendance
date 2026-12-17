"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AttendanceMonthUnavailable } from "./AttendanceMonthPicker";
import DriverOverviewTable, { buttonClass } from "./DriverOverviewTable";
import MonthlyDriverOverview from "./MonthlyDriverOverview";
import { resolveAttendanceDate, resolveAttendanceMonth, shiftAttendanceMonth } from "@/lib/attendance/month";
import type { AttendanceOverviewData, OverviewDriver } from "@/lib/attendance/queries";
import type { JsonDates } from "@/lib/attendance/driver-view-data";
import { pageDataQuery, usePageData } from "@/lib/page-data";
import PullDataControl from "./PullDataControl";
import PageLoading from "./PageLoading";

type OverviewDay = JsonDates<AttendanceOverviewData>["dailyDrivers"][number]["days"][string];

const noActivity = {
  status: "NO_DATA",
  lastCheckIn: null,
  lastCheckOut: null,
  attendanceMinutes: null,
  dtcTotalMinutes: null,
  endGapMinutes: null,
  dtcFirst: null,
  dtcLast: null,
  incentives: null,
  shift: { inferred: "UNKNOWN", effective: "UNKNOWN", manual: false },
  pattern: null,
  testsCount: 0,
  rawFirst: null,
  rawLast: null,
  dtcSessionsCount: 0,
  startGapMinutes: null,
  missingPreTest: false,
  missingPostTest: false,
} satisfies OverviewDay;

type OverviewData = JsonDates<AttendanceOverviewData> & { sites: { code: string; name: string }[] };

export default function AttendanceOverviewViews({ today }: { today: string }) {
  const params = useSearchParams();
  const monthly = params.get("view") === "monthly";
  const selectedDate = resolveAttendanceDate(params.get("date"), today);
  const dateMonth = selectedDate?.slice(0, 7);
  const requestedMonth = monthly ? params.get("month") ?? dateMonth : dateMonth ?? params.get("month");
  const month = resolveAttendanceMonth(requestedMonth, today);
  const workDate = dateMonth === month.key && selectedDate ? selectedDate : month.endDate;

  const query = usePageData<OverviewData>(["attendance", month.key], `/api/attendance-overview?month=${month.key}`, (data) => data.tenkoAvailable);
  const data = query.data;
  const sites = data?.sites ?? [];
  const client = useQueryClient();

  // Once the current month is showing, quietly warm the previous and
  // next month too — switching months then reads from cache instead of
  // starting a cold fetch.
  useEffect(() => {
    if (!data) return;
    for (const target of [shiftAttendanceMonth(month.key, -1), shiftAttendanceMonth(month.key, 1)]) {
      if (target > month.currentMonth || target === month.key) continue;
      void client.prefetchQuery(pageDataQuery<OverviewData>(client, ["attendance", target], `/api/attendance-overview?month=${target}`));
    }
  }, [client, data, month.key, month.currentMonth]);

  const views = [
    { label: "Daily view", href: `/?date=${workDate}`, active: !monthly },
    { label: "Monthly view", href: `/?view=monthly&month=${month.key}&date=${workDate}`, active: monthly },
  ];
  const monthNotice = query.isError && !query.isFetching
    ? <div role="alert" className="flex flex-wrap items-center gap-2">
        <span>Attendance for this month could not be loaded.</span>
        <button type="button" className={buttonClass} onClick={() => void query.refetch()}>Try again</button>
      </div>
    : <PageLoading label="Loading attendance for the selected month" />;
  const dailyDrivers: OverviewDriver[] = monthly ? [] : (data?.dailyDrivers ?? []).map(({ days, incentiveCoverageConfirmed, ...driver }) => ({
    ...driver,
    ...(days[workDate] ?? noActivity),
    incentives: days[workDate]?.incentives ?? (incentiveCoverageConfirmed ? { coverageConfirmed: true, quantities: {} } : null),
  }));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Attendance view" className="flex w-fit gap-1 rounded-lg border border-[#d6e2f0] bg-[#f4f7fb] p-1">
          {views.map(({ label, href, active }) => (
            <Link key={label} href={href} prefetch={false} aria-current={active ? "page" : undefined}
              onNavigate={(event) => {
                event.preventDefault();
                if (!active) window.history.pushState(null, "", href);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#1467b1] ${active ? "bg-[#1467b1] text-white" : "text-[#405b78] hover:bg-[#eaf3fc]"}`}>
              {label}
            </Link>
          ))}
        </nav>
        <PullDataControl query={query} />
      </div>
      {monthly
        ? <MonthlyDriverOverview drivers={data?.monthlyDrivers ?? []} sites={sites} month={month.key}
            currentMonth={month.currentMonth} tenkoAvailable={data?.tenkoAvailable ?? false} notice={data ? undefined : monthNotice}
            onMonthChange={(value) => window.history.pushState(null, "", `/?view=monthly&month=${value}`)} />
        : <DriverOverviewTable drivers={dailyDrivers} sites={sites} workDate={workDate} today={today}
            notice={!data ? monthNotice : undefined}
            sourceNotice={data && !data.tenkoAvailable ? <AttendanceMonthUnavailable retry={() => void query.refetch()} disabled={query.isFetching} /> : undefined}
            onDateChange={(date) => window.history.pushState(null, "", `/?date=${date}`)} />}
    </>
  );
}
