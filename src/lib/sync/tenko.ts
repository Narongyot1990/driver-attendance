import { prisma } from "@/lib/prisma";
import { parseBangkok } from "@/lib/date";
import { fetchAlcoholReport } from "@/lib/tenko/reports";

// Pulls TENKO alcohol-check records for [startDate, endDate] (inclusive,
// "YYYY-MM-DD") in one call and upserts them into AlcoholTest, keyed by
// TENKO's own record id so re-running the same range never duplicates rows.
export async function syncTenkoRange(startDate: string, endDate: string = startDate): Promise<{ fetched: number; upserted: number }> {
  const records = await fetchAlcoholReport(startDate, endDate);

  let upserted = 0;
  for (const r of records) {
    const compareScore = r.compare_score === null || r.compare_score === "" ? null : Number(r.compare_score);

    await prisma.alcoholTest.upsert({
      where: { externalId: r.id },
      update: {
        employeeCode: r.employee_code,
        checkinAt: parseBangkok(r.checkin_at),
        alcoholValue: r.alcohol,
        alcState: r.alc_state,
        notePass: r.note_pass,
        compareStatus: r.compare_status,
        compareScore,
        deviceId: r.device_id,
        branchId: r.branch_id,
        raw: r as object,
      },
      create: {
        externalId: r.id,
        employeeCode: r.employee_code,
        checkinAt: parseBangkok(r.checkin_at),
        alcoholValue: r.alcohol,
        alcState: r.alc_state,
        notePass: r.note_pass,
        compareStatus: r.compare_status,
        compareScore,
        deviceId: r.device_id,
        branchId: r.branch_id,
        raw: r as object,
      },
    });
    upserted++;
  }

  await prisma.syncState.upsert({
    where: { source: "TENKO" },
    update: { lastSyncedAt: new Date(), lastCursor: endDate },
    create: { source: "TENKO", lastSyncedAt: new Date(), lastCursor: endDate },
  });

  return { fetched: records.length, upserted };
}
