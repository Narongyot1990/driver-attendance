import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// Same fix as src/lib/prisma.ts: the Atlas integration's URI has no
// database name in the path, which Mongo rejects outright.
function resolvedDatabaseUrl(): string | undefined {
  const raw = process.env.MONGODB_URI;
  if (!raw) return raw;
  try {
    const url = new URL(raw);
    if (!url.pathname || url.pathname === "/") url.pathname = "/attendance";
    return url.toString();
  } catch {
    return raw;
  }
}

const prisma = new PrismaClient({ datasources: { db: { url: resolvedDatabaseUrl() } } });

// Real employee data (names, national IDs, driver card ids) is NOT
// committed to source control — this repo is public, and those are real
// people's government ID numbers. It lives in prisma/seed-data.local.json
// (gitignored) instead. Copy prisma/seed-data.example.json to that path
// and fill it in, or just add employees from the app's /employees page.
type SeedData = {
  sites: { code: string; name: string }[];
  employees: { id: string; first: string; last: string; nationalId: string; driverCardId: string }[];
};

function loadSeedData(): SeedData {
  const localPath = path.join(__dirname, "seed-data.local.json");
  const examplePath = path.join(__dirname, "seed-data.example.json");
  const file = fs.existsSync(localPath) ? localPath : examplePath;

  if (file === examplePath) {
    console.warn(
      "prisma/seed-data.local.json not found — seeding from the example file instead (no real employees). " +
        "Copy seed-data.example.json to seed-data.local.json and fill it in to seed real data.",
    );
  }

  return JSON.parse(fs.readFileSync(file, "utf8"));
}

async function main() {
  const { sites, employees } = loadSeedData();

  for (const s of sites) {
    await prisma.site.upsert({ where: { code: s.code }, update: { name: s.name }, create: s });
  }

  for (const [i, e] of employees.entries()) {
    if (!e.id || !e.first) continue; // skip the placeholder row in the example file
    const siteCode = sites[i % sites.length]?.code;
    await prisma.employee.upsert({
      where: { id: e.id },
      update: { firstName: e.first, lastName: e.last, nationalId: e.nationalId || null, siteCode },
      create: { id: e.id, firstName: e.first, lastName: e.last, nationalId: e.nationalId || null, siteCode },
    });

    if (e.driverCardId) {
      await prisma.driverCardLink.upsert({
        where: { driverCardId: e.driverCardId },
        update: { employeeId: e.id, driverPersonalCard: e.nationalId, lastSeenAt: new Date() },
        create: { driverCardId: e.driverCardId, driverPersonalCard: e.nationalId, employeeId: e.id },
      });
    }
  }

  console.log(`Seeded ${sites.length} sites and ${employees.length} employees.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
