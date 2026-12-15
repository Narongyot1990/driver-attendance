"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export type EmployeeRow = { id: string; nationalId: string; name: string; site: string | null };

export async function listEmployees(): Promise<EmployeeRow[]> {
  const rows = await prisma.employee.findMany({ orderBy: { id: "asc" } });
  return rows.map((r) => ({
    id: r.id,
    nationalId: r.nationalId ?? "",
    name: `${r.firstName} ${r.lastName}`.trim(),
    site: r.siteCode,
  }));
}

export async function addEmployeesAction(
  rows: { flsId: string; nationalId: string; name: string; site: string }[],
) {
  for (const row of rows) {
    const [firstName, ...rest] = row.name.trim().split(/\s+/);
    await prisma.employee.upsert({
      where: { id: row.flsId },
      update: { firstName, lastName: rest.join(" "), nationalId: row.nationalId || null, siteCode: row.site },
      create: {
        id: row.flsId,
        firstName: firstName ?? row.name,
        lastName: rest.join(" "),
        nationalId: row.nationalId || null,
        siteCode: row.site,
      },
    });
  }
  revalidatePath("/employees");
  revalidatePath("/");
}

export async function updateEmployeeAction(id: string, patch: { nationalId?: string; name?: string; site?: string }) {
  const data: Record<string, unknown> = {};
  if (patch.nationalId !== undefined) data.nationalId = patch.nationalId || null;
  if (patch.site !== undefined) data.siteCode = patch.site;
  if (patch.name !== undefined) {
    const [firstName, ...rest] = patch.name.trim().split(/\s+/);
    data.firstName = firstName ?? patch.name;
    data.lastName = rest.join(" ");
  }
  await prisma.employee.update({ where: { id }, data });
  revalidatePath("/employees");
  revalidatePath("/");
}

export async function removeEmployeeAction(id: string) {
  await prisma.employee.delete({ where: { id } });
  revalidatePath("/employees");
  revalidatePath("/");
}
