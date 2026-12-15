import DriverOverviewTable from "@/components/DriverOverviewTable";
import { getOverviewDrivers } from "@/lib/attendance/queries";
import { listSites } from "@/app/sites/actions";

// Live DB-backed data — never statically prerender this at build time.
export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const [drivers, sites] = await Promise.all([getOverviewDrivers(), listSites()]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-6 py-8">
      <DriverOverviewTable drivers={drivers} sites={sites} />
    </div>
  );
}
