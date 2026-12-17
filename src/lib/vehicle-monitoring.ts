export const vehiclePollMs = 120_000;
export const vehicleLiveKey = ["vehicle-monitoring", "live"] as const;
export const incidentActions = ["Checked telemetry", "Contacted operations", "Arranged safe stop", "Other"] as const;
export const dltActionStatuses = ["Needs review", "In progress", "Resolved"] as const;
export type DltActionStatus = typeof dltActionStatuses[number];
export const defaultDltActionStatus: DltActionStatus = "Needs review";

export function dltActionStatus(value: string | undefined): DltActionStatus {
  return dltActionStatuses.find((status) => status === value) ?? defaultDltActionStatus;
}

export type Vehicle = {
  gpsId: string;
  name: string;
  registration: string;
  observedAt: string | null;
  speed: number | null;
  motion: "moving" | "stationary" | "unknown";
  card: "present" | "missing" | "unknown";
  driverName: string | null;
  sourceStatus: string;
  location: string;
};

export type VehicleIncident = {
  gpsId: string;
  name: string;
  start: string;
  end: string | null;
  minutes: number | null;
  startLocation: string;
  endLocation: string;
};

export type DltCase = VehicleIncident & {
  id: string;
  registration: string;
  source: "dlt" | "saved" | "conflict";
  status: DltActionStatus;
};

export type DltActionDetail = {
  revision: number;
  status: DltActionStatus;
  updates: { id: string; status: string; operator: string; action: string; notes: string; recordedAt: string }[];
};

export type VehicleReport<Row> = {
  rows: (Row & { site: string | null })[];
  sites: { code: string; name: string }[];
  fetchedAt: string | null;
  pullFailed: boolean;
};

export type VehicleStatus = "no-card" | "with-card" | "card-uncertain" | "stationary" | "stale";

export function hasFreshTelemetry(vehicle: Vehicle, now: number) {
  const age = vehicle.observedAt ? now - Date.parse(vehicle.observedAt) : Infinity;
  return age <= 10 * 60_000 && age >= -2 * 60_000;
}

export function vehicleStatus(vehicle: Vehicle, now: number): VehicleStatus {
  if (!hasFreshTelemetry(vehicle, now) || vehicle.motion === "unknown") return "stale";
  if (vehicle.motion === "stationary") return "stationary";
  if (vehicle.card === "missing") return "no-card";
  return vehicle.card === "present" ? "with-card" : "card-uncertain";
}
