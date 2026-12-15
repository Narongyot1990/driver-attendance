import Link from "next/link";
import { notFound } from "next/navigation";
import DriverCalendar from "@/components/DriverCalendar";
import { getDriverMonthData } from "@/lib/attendance/queries";
import { buildMonthCalendar, buildDayDetail, leadingBlankCount } from "@/lib/attendance/view-model";
import { todayBangkok } from "@/lib/date";

export const dynamic = "force-dynamic";

function initials(firstName: string, lastName: string) {
  return `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase();
}

export default async function DriverDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [todayYear, todayMonth, todayDate] = todayBangkok().split("-").map(Number);
  const year = todayYear;
  const month = todayMonth;

  const data = await getDriverMonthData(id, year, month);
  if (!data) notFound();
  const { employee, attendanceDays, alcoholTests, gpsSessions } = data;

  const days = buildMonthCalendar(year, month, attendanceDays);
  const detailsByDate: Record<number, ReturnType<typeof buildDayDetail>> = {};
  for (const d of days) {
    detailsByDate[d.date] = buildDayDetail(year, month, d.date, attendanceDays, alcoholTests, gpsSessions);
  }
  const defaultSelected = todayDate;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-6 py-8">
      <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700">
        &larr; Back to all drivers
      </Link>

      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gray-200 text-sm font-bold text-gray-600">
          {initials(employee.firstName, employee.lastName)}
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">
            {employee.firstName} {employee.lastName}
          </h1>
          <div className="text-xs text-gray-500">
            {employee.id} &middot; {new Date(year, month - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" })}
          </div>
        </div>
      </div>

      <DriverCalendar
        days={days}
        leadingBlanks={leadingBlankCount(year, month)}
        detailsByDate={detailsByDate}
        defaultSelected={defaultSelected}
      />
    </div>
  );
}
