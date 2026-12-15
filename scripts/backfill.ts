// Historical DTC backfill, run locally: no HTTP request/response time limit,
// so this is the right tool for a wide date range (a month, a quarter).
// It calls the exact same DTC sync code as the app — it's
// just not going through the /api/sync route's per-call day cap.
//
// Usage: npx tsx scripts/backfill.ts 2026-12-01 2026-12-15
import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { syncDtcRange } from "../src/lib/sync/dtc";

async function main() {
  const [startDate, endDate = startDate] = process.argv.slice(2);
  if (!startDate) {
    console.error("Usage: npx tsx scripts/backfill.ts <startDate> [endDate]   (YYYY-MM-DD)");
    process.exit(1);
  }

  console.log(`Backfilling ${startDate} to ${endDate}...`);
  console.log("DTC: one call per day, paced ~21s apart to respect its rate limit — this is the slow part, be patient...");
  const dtc = await syncDtcRange(startDate, endDate);
  console.log("DTC done:", dtc);

  console.log("Backfill complete.");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
