import { prisma } from "@/lib/prisma";
import { getDriverTransactionReport } from "@/lib/dtc/client";
import { toDateStr, parseBangkok } from "@/lib/date";

// DTC's getDriverTransactionReport is fine for the whole fleet over ONE
// day, but gets dramatically slower as (days * drivers) grows — 5 drivers
// over 15 days took ~51s, and 29 drivers over 15 days timed out past 90s.
// DTC also rate-limits to roughly 3 requests/min per IP. So instead of one
// wide-range call, this makes one call per day (fast, proven) and paces
// them out to stay well under the rate limit.
const MS_BETWEEN_CALLS = 21_000; // ~3/min with margin

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function* eachDateStr(startDate: string, endDate: string) {
  const d = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  while (d <= end) {
    yield toDateStr(d);
    d.setDate(d.getDate() + 1);
  }
}

// DTC is occasionally just slow/flaky for a single day too, not only wide
// ranges — retry a couple of times with backoff before giving up on a day.
async function fetchDayWithRetry(date: string, driverCardIds: string[], attempts = 3) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await getDriverTransactionReport(driverCardIds, `${date} 00:00:00`, `${date} 23:59:59`);
    } catch (err) {
      if (i === attempts) throw err;
      console.warn(`DTC ${date} attempt ${i}/${attempts} failed, retrying in ${i * 15}s:`, (err as Error).message);
      await sleep(i * 15_000);
    }
  }
  throw new Error("unreachable");
}

async function syncDtcOneDay(date: string, driverCardIds: string[]): Promise<number> {
  const rows = await fetchDayWithRetry(date, driverCardIds);

  for (const r of rows) {
    await prisma.gpsDriverSession.upsert({
      where: { driverCardId_startTime: { driverCardId: r.driver_card_id, startTime: parseBangkok(r.start_time) } },
      update: {
        driverPersonalCard: r.driver_personalcard,
        gpsId: r.gps_id,
        truckName: r.truck_name,
        truckLicense: r.truck_license,
        endTime: parseBangkok(r.end_time),
        raw: r as object,
      },
      create: {
        driverCardId: r.driver_card_id,
        driverPersonalCard: r.driver_personalcard,
        gpsId: r.gps_id,
        truckName: r.truck_name,
        truckLicense: r.truck_license,
        startTime: parseBangkok(r.start_time),
        endTime: parseBangkok(r.end_time),
        raw: r as object,
      },
    });
  }

  return rows.length;
}

// Pulls DTC driver-card swipe sessions for [startDate, endDate] (inclusive,
// "YYYY-MM-DD") for every employee we have a driver card for. One DTC call
// per day, paced ~21s apart — a single day is near-instant, but a full
// month will genuinely take several minutes. Call this from a background
// job or a local script for a historical backfill, not from a page a
// person is waiting on; the live app only ever reads from our own DB.
export async function syncDtcRange(
  startDate: string,
  endDate: string = startDate,
): Promise<{ fetched: number; upserted: number; days: number; failedDates: string[] }> {
  const links = await prisma.driverCardLink.findMany({ select: { driverCardId: true } });
  const driverCardIds = links.map((l) => l.driverCardId);

  let upserted = 0;
  let days = 0;
  const failedDates: string[] = [];
  for (const date of eachDateStr(startDate, endDate)) {
    if (days > 0) await sleep(MS_BETWEEN_CALLS);
    days++;
    try {
      upserted += await syncDtcOneDay(date, driverCardIds);
    } catch (err) {
      console.error(`DTC sync for ${date} failed after retries, skipping:`, (err as Error).message);
      failedDates.push(date);
    }
  }

  await prisma.syncState.upsert({
    where: { source: "DTC_DRIVER_TXN" },
    update: { lastSyncedAt: new Date(), lastCursor: endDate },
    create: { source: "DTC_DRIVER_TXN", lastSyncedAt: new Date(), lastCursor: endDate },
  });

  return { fetched: upserted, upserted, days, failedDates };
}
