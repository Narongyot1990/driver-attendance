import { createHash } from "node:crypto";
import { Prisma, type VehicleDltAction } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toDateStr } from "@/lib/date";
import { dltActionStatus, type DltActionDetail, type VehicleIncident } from "@/lib/vehicle-monitoring";

export function indexDltReport(rows: VehicleIncident[], month: string) {
  const events = new Map<string, { row: VehicleIncident; conflict: boolean }>();
  for (const row of rows) {
    if (toDateStr(new Date(row.start)).slice(0, 7) !== month) continue;
    const id = createHash("sha256").update(JSON.stringify(["04", row.gpsId, row.start])).digest("hex");
    const existing = events.get(id);
    if (!existing) events.set(id, { row, conflict: false });
    else if (JSON.stringify(existing.row) !== JSON.stringify(row)) existing.conflict = true;
  }
  return events;
}

export function displayDltAction(record: VehicleDltAction | null): DltActionDetail {
  return { status: dltActionStatus(record?.status), revision: record?.revision ?? 0,
    updates: record?.updates.map((update) => ({ ...update, recordedAt: update.recordedAt.toISOString() })) ?? [] };
}

export async function findDltEvidence(month: string, id: string) {
  const snapshot = await prisma.vehicleDataCache.findUnique({ where: { key: `history:${month}` }, select: { rows: true } });
  const event = indexDltReport((snapshot?.rows ?? []) as VehicleIncident[], month).get(id);
  if (!event) return null;
  const [fleet, link] = await Promise.all([
    prisma.vehicleDataCache.findUnique({ where: { key: "live" }, select: { rows: true } }),
    prisma.vehicleSite.findUnique({ where: { gpsId: event.row.gpsId } }),
  ]);
  const vehicle = (fleet?.rows as { gpsId: string; registration: string }[] | null)?.find(({ gpsId }) => gpsId === event.row.gpsId);
  const site = link ? await prisma.site.findUnique({ where: { code: link.siteCode }, select: { code: true } }) : null;
  return { evidence: { ...event.row, registration: vehicle?.registration ?? "", siteCode: site?.code ?? null }, conflict: event.conflict };
}

type Update = Prisma.VehicleDltUpdateCreateInput;

export async function saveDltAction(month: string, id: string, revision: number, update: Update) {
  const db = prisma.vehicleDltAction;
  const existing = await db.findUnique({ where: { id } });
  if (existing && existing.month !== month) return { error: "Case not found.", http: 404 } as const;
  if (existing?.updates.some((entry) => entry.id === update.id)) return { case: displayDltAction(existing) } as const;
  if ((existing?.revision ?? 0) !== revision) return { error: "This case changed. Review the latest update and try again.", http: 409 } as const;
  const source = await findDltEvidence(month, id);
  if (source?.conflict) return { error: "DTC returned conflicting rows for this case. Refresh the report before saving.", http: 409 } as const;
  if (existing) {
    const changed = await db.updateMany({ where: { id, revision }, data: {
      status: update.status, revision: { increment: 1 }, updates: { push: update },
    } });
    const latest = await db.findUniqueOrThrow({ where: { id } });
    if (!changed.count && !latest.updates.some((entry) => entry.id === update.id)) {
      return { error: "This case changed. Review the latest update and try again.", http: 409 } as const;
    }
    return { case: displayDltAction(latest) } as const;
  }
  if (!source) return { error: "This event is missing from the current DLT report. Pull the report and try again.", http: 404 } as const;
  try {
    const saved = await db.create({ data: { id, month, status: update.status, revision: 1, evidence: source.evidence, updates: [update] } });
    return { case: displayDltAction(saved) } as const;
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    const latest = await db.findUniqueOrThrow({ where: { id } });
    if (latest.updates.some((entry) => entry.id === update.id)) return { case: displayDltAction(latest) } as const;
    return { error: "This case changed. Review the latest update and try again.", http: 409 } as const;
  }
}
