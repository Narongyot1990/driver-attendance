import OperationalActionView from "@/components/OperationalActionView";
import { resolveAttendanceMonth } from "@/lib/attendance/month";
import { validActionDate } from "@/lib/operational-actions-data";
import { workspaceClass } from "@/components/ui-styles";

export const metadata = { title: "Operational Action Centre" };
export const dynamic = "force-dynamic";

export default async function OperationalActionsPage({ searchParams }: PageProps<"/operational-actions">) {
  const { month: requestedMonth, date } = await searchParams;
  const legacyMonth = typeof date === "string" && validActionDate(date) ? date.slice(0, 7) : undefined;
  const month = resolveAttendanceMonth(requestedMonth ?? legacyMonth);
  return (
    <main className={`${workspaceClass} lg:h-dvh lg:min-h-0 lg:flex-none lg:overflow-hidden`}>
      <h1 className="sr-only">Operational Action Centre</h1>
      <OperationalActionView month={month.key} currentMonth={month.currentMonth} />
    </main>
  );
}
