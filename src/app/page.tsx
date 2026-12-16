import { Suspense } from "react";
import AttendanceNavigation from "@/components/AttendanceNavigation";
import AttendanceMonthPicker, { AttendanceMonthLoading, AttendanceMonthUnavailable } from "@/components/AttendanceMonthPicker";
import DriverOverviewTable, { DriverOverviewWorkspace } from "@/components/DriverOverviewTable";
import { getOverviewDrivers } from "@/lib/attendance/queries";
import { resolveAttendanceMonth, type AttendanceMonth } from "@/lib/attendance/month";
import { listSites } from "@/app/sites/actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function OverviewPage({ searchParams }: PageProps<"/">) {
  const month = resolveAttendanceMonth((await searchParams).month);

  return (
    <DriverOverviewWorkspace
      navigation={<AttendanceNavigation active="/" />}
      monthPicker={<AttendanceMonthPicker path="/" month={month.key} currentMonth={month.currentMonth} compact />}
    >
      <Suspense
        key={month.key}
        fallback={<DriverOverviewTable drivers={[]} sites={[]} month={month.key} isCurrentMonth={month.isCurrent} notice={<AttendanceMonthLoading />} />}
      >
        <OverviewResults month={month} />
      </Suspense>
    </DriverOverviewWorkspace>
  );
}

async function OverviewResults({ month }: { month: AttendanceMonth }) {
  const [drivers, sites] = await Promise.all([getOverviewDrivers(month), listSites()]);
  if (!drivers) {
    return (
      <DriverOverviewTable
        drivers={[]}
        sites={sites}
        month={month.key}
        isCurrentMonth={month.isCurrent}
        notice={<AttendanceMonthUnavailable path="/" month={month.key} />}
      />
    );
  }
  return <DriverOverviewTable drivers={drivers} sites={sites} month={month.key} isCurrentMonth={month.isCurrent} />;
}
