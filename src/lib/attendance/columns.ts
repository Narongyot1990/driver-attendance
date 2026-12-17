// Column groups and defaults for the Daily and Monthly attendance tables —
// keys and headers match the reference product spec's dailyColumnGroups /
// monthlyColumnGroups exactly, so the column picker offers the same set of
// options. Columns we don't have real data for (e.g. DTC's own "reported
// running" figure, verified movement time, open/resolved action counts)
// are still offered — they just render "—" (unavailable, not zero), same
// convention used everywhere else in this app.
export type ColumnMode = "daily" | "monthly";
export type ColumnDef = [key: string, header: string];
export type ColumnGroup = [label: string, columns: ColumnDef[]];

export const dailyColumnGroups: ColumnGroup[] = [
  ["Identity and status", [
    ["driver", "Driver / ID"], ["site", "CPO"], ["status", "Status"], ["shift", "Shift type"], ["pattern", "DTC pattern"],
  ]],
  ["Attendance evidence", [
    ["tests", "Test records"], ["rawfirst", "First test (raw)"], ["rawlast", "Last test (raw)"],
    ["start", "Tenko start*"], ["end", "Tenko end*"], ["attendance", "Attendance"],
    ["first", "DTC first"], ["last", "DTC last"], ["dtc", "DTC total"],
    ["running", "DTC running (reported)"], ["driving", "Driving time (verified)"],
    ["sessions", "DTC sessions"], ["startGap", "Start gap"], ["endGap", "End gap"],
  ]],
  ["Payment units", [
    ["ot", "OT >12h"], ["ns", "NS Shift Allowance"], ["lh", "Long Haul"], ["hw", "Holiday Work"], ["total", "Total units"],
  ]],
];

export const monthlyColumnGroups: ColumnGroup[] = [
  ["Identity and evidence", [
    ["name", "Driver / FLS ID"], ["site", "CPO"], ["recorded", "Recorded dates"], ["complete", "Complete (both)"],
    ["candidate", "Candidate windows"], ["tests", "Test records"], ["tenko", "Tenko recorded dates"],
    ["dtcDays", "DTC recorded dates"], ["dtcOnly", "DTC only"],
  ]],
  ["Shift classification", [
    ["day", "Day shifts"], ["night", "Night shifts"], ["unknown", "Unknown shifts"], ["tendency", "DTC tendency"],
    ["dtcDayBlocks", "DTC day blocks"], ["dtcNightBlocks", "DTC night blocks"], ["dtcUnknownBlocks", "DTC unknown blocks"],
  ]],
  ["Review metrics", [
    ["pre", "Missing pre-test"], ["post", "Missing post-test"], ["noDtc", "Tenko / no DTC"], ["noActivity", "No recorded activity"],
    ["end3", "End gap >3h cases"], ["attendance", "Attendance total"], ["dtc", "DTC session total"], ["running", "DTC running (reported)"],
  ]],
  ["Payment units", [
    ["ot", "OT >12h"], ["ns", "NS Shift Allowance"], ["lh", "Long Haul"], ["hw", "Holiday Work"], ["total", "Total units"],
  ]],
];

export const columnGroups: Record<ColumnMode, ColumnGroup[]> = { daily: dailyColumnGroups, monthly: monthlyColumnGroups };

export const columnDefaults: Record<ColumnMode, string[]> = {
  daily: ["driver", "site", "status", "shift", "pattern", "tests", "rawfirst", "rawlast", "start", "end", "attendance", "first", "last", "dtc", "running", "sessions", "endGap", "ot", "ns", "lh", "hw", "total"],
  monthly: ["name", "site", "recorded", "candidate", "complete", "tests", "tenko", "dtcDays", "tendency", "dtcDayBlocks", "dtcNightBlocks", "dtcUnknownBlocks", "pre", "post", "noDtc", "end3", "ot", "ns", "lh", "hw", "total"],
};

export const mandatoryColumns: Record<ColumnMode, string[]> = {
  daily: ["driver", "site"],
  monthly: ["name", "site"],
};

export function allColumnKeys(mode: ColumnMode): string[] {
  return columnGroups[mode].flatMap(([, cols]) => cols.map(([key]) => key));
}
