import VehicleMonitoringView from "@/components/VehicleMonitoringView";
import { toDateStr } from "@/lib/date";

export const metadata = { title: "Vehicle Monitoring" };
export const dynamic = "force-dynamic";

export default function VehicleMonitoringPage() {
  return <VehicleMonitoringView currentMonth={toDateStr(new Date()).slice(0, 7)} />;
}
