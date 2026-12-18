import { EmployeesView } from "@/components/MasterDataViews";
import { titleClass, workspaceClass } from "@/components/ui-styles";

export const metadata = { title: "Drivers" };
export const dynamic = "force-dynamic";

export default function EmployeesPage() {
  return (
    <main className={workspaceClass}>
      <h1 className={titleClass}>Drivers</h1>
      <EmployeesView />
    </main>
  );
}
