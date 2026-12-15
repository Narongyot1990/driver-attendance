import NavigationLink from "@/components/NavigationLink";
import SitesTable from "@/components/SitesTable";
import { listSites } from "./actions";

export const dynamic = "force-dynamic";

export default async function SitesPage() {
  const sites = await listSites();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-8">
      <NavigationLink href="/" className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700">
        &larr; Back to all drivers
      </NavigationLink>

      <div>
        <h1 className="text-xl font-bold text-gray-900">Sites</h1>
        <p className="text-sm text-gray-500">
          Office/site codes used for the site filter and the employee site field.
        </p>
      </div>

      <SitesTable sites={sites} />
    </div>
  );
}
