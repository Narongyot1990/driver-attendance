import { PrismaClient } from "@prisma/client";

// The MongoDB Atlas integration's connection string has no database name
// in the path (just "/" before the query string), and Mongo refuses an
// empty db name. Default it to "attendance" when the URI doesn't specify
// one, instead of requiring everyone to hand-edit the integration's URI.
function resolvedDatabaseUrl(): string | undefined {
  const raw = process.env.FLS_MONGODB_URI ||
    (process.env.VERCEL_ENV === "preview" ? process.env.MONGODB_URI : undefined);
  if (!raw) return raw;

  try {
    const url = new URL(raw);
    if (!url.pathname || url.pathname === "/") {
      url.pathname = "/attendance";
    }
    return url.toString();
  } catch {
    return raw;
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ datasources: { db: { url: resolvedDatabaseUrl() } } });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
