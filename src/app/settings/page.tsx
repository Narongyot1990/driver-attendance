import { panelClass, titleClass, workspaceClass } from "@/components/ui-styles";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <main className={workspaceClass}>
      <h1 className={titleClass}>Settings</h1>
      <p className={`${panelClass} max-w-xl px-3 py-3 text-xs text-slate-600`}>No settings are available yet.</p>
    </main>
  );
}
