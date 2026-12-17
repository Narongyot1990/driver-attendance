import DriverAttendanceView from "@/components/DriverAttendanceView";
import { resolveAttendanceDate, resolveAttendanceMonth } from "@/lib/attendance/month";

export const dynamic = "force-dynamic";

export default async function DriverDetailPage({ params, searchParams }: PageProps<"/drivers/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const month = resolveAttendanceMonth(query.month);
  const date = resolveAttendanceDate(query.date, month.today);
  const selectedDate = date?.startsWith(`${month.key}-`) ? date : undefined;
  const overview = new URLSearchParams({ month: month.key });
  if (query.view === "monthly") overview.set("view", "monthly");
  if (selectedDate) overview.set("date", selectedDate);
  return <DriverAttendanceView id={id} month={month.key} currentMonth={month.currentMonth}
    backHref={`/?${overview}`} selectedDate={selectedDate} />;
}
