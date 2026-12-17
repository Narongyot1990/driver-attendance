import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Check connectivity through the same Prisma client as the app.
export async function GET() {
  try {
    const result = await prisma.$runCommandRaw({ ping: 1 });
    const employeeCount = await prisma.employee.count();
    return NextResponse.json({ ok: true, ping: result, employeeCount });
  } catch (err) {
    console.error("Database check failed", err instanceof Error ? err.name : "UnknownError");
    return NextResponse.json(
      { ok: false, error: "Database unavailable." },
      { status: 500 },
    );
  }
}
