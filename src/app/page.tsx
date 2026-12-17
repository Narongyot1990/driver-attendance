import { DriverOverviewWorkspace } from "@/components/DriverOverviewTable";
import AttendanceOverviewViews from "@/components/AttendanceOverviewViews";
import { todayBangkok } from "@/lib/date";

export const dynamic = "force-dynamic";
export default function OverviewPage() {
  return (
    <DriverOverviewWorkspace>
      <AttendanceOverviewViews today={todayBangkok()} />
    </DriverOverviewWorkspace>
  );
}
