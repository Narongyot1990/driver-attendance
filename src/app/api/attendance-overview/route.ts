import { resolveAttendanceMonth } from "@/lib/attendance/month";
import { getAttendanceOverview } from "@/lib/attendance/queries";
import { listSites } from "@/app/sites/actions";

export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const value = params.get("month");
  const month = resolveAttendanceMonth(value);
  if (value !== month.key) return Response.json({ error: "Invalid attendance month." }, { status: 400 });

  const [data, sites] = await Promise.all([getAttendanceOverview(month, params.get("pull") === "1"), listSites()]);
  return Response.json({ ...data, sites: sites.map(({ code, name }) => ({ code, name })) }, { headers: { "Cache-Control": "no-store" } });
}
