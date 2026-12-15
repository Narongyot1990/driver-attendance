import { prisma } from "@/lib/prisma";
import { getDriverTransactionReport } from "@/lib/dtc/client";

// Pulls one day of DTC driver-card swipe sessions for every employee we
// have a driver card for, and upserts them into GpsDriverSession.
// Upsert key is (driverCardId, startTime) since DTC doesn't hand back a
// stable row id of its own.
export async function syncDtcDay(date: string): Promise<{ fetched: number; upserted: number }> {
  const links = await prisma.driverCardLink.findMany({ select: { driverCardId: true } });
  const driverCardIds = links.map((l) => l.driverCardId);

  const startPeriod = `${date} 00:00:00`;
  const endPeriod = `${date} 23:59:59`;
  const rows = await getDriverTransactionReport(driverCardIds, startPeriod, endPeriod);

  let upserted = 0;
  for (const r of rows) {
    await prisma.gpsDriverSession.upsert({
      where: { driverCardId_startTime: { driverCardId: r.driver_card_id, startTime: new Date(r.start_time) } },
      update: {
        driverPersonalCard: r.driver_personalcard,
        gpsId: r.gps_id,
        truckName: r.truck_name,
        truckLicense: r.truck_license,
        endTime: new Date(r.end_time),
        raw: r as object,
      },
      create: {
        driverCardId: r.driver_card_id,
        driverPersonalCard: r.driver_personalcard,
        gpsId: r.gps_id,
        truckName: r.truck_name,
        truckLicense: r.truck_license,
        startTime: new Date(r.start_time),
        endTime: new Date(r.end_time),
        raw: r as object,
      },
    });
    upserted++;
  }

  await prisma.syncState.upsert({
    where: { source: "DTC_DRIVER_TXN" },
    update: { lastSyncedAt: new Date(), lastCursor: date },
    create: { source: "DTC_DRIVER_TXN", lastSyncedAt: new Date(), lastCursor: date },
  });

  return { fetched: rows.length, upserted };
}
