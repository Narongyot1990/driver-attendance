"use client";

import Form from "next/form";
import { NavigationLabel } from "./NavigationLink";
import { usePendingNavigation } from "./AppNavigation";

export default function AttendanceMonthPicker({ path, month, currentMonth, compact = false, showSubmit = true }: {
  path: string;
  month: string;
  currentMonth: string;
  compact?: boolean;
  showSubmit?: boolean;
}) {
  const { pending, navigate } = usePendingNavigation();
  return (
    <Form
      action={path}
      prefetch={false}
      className="flex min-w-0 max-w-full items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const selectedMonth = new FormData(event.currentTarget).get("month");
        if (typeof selectedMonth === "string") navigate(`${path}?month=${encodeURIComponent(selectedMonth)}`);
      }}
    >
      <label className="relative flex min-w-0 flex-col gap-1 text-xs font-semibold text-gray-600">
        <span className={compact ? "sr-only" : undefined}>Attendance month</span>
        <input
          key={month}
          type="month"
          name="month"
          defaultValue={month}
          max={currentMonth}
          required
          onChange={(event) => {
            const selectedMonth = event.currentTarget.value;
            if (selectedMonth) navigate(`${path}?month=${encodeURIComponent(selectedMonth)}`);
          }}
          className="h-9 w-41 min-w-0 max-w-full rounded-lg border border-gray-300 bg-white px-2.5 text-sm text-gray-900"
        />
      </label>
      {showSubmit && <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className="h-9 shrink-0 rounded-lg bg-gray-900 px-3 text-sm font-semibold text-white enabled:hover:bg-gray-700 disabled:cursor-progress disabled:opacity-70"
      >
        <NavigationLabel pending={pending}>View month</NavigationLabel>
      </button>}
    </Form>
  );
}

export function AttendanceMonthUnavailable({ retry, disabled }: { retry: () => void; disabled: boolean }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      TENKO attendance is temporarily unavailable for this month.
      <button type="button" onClick={retry} disabled={disabled} className="rounded-lg border border-amber-400 px-3 py-1 font-semibold enabled:hover:bg-amber-100">Try again</button>
    </div>
  );
}
