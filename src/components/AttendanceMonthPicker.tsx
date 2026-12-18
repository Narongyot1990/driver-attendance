"use client";

import { controlClass, labelClass, primaryButtonClass } from "./ui-styles";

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
      <label className="relative flex min-w-0 flex-col">
        <span className={compact ? "sr-only" : labelClass}>Attendance month</span>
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
          className={`${controlClass} w-41 min-w-0 max-w-full`}
        />
      </label>
      {showSubmit && <button
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        className={`${primaryButtonClass} shrink-0 disabled:cursor-progress`}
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
