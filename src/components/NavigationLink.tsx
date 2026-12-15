"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

export function usePendingNavigation() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function navigate(href: string) {
    if (!pending) startTransition(() => router.push(href));
  }

  return { pending, navigate };
}

export function NavigationLabel({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <span className="inline-grid whitespace-nowrap">
      <span className={`col-start-1 row-start-1 ${pending ? "invisible" : ""}`}>{children}</span>
      <span className={`col-start-1 row-start-1 ${pending ? "" : "invisible"}`}>Loading…</span>
    </span>
  );
}

export default function NavigationLink({ href, children, className }: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const { pending, navigate } = usePendingNavigation();

  return (
    <Link
      href={href}
      prefetch={false}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onNavigate={(event) => {
        event.preventDefault();
        navigate(href);
      }}
      className={`${className ?? ""} aria-busy:cursor-progress aria-busy:opacity-70`}
    >
      <NavigationLabel pending={pending}>{children}</NavigationLabel>
    </Link>
  );
}
