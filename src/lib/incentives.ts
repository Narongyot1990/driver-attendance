export const incentiveTypes = [
  { key: "OT_OVER_12H", label: "OT >12h" },
  { key: "NIGHT_SHIFT_ALLOWANCE", label: "NS Shift Allowance" },
  { key: "LONG_HAUL", label: "Long Haul" },
  { key: "HOLIDAY_WORK", label: "Holiday Work" },
] as const;

export type IncentiveType = (typeof incentiveTypes)[number]["key"];
export type IncentiveUnits = { coverageConfirmed: boolean; quantities: Partial<Record<IncentiveType, number>> };

export function sumIncentiveUnits(rows: { paymentType: IncentiveType; qty: number }[], coverageConfirmed: boolean): IncentiveUnits | null {
  if (!rows.length && !coverageConfirmed) return null;
  const quantities: IncentiveUnits["quantities"] = {};
  for (const { paymentType, qty } of rows) quantities[paymentType] = (quantities[paymentType] ?? 0) + qty;
  return { coverageConfirmed, quantities };
}

export function getIncentiveUnits(units: IncentiveUnits | null, type: IncentiveType) {
  return units?.quantities[type] ?? (units?.coverageConfirmed ? 0 : null);
}

export function formatIncentiveUnits(quantity: number | null) {
  return quantity === null ? "—" : String(Number(quantity.toPrecision(12)));
}

export function getTotalIncentiveUnits(units: IncentiveUnits | null) {
  if (!units) return null;
  return Object.values(units.quantities).reduce((sum, quantity) => sum + quantity, 0);
}
