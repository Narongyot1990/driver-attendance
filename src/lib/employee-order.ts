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
// never collide. site is null for the "Unassigned" group — drivers with
// no CPO yet can still be reordered against each other.
export async function saveEmployeeOrder(site: string | null, employeeIds: string[]): Promise<void> {
  // On MongoDB, siteCode: null only matches a field explicitly set to
  // null — some employees have the field entirely unset instead, which
  // Prisma treats as distinct (isSet: false). "Unassigned" must catch both,
  // or this silently matches zero rows and saves nothing.
  const siteFilter = site === null ? { OR: [{ siteCode: null }, { siteCode: { isSet: false } }] } : { siteCode: site };
  const matches = await prisma.employee.findMany({ where: { id: { in: employeeIds }, ...siteFilter }, select: { id: true } });
  const validIds = new Set(matches.map((m) => m.id));
  const ordered = employeeIds.filter((id) => validIds.has(id));
  await prisma.$transaction(ordered.map((id, index) => prisma.employee.update({ where: { id }, data: { sortIndex: index } })));
}
