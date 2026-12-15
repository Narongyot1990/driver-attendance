import { prisma } from "@/lib/prisma";
import { fetchAlcoholReport } from "@/lib/tenko/reports";

// Pulls one day of TENKO alcohol-check records and upserts them into
// AlcoholTest, keyed by TENKO's own record id so re-running a date never
// duplicates rows.
export async function syncTenkoDay(date: string): Promise<{ fetched: number; upserted: number }> {
  const records = await fetchAlcoholReport(date);

  let upserted = 0;
  for (const r of records) {
    const compareScore = r.compare_score === null || r.compare_score === "" ? null : Number(r.compare_score);

    await prisma.alcoholTest.upsert({
      where: { externalId: r.id },
      update: {
        employeeCode: r.employee_code,
        checkinAt: new Date(r.checkin_at),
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
        checkinAt: new Date(r.checkin_at),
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
    update: { lastSyncedAt: new Date(), lastCursor: date },
    create: { source: "TENKO", lastSyncedAt: new Date(), lastCursor: date },
  });

  return { fetched: records.length, upserted };
}
