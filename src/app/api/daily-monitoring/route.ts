import { readDailyMonitoring } from "@/lib/attendance/daily-monitoring";
import { resolveAttendanceDate } from "@/lib/attendance/month";
import { todayBangkok } from "@/lib/date";

export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const today = todayBangkok();
  const value = params.get("date");
  const date = value === null ? today : resolveAttendanceDate(value, today);
  if (date === null) return Response.json({ error: "Invalid date." }, { status: 400 });
  const data = await readDailyMonitoring(date, params.get("pull") === "1");
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
