"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { usePendingNavigation } from "./AppNavigation";

const icons = {
  menu: "M4 6h16M4 12h16M4 18h16",
  attendance: "M8 3v4m8-4v4M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 9 2 2 4-4",
  actions: "M9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M9 3h6v4H9zM9 12h6m-6 4h6",
  vehicles: "M3 5h12v12H3zM15 9h4l3 4v4h-7M7.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm11 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  sites: "M3 21h18M5 21V4h10v17m0-12h4v12M8 8h4m-4 4h4m-4 4h4",
  drivers: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-3.87a4 4 0 0 1 0 7.75",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-5 2v4",
  planner: "M8 2v4m8-4v4M3 10h18M5 6h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm2 8h2m4 0h2m-8 4h2m4 0h2",
  export: "M12 3v11m-4-4 4 4 4-4M5 15v5h14v-5",
};

function SidebarIcon({ name }: { name: keyof typeof icons }) {
  return (
    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d={icons[name]} />
      </svg>
    </span>
  );
}

export default function AppSidebar() {
  const pathname = usePathname();
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const labelClass = `shrink-0 whitespace-nowrap transition-opacity duration-150 ease-in-out motion-reduce:transition-none ${mobileExpanded ? "opacity-100" : "opacity-0"} ${desktopExpanded ? "lg:opacity-100" : "lg:opacity-0"}`;
  const toggleClass = "size-9 shrink-0 rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#1467b1]";

  function closeMobile() {
    setMobileExpanded(false);
  }

  return (
    <>
      {mobileExpanded && (
        <button type="button" aria-hidden="true" tabIndex={-1} onClick={closeMobile} className="fixed inset-0 z-30 cursor-default bg-slate-950/25 lg:hidden" />
      )}
      <aside aria-label="Sidebar" className={`sticky top-0 z-40 h-dvh w-[3.25rem] shrink-0 transition-[width] duration-300 ease-in-out motion-reduce:transition-none ${desktopExpanded ? "lg:w-60" : ""}`}>
        <div className={`absolute inset-y-0 left-0 flex flex-col overflow-x-hidden overflow-y-auto border-r border-slate-200 bg-white px-2 py-3 transition-[width] duration-300 ease-in-out motion-reduce:transition-none lg:w-full ${mobileExpanded ? "w-60" : "w-[3.25rem]"}`}
          onKeyDown={(event) => {
            if (event.key === "Escape" && mobileExpanded) {
              closeMobile();
              mobileToggle.current?.focus();
            }
          }}>
          <div className="mb-3 flex h-9 shrink-0 items-center gap-2">
            <button ref={mobileToggle} type="button" aria-label="Toggle sidebar" aria-controls="app-sidebar-menu" aria-expanded={mobileExpanded} onClick={() => setMobileExpanded((expanded) => !expanded)} className={`${toggleClass} lg:hidden`}>
              <SidebarIcon name="menu" />
            </button>
            <button type="button" aria-label="Toggle sidebar" aria-controls="app-sidebar-menu" aria-expanded={desktopExpanded} onClick={() => setDesktopExpanded((expanded) => !expanded)} className={`${toggleClass} hidden lg:block`}>
              <SidebarIcon name="menu" />
            </button>
            <span className={`${labelClass} text-sm font-bold text-slate-900`}>Driver Attendance</span>
          </div>
          <nav id="app-sidebar-menu" aria-label="Main navigation" className="flex flex-col gap-1 text-sm font-medium">
            <div role="group" aria-label="Operations" className="space-y-1">
              <p aria-hidden="true" className={`${labelClass} px-2 pb-0.5 text-[11px] font-semibold text-slate-500`}>Operations</p>
              <SidebarLink href="/" label="Attendance" icon="attendance" active={pathname === "/" || pathname.startsWith("/drivers/")} labelClass={labelClass} onNavigate={closeMobile} />
              <SidebarLink href="/vehicle-monitoring" label="Vehicle Monitoring" icon="vehicles" active={pathname === "/vehicle-monitoring"} labelClass={labelClass} onNavigate={closeMobile} />
              <SidebarLink href="/operational-actions" label="Operational Action Centre" icon="actions" active={pathname === "/operational-actions"} labelClass={labelClass} onNavigate={closeMobile} />
            </div>
            <div role="group" aria-label="Excel Recon" className="mt-1.5 space-y-1 border-t border-slate-200 pt-2">
              <p aria-hidden="true" className={`${labelClass} px-2 pb-0.5 text-[11px] font-semibold text-slate-500`}>Excel Recon</p>
              <SidebarLink href="/reconciliation-export" label="Reconciliation Export" icon="export" active={pathname === "/reconciliation-export"} labelClass={labelClass} onNavigate={closeMobile} />
            </div>
            <div role="group" aria-label="Master Data" className="mt-1.5 space-y-1 border-t border-slate-200 pt-2">
              <p aria-hidden="true" className={`${labelClass} px-2 pb-0.5 text-[11px] font-semibold text-slate-500`}>Master Data</p>
              <SidebarLink href="/sites" label="Sites" icon="sites" active={pathname === "/sites"} labelClass={labelClass} onNavigate={closeMobile} />
              <SidebarLink href="/employees" label="Drivers" icon="drivers" active={pathname === "/employees"} labelClass={labelClass} onNavigate={closeMobile} />
              <SidebarLink href="/trucks" label="Vehicles" icon="vehicles" active={pathname === "/trucks"} labelClass={labelClass} onNavigate={closeMobile} />
              <SidebarLink href="/shift-planner" label="Shift Planner" icon="planner" active={pathname === "/shift-planner"} labelClass={labelClass} onNavigate={closeMobile} />
            </div>
            <div role="group" aria-label="Settings" className="mt-1.5 space-y-1 border-t border-slate-200 pt-2">
              <p aria-hidden="true" className={`${labelClass} px-2 pb-0.5 text-[11px] font-semibold text-slate-500`}>Settings</p>
              <SidebarLink href="/settings" label="Settings" icon="settings" active={pathname === "/settings"} labelClass={labelClass} onNavigate={closeMobile} />
            </div>
          </nav>
        </div>
      </aside>
    </>
  );
}

function SidebarLink({ href, label, icon, active, labelClass, onNavigate }: {
  href: string;
  label: string;
  icon: keyof typeof icons;
  active: boolean;
  labelClass: string;
  onNavigate: () => void;
}) {
  const { navigateMenu } = usePendingNavigation();
  return (
    <Link href={href} aria-label={label} title={label} aria-current={active ? "page" : undefined} prefetch={false} onNavigate={(event) => {
      event.preventDefault();
      onNavigate();
      navigateMenu(href);
    }}
      className={`flex h-9 items-center gap-1.5 rounded-lg focus-visible:outline-2 focus-visible:outline-[#1467b1] ${active ? "bg-[#edf5fc] font-semibold text-[#175484]" : "text-slate-700 hover:bg-slate-100"}`}>
      <SidebarIcon name={icon} />
      <span className={labelClass}>{label}</span>
    </Link>
  );
}
