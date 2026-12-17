import { prisma } from "@/lib/prisma";
import { readVehicleReport } from "@/lib/vehicle-monitoring-data";
import { toDateStr } from "@/lib/date";

export const maxDuration = 60;
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const month = params.get("month");
  const currentMonth = toDateStr(new Date()).slice(0, 7);
  if (month !== null && (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || month > currentMonth)) {
    return Response.json({ error: "Invalid month." }, { status: 400, headers });
  }
  try {
    return Response.json(await readVehicleReport(month, params.get("pull") === "1"), { headers });
  } catch (error) {
    console.error("Vehicle monitoring unavailable", error instanceof Error ? error.name : "UnknownError");
    return Response.json({ error: "Vehicle data is unavailable." }, { status: 503, headers });
  }
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const { gpsId, site } = body ?? {};
  if (typeof gpsId !== "string" || !gpsId.trim() || gpsId.length > 64 || (site !== null && (typeof site !== "string" || !site))) {
    return Response.json({ error: "Invalid vehicle or CPO." }, { status: 400, headers });
  }
  const [fleet, assignedSite] = await Promise.all([
    prisma.vehicleDataCache.findUnique({ where: { key: "live" }, select: { rows: true } }),
    site === null ? null : prisma.site.findUnique({ where: { code: site }, select: { code: true } }),
  ]);
  const rows = fleet?.rows;
  if (!Array.isArray(rows) || !rows.some((row) => row && typeof row === "object" && !Array.isArray(row) && row.gpsId === gpsId)) {
    return Response.json({ error: "Vehicle is missing from the current fleet." }, { status: 404, headers });
  }
  if (site !== null && !assignedSite) return Response.json({ error: "CPO not found." }, { status: 404, headers });
  if (site === null) await prisma.vehicleSite.deleteMany({ where: { gpsId } });
  else await prisma.vehicleSite.upsert({ where: { gpsId }, create: { gpsId, siteCode: site }, update: { siteCode: site } });
  return Response.json({ gpsId, site }, { headers });
}
