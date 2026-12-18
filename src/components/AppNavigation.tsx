"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { pageDataQuery } from "@/lib/page-data";
import { todayBangkok } from "@/lib/date";

const AppNavigationContext = createContext<{
  pending: boolean;
  navigate: (href: string, refresh?: boolean) => void;
  navigateMenu: (href: string) => void;
} | null>(null);

export function usePendingNavigation() {
  const navigation = useContext(AppNavigationContext);
  if (!navigation) throw new Error("Navigation requires AppNavigation");
  return navigation;
}

export default function AppNavigation({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: {
      staleTime: Infinity,
      gcTime: Infinity,
      refetchOnMount: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
    } },
  }));
  const [pending, startTransition] = useTransition();
  const destination = useRef<string | null>(null);
  const lastPageUrls = useRef(new Map<string, string>());

  function navigate(href: string, refresh = false) {
    if (pending && destination.current === href) return;
    const { pathname, search } = window.location;
    if (pathname === "/" || pathname === "/operational-actions") lastPageUrls.current.set(pathname, pathname + search);
    destination.current = href;
    startTransition(() => {
      if (refresh) router.refresh();
      else router.push(href);
    });
  }

  function navigateMenu(href: string) {
    if (window.location.pathname !== href) navigate(lastPageUrls.current.get(href) ?? href);
  }

  // Warm both Attendance and the Operational Action Centre for the
  // current month as soon as the app loads, not when the user clicks
  // into them — the shared QueryClient (staleTime: Infinity) then has
  // both ready, so switching between them from the sidebar is instant.
  useEffect(() => {
    const month = todayBangkok().slice(0, 7);
    void queryClient.prefetchQuery(pageDataQuery(queryClient, ["attendance", month], `/api/attendance-overview?month=${month}`));
    void queryClient.prefetchQuery(pageDataQuery(queryClient, ["operational-actions", month], `/api/operational-actions?month=${month}`));
    void queryClient.prefetchQuery(pageDataQuery(queryClient, ["daily-monitoring"], "/api/daily-monitoring"));
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppNavigationContext.Provider value={{ pending, navigate, navigateMenu }}>
        <div className="flex min-h-dvh w-full">
          {sidebar}
          <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        </div>
      </AppNavigationContext.Provider>
    </QueryClientProvider>
  );
}
