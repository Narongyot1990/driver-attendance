"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export async function listSites() {
  return prisma.site.findMany({ orderBy: { code: "asc" } });
}

export async function addSiteAction(code: string, name: string) {
  await prisma.site.upsert({
    where: { code },
    update: { name },
    create: { code, name },
  });
  revalidatePath("/sites");
  revalidatePath("/");
  revalidatePath("/employees");
}

export async function updateSiteAction(code: string, name: string) {
  await prisma.site.update({ where: { code }, data: { name } });
  revalidatePath("/sites");
}

export async function removeSiteAction(code: string) {
  await prisma.site.delete({ where: { code } });
  revalidatePath("/sites");
  revalidatePath("/");
  revalidatePath("/employees");
}
