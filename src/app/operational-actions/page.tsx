import OperationalActionView from "@/components/OperationalActionView";
import { resolveAttendanceMonth } from "@/lib/attendance/month";
import { validActionDate } from "@/lib/operational-actions-data";

export const metadata = { title: "Operational Action Centre" };
export const dynamic = "force-dynamic";

export default async function OperationalActionsPage({ searchParams }: PageProps<"/operational-actions">) {
  const { month: requestedMonth, date } = await searchParams;
  const legacyMonth = typeof date === "string" && validActionDate(date) ? date.slice(0, 7) : undefined;
  const month = resolveAttendanceMonth(requestedMonth ?? legacyMonth);
  return (
    <main className="mx-auto flex h-dvh min-h-0 w-full max-w-[104rem] flex-col gap-4 overflow-hidden px-4 py-5 sm:px-6 xl:px-10">
      <h1 className="text-2xl font-bold text-slate-950">Operational Action Centre</h1>
      <OperationalActionView month={month.key} currentMonth={month.currentMonth} />
    </main>
  );
}
