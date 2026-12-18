import { prisma } from "@/lib/prisma";
import { getDriverMonthAttendance } from "@/lib/attendance/queries";
import { resolveAttendanceMonth } from "@/lib/attendance/month";
import { buildDriverAttendanceView } from "@/lib/attendance/driver-view-data";

export const maxDuration = 60;

async function loadDriver(id: string, month: ReturnType<typeof resolveAttendanceMonth>, pull: boolean) {
  const employee = await prisma.employee.findUnique({
    where: { id },
    select: { firstName: true, lastName: true, nationalId: true, siteCode: true, resignationDate: true },
  });
  if (!employee) return null;
  const data = await getDriverMonthAttendance(id, employee.nationalId, month, employee.siteCode, pull);
  return buildDriverAttendanceView(month, employee, data);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const month = resolveAttendanceMonth(params.get("month"));
  if (!id || month.key !== params.get("month")) return Response.json({ error: "Invalid driver or month." }, { status: 400 });
  const data = await loadDriver(id, month, params.get("pull") === "1");
  if (!data) return Response.json({ error: "Driver not found." }, { status: 404 });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
