"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isShiftType, type ShiftType } from "@/lib/attendance/shift";

const workDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export type SavedShiftConfirmation = {
  effectiveShift: ShiftType;
  revision: number;
  history: { shift: ShiftType; reason: string; operator: string; recordedAt: string }[];
};

function display(saved: { effectiveShift: string; revision: number; history: { shift: string; reason: string; operator: string; recordedAt: Date }[] }): SavedShiftConfirmation {
  return {
    effectiveShift: isShiftType(saved.effectiveShift) ? saved.effectiveShift : "UNKNOWN",
    revision: saved.revision,
    history: saved.history.map((entry) => ({
      shift: isShiftType(entry.shift) ? entry.shift : "UNKNOWN",
      reason: entry.reason,
      operator: entry.operator,
      recordedAt: entry.recordedAt.toISOString(),
    })),
  };
}

// Confirm or correct a driver's inferred Day/Night/Unknown shift label for
// one work date. Per the Shift Detection Logic spec this never touches
// timestamps, the work date or attendance/OT figures — it only changes
// which label is "effective", with the original inference and every past
// correction kept in an append-only history.
export async function saveShiftConfirmation(form: FormData): Promise<{ action: SavedShiftConfirmation } | { error: string }> {
  const employeeId = String(form.get("employeeId") ?? "").trim();
  const date = String(form.get("date") ?? "");
  const inferredShift = String(form.get("inferredShift") ?? "");
  const shift = String(form.get("shift") ?? "");
  const operator = String(form.get("operator") ?? "").trim();
  const reason = String(form.get("reason") ?? "").trim();
  const revision = String(form.get("revision") ?? "0");

  if (!employeeId || !workDatePattern.test(date) || !isShiftType(inferredShift) || !isShiftType(shift) || !/^\d{1,8}$/.test(revision)) {
    return { error: "Check the shift form and try again." };
  }
  if (!operator || operator.length > 100) return { error: "Enter your name to save this correction." };
  if (!reason || reason.length > 500) return { error: "Enter a reason for this correction." };

  const id = `${employeeId}_${date}`;
  const recordedAt = new Date();
  const history = { shift, reason, operator, recordedAt };

  try {
    const existing = await prisma.shiftConfirmation.findUnique({ where: { id } });
    const conflict = { error: "This record changed. Reload the page and try again." };
    if (existing) {
      if (existing.revision !== Number(revision)) return conflict;
      const result = await prisma.shiftConfirmation.updateMany({
        where: { id, revision: Number(revision) },
        data: { effectiveShift: shift, revision: { increment: 1 }, history: { push: history } },
      });
      if (result.count !== 1) return conflict;
      return { action: display(await prisma.shiftConfirmation.findUniqueOrThrow({ where: { id } })) };
    }
    if (revision !== "0") return conflict;
    const saved = await prisma.shiftConfirmation.create({
      data: { id, employeeId, date, inferredShift, effectiveShift: shift, history: [history] },
    });
    return { action: display(saved) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "Someone already saved a correction for this date. Reload and try again." };
    }
    console.error("Could not save shift confirmation", error instanceof Error ? error.name : "Unknown error");
    return { error: "Unable to save this correction. Your form values are still available." };
  }
}
