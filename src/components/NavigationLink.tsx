"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePendingNavigation } from "./AppNavigation";

export function NavigationLabel({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <span className="inline-grid whitespace-nowrap">
      <span className={`col-start-1 row-start-1 ${pending ? "invisible" : ""}`}>{children}</span>
      <span className={`col-start-1 row-start-1 ${pending ? "" : "invisible"}`}>Loading…</span>
    </span>
  );
}

export default function NavigationLink({ href, children, className, refresh = false, prefetch = false }: {
  href: string;
  children: ReactNode;
  className?: string;
  refresh?: boolean;
  prefetch?: boolean;
}) {
  const { navigate } = usePendingNavigation();

  return (
    <Link
      href={href}
      prefetch={prefetch}
      onNavigate={(event) => {
        event.preventDefault();
        navigate(href, refresh);
      }}
      className={className}
    >
      {children}
    </Link>
  );
}
