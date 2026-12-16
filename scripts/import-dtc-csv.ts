// One-off manual import from a DTC "Driver Summary Trip Report" CSV export
// (used while DTC's live API is too slow to backfill history). Does NOT
// change the GpsDriverSession schema — every required field is resolved
// from data we already have (DriverCardLink, Employee) or skipped.
//
// Usage: npx tsx scripts/import-dtc-csv.ts "D:\path\to\file.csv"
import "dotenv/config";
import fs from "node:fs";
import { prisma } from "../src/lib/prisma";

const HEADER_ROW_INDEX = 4; // 0-based: row 5 in the file is the header

type Row = {
  truckName: string;
  truckLicense: string;
  cardCode: string;
  driverName: string;
  swipeIn: string;
  swipeOut: string;
};

function parseDtcDateTime(s: string): Date | null {
  // "dd/mm/yyyy HH:mm:ss" — this is Bangkok local time, same as every
  // other DTC/TENKO timestamp in this app.
  const m = s.trim().match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, HH, MM, SS] = m;
  return new Date(`${yyyy}-${mm}-${dd}T${HH}:${MM}:${SS}+07:00`);
}

function normalizeName(s: string) {
  return s.toLowerCase().replace(/[^a-z]/g, "");
}

function parseCsv(path: string): Row[] {
  const lines = fs.readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
  return lines.slice(HEADER_ROW_INDEX + 1).map((line) => {
    const c = line.split(",");
    return {
      truckName: c[1],
      truckLicense: c[2],
      cardCode: c[3],
      driverName: c[4],
      swipeIn: c[5],
      swipeOut: c[6],
    };
  });
}

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error('Usage: npx tsx scripts/import-dtc-csv.ts "path/to/file.csv"');
    process.exit(1);
  }

  const rows = parseCsv(path);
  console.log(`Parsed ${rows.length} rows.`);

  const [employees, existingLinks] = await Promise.all([
    prisma.employee.findMany({ select: { id: true, firstName: true, lastName: true, nationalId: true } }),
    prisma.driverCardLink.findMany({ select: { driverCardId: true, driverPersonalCard: true } }),
  ]);
  const employeeByName = new Map(employees.map((e) => [normalizeName(e.firstName + e.lastName), e]));
  const personalCardByCardId = new Map(existingLinks.map((l) => [l.driverCardId, l.driverPersonalCard]));

  // Resolve each distinct Card Code to a driverPersonalCard once.
  const cardIds = [...new Set(rows.map((r) => r.cardCode))];
  const resolved = new Map<string, string>(); // cardCode -> driverPersonalCard
  const newLinks: { cardId: string; employeeId: string; personalCard: string; name: string }[] = [];
  const unmatched: { cardId: string; name: string }[] = [];

  for (const cardId of cardIds) {
    const known = personalCardByCardId.get(cardId);
    if (known) {
      resolved.set(cardId, known);
      continue;
    }
    const sampleRow = rows.find((r) => r.cardCode === cardId)!;
    const emp = employeeByName.get(normalizeName(sampleRow.driverName));
    if (emp?.nationalId) {
      resolved.set(cardId, emp.nationalId);
      newLinks.push({ cardId, employeeId: emp.id, personalCard: emp.nationalId, name: sampleRow.driverName });
    } else {
      unmatched.push({ cardId, name: sampleRow.driverName });
    }
  }

  console.log(`Card codes: ${cardIds.length} total — ${resolved.size - newLinks.length} already linked, ${newLinks.length} newly matched by name, ${unmatched.length} unmatched.`);

  for (const link of newLinks) {
    await prisma.driverCardLink.upsert({
      where: { driverCardId: link.cardId },
      update: { employeeId: link.employeeId, driverPersonalCard: link.personalCard, fullNameRaw: link.name, lastSeenAt: new Date() },
      create: { driverCardId: link.cardId, driverPersonalCard: link.personalCard, employeeId: link.employeeId, fullNameRaw: link.name },
    });
  }
  console.log(`Created/updated ${newLinks.length} driverCardLinks.`);

  if (unmatched.length > 0) {
    console.log("\nUnmatched drivers (no employee name match — sessions for these are skipped):");
    for (const u of unmatched) console.log(` - ${u.cardId}  ${u.name}`);
  }

  let imported = 0;
  let skipped = 0;
  let badDates = 0;
  for (const row of rows) {
    const personalCard = resolved.get(row.cardCode);
    if (!personalCard) { skipped++; continue; }
    const startTime = parseDtcDateTime(row.swipeIn);
    const endTime = parseDtcDateTime(row.swipeOut);
    if (!startTime || !endTime) { badDates++; continue; }

    await prisma.gpsDriverSession.upsert({
      where: { driverCardId_startTime: { driverCardId: row.cardCode, startTime } },
      update: {
        driverPersonalCard: personalCard,
        gpsId: row.truckLicense, // DTC's internal gps_id isn't in this report; nothing in the app reads gpsId today, so the license plate is a safe stand-in.
        truckName: row.truckName,
        truckLicense: row.truckLicense,
        endTime,
        raw: row as object,
      },
      create: {
        driverCardId: row.cardCode,
        driverPersonalCard: personalCard,
        gpsId: row.truckLicense,
        truckName: row.truckName,
        truckLicense: row.truckLicense,
        startTime,
        endTime,
        raw: row as object,
      },
    });
    imported++;
  }

  console.log(`\nImported/updated ${imported} GpsDriverSession rows. Skipped ${skipped} (no driver match), ${badDates} (bad date format).`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
