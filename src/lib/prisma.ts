import { PrismaClient } from "@prisma/client";

// One PrismaClient per process in dev (Next.js hot-reloads modules, so
// without this you'd open a new MongoDB connection pool on every edit).
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
