import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Temporary diagnostic route: confirms the app can actually reach MongoDB
// through MONGODB_URI, without ever printing the connection string itself.
export async function GET() {
  try {
    const result = await prisma.$runCommandRaw({ ping: 1 });
    const employeeCount = await prisma.employee.count();
    return NextResponse.json({ ok: true, ping: result, employeeCount });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
