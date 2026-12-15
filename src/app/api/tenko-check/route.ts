import { NextResponse } from "next/server";
import { fetchAlcoholReport } from "@/lib/tenko/reports";
import { todayBangkok } from "@/lib/date";

// Temporary diagnostic: confirms TENKO login + report fetch actually works
// in production, surfacing the real error instead of the UI's generic
// "temporarily unavailable" fallback. Remove once TENKO access is confirmed.
export async function GET() {
  try {
    const today = todayBangkok();
    const records = await fetchAlcoholReport(today, today);
    return NextResponse.json({ ok: true, today, count: records.length });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? `${err.name}: ${err.message}` : String(err) },
      { status: 500 },
    );
  }
}
