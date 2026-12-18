import { setTimeout as delay } from "node:timers/promises";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseBangkok, toDateStr } from "@/lib/date";
import { DtcRequestError, getDtcNoCardReport, getVehicleSnapshot } from "@/lib/dtc/client";
import { indexDltReport } from "@/lib/vehicle-dlt-actions";
import { dltActionStatus, type DltCase, type Vehicle, type VehicleIncident, type VehicleReport } from "@/lib/vehicle-monitoring";

const liveKey = "live";
const historyAge = 15 * 60_000;

function clean(value: unknown) {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return /^(?:-+|0+|null|undefined|n\/a)$/i.test(text) ? "" : text;
}

function number(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (!String(value).trim()) return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : null;
}

function sourceTime(value: unknown) {
  const text = clean(value);
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) return null;
  const date = parseBangkok(text);
  return Number.isFinite(+date) ? date.toISOString() : null;
}

async function fetchLive(): Promise<Vehicle[]> {
  const rows = await getVehicleSnapshot();
  if (!Array.isArray(rows) || !rows.length) throw new DtcRequestError("/getRealtimeData", "response has no vehicle records");
  const vehicles = new Map<string, Vehicle>();
  for (const row of rows) {
    const gpsId = clean(row.gps_id);
    if (!gpsId) continue;
    const speed = number(row.gps_speed);
    const statusCode = number(row.status_code);
    const driverName = clean(row.driver_full_name);
    const hasCardId = Boolean(clean(row.driver_card_id) || clean(row.driver_personalcard));
    const cardFieldsPresent = [row.driver_card_id, row.driver_personalcard].every((value) => typeof value === "string" || typeof value === "number");
    const vehicle: Vehicle = {
      gpsId, name: clean(row.truck_name), registration: clean(row.truck_license),
      observedAt: sourceTime(row.time), speed,
      motion: statusCode === 30 || (speed !== null && speed > 0) ? "moving" : speed === 0 ? "stationary" : "unknown",
      card: hasCardId ? "present" : cardFieldsPresent && !driverName ? "missing" : "unknown",
      driverName: hasCardId && driverName ? driverName : null,
      sourceStatus: clean(row.status_name_en) || clean(row.status_name_th),
      location: [clean(row.station_name), clean(row.district_th), clean(row.province_th)].filter(Boolean).join(", "),
    };
    const previous = vehicles.get(gpsId);
    if (!previous || (vehicle.observedAt ?? "") > (previous.observedAt ?? "")) vehicles.set(gpsId, vehicle);
  }
  if (!vehicles.size) throw new DtcRequestError("/getRealtimeData", "response has no valid GPS identifiers");
  return [...vehicles.values()];
}

async function fetchHistory(month: string, gpsIds: string[]): Promise<VehicleIncident[]> {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = toDateStr(new Date(Date.UTC(year, monthNumber, 0)));
  const yesterday = toDateStr(new Date(Date.now() - 86_400_000));
  const endDay = lastDay < yesterday ? lastDay : yesterday;
  if (endDay < `${month}-01`) return [];
  const rows = await getDtcNoCardReport(gpsIds, `${month}-01 00:00:00`, `${endDay} 23:59:59`);
  if (!Array.isArray(rows)) throw new Error("Missing DTC incident report");
  return rows.flatMap((row) => {
    const gpsId = clean(row.gps_id ?? row["gps_id "]);
    const start = sourceTime(row.time_start ?? row["time_start "]);
    if (!gpsId || !start) return [];
    return [{ gpsId, name: clean(row.truck_name), start, end: sourceTime(row.time_end),
      minutes: number(row.total_time ?? row["total_time "]),
      startLocation: clean(row.start_location_info), endLocation: clean(row.end_location_info) }];
  }).sort((a, b) => b.start.localeCompare(a.start));
}

async function getCache<T>(key: string, maxAge: number, pull: boolean, load: () => Promise<T[]>) {
  const db = prisma.vehicleDataCache;
  let saved = await db.findUnique({ where: { key } });
  if (!saved) {
    try {
      saved = await db.create({ data: { key, nextPullAt: new Date(0) } });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      saved = await db.findUniqueOrThrow({ where: { key } });
    }
  }
  const now = new Date();
  if ((pull || !saved.fetchedAt || +now - +saved.fetchedAt >= maxAge) && saved.nextPullAt <= now) {
    const nextPullAt = new Date(+now + 60_000);
    const lock = await db.updateMany({ where: { key, nextPullAt: { lte: now } }, data: { nextPullAt, pullFailed: false } });
    if (lock.count) {
      try {
        const rows = await load();
        const fetchedAt = new Date();
        saved = await db.update({ where: { key, nextPullAt }, data: { rows: rows as Prisma.InputJsonValue, fetchedAt } });
      } catch (error) {
        const reason = error instanceof DtcRequestError ? error.message
          : error instanceof Prisma.PrismaClientKnownRequestError ? `Prisma ${error.code}`
          : error instanceof Error ? error.name : "UnknownError";
        console.warn("Vehicle data pull failed", key, reason);
        await db.updateMany({ where: { key, nextPullAt }, data: { pullFailed: true } });
        saved = await db.findUniqueOrThrow({ where: { key } });
      }
    }
  }
  // Concurrent visitors can reuse the existing result. Only a cold read waits for the shared pull.
  for (let attempt = 0; !saved.fetchedAt && !saved.pullFailed && attempt < 45; attempt++) {
    await delay(1000);
    saved = await db.findUniqueOrThrow({ where: { key } });
  }
  return { rows: (saved.rows ?? []) as T[], fetchedAt: saved.fetchedAt?.toISOString() ?? null, pullFailed: saved.pullFailed };
}

export function getLiveVehicles(pull = false) {
  return getCache(liveKey, 120_000, pull, fetchLive);
}

export async function readVehicleReport(month: string | null, pull: boolean): Promise<VehicleReport<Vehicle | DltCase>> {
  const previousLive = month ? await prisma.vehicleDataCache.findUnique({ where: { key: liveKey } }) : null;
  const live = previousLive?.fetchedAt ? {
    rows: (previousLive.rows ?? []) as Vehicle[], fetchedAt: previousLive.fetchedAt.toISOString(), pullFailed: previousLive.pullFailed,
  } : await getLiveVehicles(!month && pull);
  const [sites, links] = await Promise.all([
    prisma.site.findMany({ select: { code: true, name: true }, orderBy: { code: "asc" } }),
    prisma.vehicleSite.findMany(),
  ]);
  const validSites = new Set(sites.map(({ code }) => code));
  const assigned = new Map(links.filter(({ siteCode }) => validSites.has(siteCode)).map(({ gpsId, siteCode }) => [gpsId, siteCode]));
  if (!month) return { ...live, sites, rows: live.rows.map((row) => ({ ...row, site: assigned.get(row.gpsId) ?? null })) };

  const [report, saved] = await Promise.all([
    getCache(`history:${month}`, historyAge, pull, () => {
      if (!live.rows.length) throw new Error("Vehicle identifiers unavailable");
      return fetchHistory(month, live.rows.map(({ gpsId }) => gpsId));
    }),
    prisma.vehicleDltAction.findMany({ where: { month }, select: { id: true, status: true, evidence: true } }),
  ]);
  const vehicles = new Map(live.rows.map((vehicle) => [vehicle.gpsId, vehicle]));
  const cases = indexDltReport(report.rows, month);
  const actions = new Map(saved.map(({ id, status }) => [id, status]));
  const rows: VehicleReport<DltCase>["rows"] = [...cases].map(([id, { row, conflict }]) => ({
    ...row, id, site: assigned.get(row.gpsId) ?? null, registration: vehicles.get(row.gpsId)?.registration ?? "",
    source: conflict ? "conflict" : "dlt", status: dltActionStatus(actions.get(id)),
  }));
  for (const { id, status, evidence } of saved) {
    if (cases.has(id)) continue;
    const { siteCode, ...row } = evidence;
    rows.push({ ...row, id, site: siteCode, source: "saved", status: dltActionStatus(status) });
  }
  rows.sort((a, b) => b.start.localeCompare(a.start));
  return { ...report, sites, rows };
}
