import ReconciliationExportView from "@/components/ReconciliationExportView";
import { todayBangkok } from "@/lib/date";

export const metadata = { title: "Excel Reconciliation Export" };
export const dynamic = "force-dynamic";

export default function ReconciliationExportPage() {
  const currentMonth = todayBangkok().slice(0, 7);
  return <ReconciliationExportView currentMonth={currentMonth} />;
}
