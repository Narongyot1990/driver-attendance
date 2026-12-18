import { resolveAttendanceMonth } from "@/lib/attendance/month";
import { readReconciliationWorkbook } from "@/lib/reconciliation-export";

export const maxDuration = 60;

export async function GET(request: Request) {
  const period = new URL(request.url).searchParams.get("month");
  const month = resolveAttendanceMonth(period);
  const headers = { "Cache-Control": "no-store" };
  if (period !== null && period !== month.key) {
    return Response.json({ error: "Invalid report month." }, { status: 400, headers });
  }
  return Response.json(await readReconciliationWorkbook(month), { headers });
}
