import { prisma } from "@/lib/prisma";

export type OrderedEmployee = { id: string; name: string };

export async function readEmployeeOrder(site: string): Promise<OrderedEmployee[]> {
  const employees = await prisma.employee.findMany({
    where: { active: true, siteCode: site },
    orderBy: [{ sortIndex: "asc" }, { id: "asc" }],
    select: { id: true, firstName: true, lastName: true },
  });
  return employees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`.trim() }));
}

// Scoped to one CPO at a time: sortIndex is a single global field per
// employee, but it is only ever compared against other employees in the
// same siteCode, so two different sites reusing the same index values
// never collide.
export async function saveEmployeeOrder(site: string, employeeIds: string[]): Promise<void> {
  const matches = await prisma.employee.findMany({ where: { id: { in: employeeIds }, siteCode: site }, select: { id: true } });
  const validIds = new Set(matches.map((m) => m.id));
  const ordered = employeeIds.filter((id) => validIds.has(id));
  await prisma.$transaction(ordered.map((id, index) => prisma.employee.update({ where: { id }, data: { sortIndex: index } })));
}
