import { SitesView } from "@/components/MasterDataViews";
import { titleClass, workspaceClass } from "@/components/ui-styles";

export const metadata = { title: "Sites" };
export const dynamic = "force-dynamic";

export default function SitesPage() {

  return (
    <main className={workspaceClass}>
      <h1 className={titleClass}>Sites</h1>
      <SitesView />
    </main>
  );
}
