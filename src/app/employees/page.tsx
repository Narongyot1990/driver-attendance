import NavigationLink from "@/components/NavigationLink";
import AddEmployeesModal from "@/components/AddEmployeesModal";
import EmployeesTable from "@/components/EmployeesTable";
import { listEmployees } from "./actions";
import { listSites } from "@/app/sites/actions";

export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  const [employees, sites] = await Promise.all([listEmployees(), listSites()]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-6 py-8">
      <NavigationLink href="/" className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700">
        &larr; Back to all drivers
      </NavigationLink>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Employees</h1>
          <p className="text-sm text-gray-500">
            Master list used to match TENKO employee codes with DTC driver cards (by national ID).
          </p>
        </div>
        <AddEmployeesModal sites={sites} />
      </div>

      <EmployeesTable employees={employees} sites={sites} />
    </div>
  );
}
