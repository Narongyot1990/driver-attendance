"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { seedDriverAttendanceFromOverview } from "@/lib/driver-attendance-query";
import { usePendingNavigation } from "./AppNavigation";

export default function DriverDetailsLink({ id, month, date, monthly, className, title, children = "View" }: {
  id: string; month: string; date?: string; monthly?: boolean; className?: string; title?: string; children?: ReactNode;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const { navigate } = usePendingNavigation();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const params = new URLSearchParams({ month });
  if (date) params.set("date", date);
  if (monthly) params.set("view", "monthly");
  const href = `/drivers/${encodeURIComponent(id)}?${params}`;

  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, [href]);

  function cancelPrefetch() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }

  function prefetch() {
    cancelPrefetch();
    router.prefetch(href, { kind: "navigation" });
  }

  function schedulePrefetch() {
    cancelPrefetch();
    timer.current = setTimeout(prefetch, 120);
  }

  return (
    <Link href={href} prefetch={false} className={className} title={title}
      onPointerEnter={schedulePrefetch} onPointerLeave={cancelPrefetch}
      onFocus={schedulePrefetch} onBlur={cancelPrefetch} onPointerDown={prefetch}
      onNavigate={(event) => {
        event.preventDefault();
        seedDriverAttendanceFromOverview(client, id, month);
        prefetch();
        navigate(href);
      }}>
      {children}
    </Link>
  );
}
