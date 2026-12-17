import ShiftPlannerView from "@/components/ShiftPlannerView";
import { todayBangkok } from "@/lib/date";

export const metadata = { title: "Shift Planner" };
export const dynamic = "force-dynamic";

export default function ShiftPlannerPage() {
  return <ShiftPlannerView currentMonth={todayBangkok().slice(0, 7)} />;
}
