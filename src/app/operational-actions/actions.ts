"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { todayBangkok } from "@/lib/date";
import { actionOutcomes, actionOwners, actionStatuses, initialActionStatus, reviewActionStatus } from "@/lib/operational-actions";
import { displaySavedAction, readTenkoActionRows, validActionDate } from "@/lib/operational-actions-data";
import { resolveAttendanceMonth } from "@/lib/attendance/month";
import { endOperationalActionSession, getOperationalActionAccess, startOperationalActionSession } from "@/lib/operational-action-access";

export async function unlockOperationalActions(_previous: string, form: FormData) {
  if (!await startOperationalActionSession(String(form.get("password") ?? ""))) {
    return "The access password is incorrect.";
  }
  const month = resolveAttendanceMonth(form.get("month"));
  redirect(`/operational-actions?month=${month.key}`);
}

export async function lockOperationalActions() {
  await endOperationalActionSession();
  redirect("/operational-actions");
}

export async function saveOperationalAction(form: FormData) {
  const access = await getOperationalActionAccess();
  if (access !== "local" && access !== "signed-in") {
    return { error: "Unlock the Action Centre before saving. Your form values are still available." };
  }

  const id = String(form.get("id") ?? "");
  const date = String(form.get("date") ?? "");
  const revision = String(form.get("revision") ?? "");
  const definition = actionStatuses.find((value) => value.id === form.get("status"));
  const returningToReview = definition?.id === reviewActionStatus.id;
  const owner = returningToReview ? "Unassigned" : actionOwners.find((value) => value === form.get("owner"));
  const operator = String(form.get("operator") ?? "").trim();
  const notes = String(form.get("notes") ?? "").trim();
  const outcome = returningToReview ? "" : String(form.get("outcome") ?? "");
  if (!/^\d{1,16}$/.test(id) || !validActionDate(date) || !/^\d{1,8}$/.test(revision) ||
    !definition || !owner || !operator || operator.length > 100 || notes.length > 2000 ||
    (outcome && !actionOutcomes.some((value) => value === outcome))) return { error: "Check the action form and enter your name." };
  const status = definition.id;
  if (definition.closesCase && (!outcome || !notes)) return { error: "Enter the investigation result and corrective-action notes to close the case." };
  if (status === initialActionStatus && owner === "Unassigned" && !notes && !outcome && revision === "0") {
    return { error: "Assign an owner, update the status or enter a note to open this case." };
  }

  const recordedAt = new Date();
  const history = { status, owner, operator, notes, outcome, recordedAt };
  try {
    const existing = await prisma.operationalAction.findUnique({ where: { id } });
    const conflict = { error: "This case changed. Reload the page and try again." };
    if (existing) {
      if (existing.revision !== Number(revision)) return conflict;
      const result = await prisma.operationalAction.updateMany({
        where: { id, revision: Number(revision) },
        data: {
          status, owner,
          resolvedOn: definition.closesCase ? existing.resolvedOn ?? todayBangkok() : null,
          revision: { increment: 1 },
          history: { push: history },
        },
      });
      if (result.count !== 1) return conflict;
      const saved = await prisma.operationalAction.findUniqueOrThrow({ where: { id } });
      return { action: displaySavedAction(saved) };
    }
    if (revision !== "0") return conflict;
    if (returningToReview) return { error: "Open a case before returning it to review." };
    const [source] = await readTenkoActionRows(date, date, id);
    if (!source) return { error: "The TENKO record is unavailable. Reload the reporting date and try again." };
    const saved = await prisma.operationalAction.create({ data: {
      id, employeeCode: source.employeeCode, employeeName: source.employeeName, siteCode: source.siteCode,
      reportDate: date, testAt: new Date(source.testAt), alcoholValue: source.alcoholValue, alcoholState: source.alcoholState,
      status, owner, resolvedOn: definition.closesCase ? todayBangkok() : null, history: [history],
    } });
    return { action: displaySavedAction(saved) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "Someone already opened this case. Reload the page and try again." };
    }
    console.error("Could not save operational action", error instanceof Error ? error.name : "Unknown error");
    return { error: "Unable to save this action. Your form values are still available." };
  }
}
