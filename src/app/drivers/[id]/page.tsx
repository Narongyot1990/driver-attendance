import { Suspense } from "react";
import { notFound } from "next/navigation";
import AttendanceMonthPicker, { AttendanceMonthLoading, AttendanceMonthUnavailable } from "@/components/AttendanceMonthPicker";
import DriverCalendar from "@/components/DriverCalendar";
import NavigationLink from "@/components/NavigationLink";
import { prisma } from "@/lib/prisma";
import { getDriverMonthAttendance } from "@/lib/attendance/queries";
import { resolveAttendanceMonth, type AttendanceMonth } from "@/lib/attendance/month";
import { buildMonthCalendar, buildDayDetail, leadingBlankCount } from "@/lib/attendance/view-model";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function DriverDetailPage({ params, searchParams }: PageProps<"/drivers/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const month = resolveAttendanceMonth(query.month);
  const employee = await prisma.employee.findUnique({
    where: { id },
    select: { id: true, firstName: true, lastName: true, nationalId: true },
  });
  if (!employee) notFound();
  const path = `/drivers/${encodeURIComponent(id)}`;
  const initials = `${employee.firstName[0] ?? ""}${employee.lastName[0] ?? ""}`.toUpperCase();

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6">
      <NavigationLink href={`/?month=${month.key}`} className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700">
        &larr; Back to all drivers
      </NavigationLink>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-gray-600 sm:size-10">
            {initials}
          </div>
          <div>
            <h1 className="text-lg leading-tight font-bold wrap-anywhere text-gray-900 sm:text-xl">
              {employee.firstName} {employee.lastName}
            </h1>
            <div className="text-xs text-gray-500">{employee.id}</div>
          </div>
        </div>
        <AttendanceMonthPicker path={path} month={month.key} currentMonth={month.currentMonth} compact />
      </div>

      <Suspense key={month.key} fallback={<AttendanceMonthLoading />}>
        <DriverResults employeeId={id} nationalId={employee.nationalId} month={month} path={path} />
      </Suspense>
    </main>
  );
}

async function DriverResults({ employeeId, nationalId, month, path }: {
  employeeId: string;
  nationalId: string | null;
  month: AttendanceMonth;
  path: string;
}) {
  const data = await getDriverMonthAttendance(employeeId, nationalId, month);
  if (!data) return <AttendanceMonthUnavailable path={path} month={month.key} />;

  const { attendanceDays, alcoholTests, gpsSessions } = data;
  const { year, month: monthNumber, today } = month;
  const days = buildMonthCalendar(year, monthNumber, attendanceDays, today);
  const detailsByDate = Object.fromEntries(days.map(({ date }) => [
    date,
    buildDayDetail(year, monthNumber, date, attendanceDays, alcoholTests, gpsSessions, today),
  ]));
  const defaultSelected = month.isCurrent ? Number(today.slice(-2)) : Number(attendanceDays.at(-1)?.date.slice(-2) ?? 1);
  return (
    <DriverCalendar
      monthLabel={new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "Asia/Bangkok" }).format(month.start)}
      days={days}
      leadingBlanks={leadingBlankCount(year, monthNumber)}
      detailsByDate={detailsByDate}
      defaultSelected={defaultSelected}
      todayDate={month.isCurrent ? Number(today.slice(-2)) : undefined}
    />
  );
}
