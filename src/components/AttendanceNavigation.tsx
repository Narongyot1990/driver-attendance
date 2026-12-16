import Link from "next/link";

const tabs = [["/", "Attendance"], ["/operational-actions", "Operational Action Centre"]] as const;

export default function AttendanceNavigation({ active }: { active: (typeof tabs)[number][0] }) {
  return (
    <nav aria-label="Attendance sections" className="flex flex-wrap gap-2">
      {tabs.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          aria-current={active === href ? "page" : undefined}
          className={`rounded-lg border px-4 py-2 text-xs font-semibold sm:text-sm ${active === href ? "border-[#1c2948] bg-[#1c2948] text-white" : "border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
