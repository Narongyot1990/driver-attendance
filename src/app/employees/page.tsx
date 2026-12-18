import { EmployeesView } from "@/components/MasterDataViews";

export const metadata = { title: "Drivers" };
export const dynamic = "force-dynamic";

export default function EmployeesPage() {
  return <EmployeesView />;
}
