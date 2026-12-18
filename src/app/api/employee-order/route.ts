import { readEmployeeOrder, saveEmployeeOrder } from "@/lib/employee-order";
import { prisma } from "@/lib/prisma";

async function validSite(site: string) {
  return (await prisma.site.findUnique({ where: { code: site }, select: { code: true } })) !== null;
}

export async function GET(request: Request) {
  const site = new URL(request.url).searchParams.get("site") ?? "";
  if (!site || !(await validSite(site))) return Response.json({ error: "Unknown CPO." }, { status: 400 });
  const employees = await readEmployeeOrder(site);
  return Response.json({ site, employees }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  // null means the "Unassigned" group (drivers with no CPO yet) — a real
  // group to reorder within, just not one backed by a Site row.
  const siteValue = body?.site;
  const site: string | null | undefined = siteValue === null ? null : typeof siteValue === "string" && siteValue ? siteValue : undefined;
  const employeeIds = Array.isArray(body?.employeeIds) ? body.employeeIds : null;
  if (site === undefined || (site !== null && !(await validSite(site)))) return Response.json({ error: "Unknown CPO." }, { status: 400 });
  if (!employeeIds || employeeIds.length === 0 || employeeIds.length > 2000 || !employeeIds.every((id: unknown) => typeof id === "string" && id.length <= 64)) {
    return Response.json({ error: "Invalid driver list." }, { status: 400 });
  }
  await saveEmployeeOrder(site, employeeIds);
  return Response.json({ ok: true });
}
