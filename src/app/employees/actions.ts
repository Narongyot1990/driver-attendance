"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { todayBangkok } from "@/lib/date";

export type EmployeeRow = { id: string; nationalId: string; name: string; site: string | null; active: boolean; resignationDate: string | null };

// Lists every driver, active or not — this master-data page is where
// Operations retires someone without deleting their history. Every other
// read (Attendance, Shift Planner, Daily Monitoring, Driver order) already
// filters active:true, so marking someone inactive here is what takes
// them out of day-to-day views without touching a single past record.
// Attendance Overview is the one exception: it includes a driver for any
// month up to and including their resignation month, so past history still
// shows their real data instead of them just vanishing.
export async function listEmployees(): Promise<EmployeeRow[]> {
  const rows = await prisma.employee.findMany({ orderBy: { id: "asc" } });
  return rows.map((r) => ({
    id: r.id,
    nationalId: r.nationalId ?? "",
    name: `${r.firstName} ${r.lastName}`.trim(),
    site: r.siteCode,
    active: r.active,
    resignationDate: r.resignationDate,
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

export async function updateEmployeeAction(id: string, patch: { nationalId?: string; name?: string; site?: string; active?: boolean; resignationDate?: string | null }) {
  const data: Record<string, unknown> = {};
  if (patch.nationalId !== undefined) data.nationalId = patch.nationalId || null;
  if (patch.site !== undefined) data.siteCode = patch.site;
  if (patch.active !== undefined) data.active = patch.active;
  if (patch.resignationDate !== undefined) {
    const value = patch.resignationDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.resignationDate) ? patch.resignationDate : null;
    data.resignationDate = value;
    // Employment status follows the resignation date: a future date means
    // still employed today (notice given ahead of time), a past or
    // today's date means gone from every forward-looking view.
    data.active = !value || value > todayBangkok();
  }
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
