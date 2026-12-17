import { prisma } from "@/lib/prisma";
import { displayDltAction, saveDltAction } from "@/lib/vehicle-dlt-actions";
import { dltActionStatuses, incidentActions } from "@/lib/vehicle-monitoring";

const headers = { "Cache-Control": "no-store" };
const validId = (id: unknown): id is string => typeof id === "string" && /^[\da-f]{64}$/.test(id);
const validMonth = (month: unknown): month is string => typeof month === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(month);
const failed = (error: string, status: number) => Response.json({ error }, { headers, status });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (!validId(id)) return failed("Invalid case.", 400);
  const record = await prisma.vehicleDltAction.findUnique({ where: { id } });
  return Response.json(displayDltAction(record), { headers });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { id, month, revision, entryId, status, action } = body ?? {};
  const operator = typeof body?.operator === "string" ? body.operator.trim() : "";
  const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
  if (!validId(id) || !validMonth(month) || !Number.isSafeInteger(revision) || revision < 0 ||
    typeof entryId !== "string" || !/^[\da-f-]{36}$/i.test(entryId) || !dltActionStatuses.some((value) => value === status) ||
    !incidentActions.some((value) => value === action) || !operator || operator.length > 100 || notes.length > 2000 ||
    ((status === "Resolved" || action === "Other") && !notes)) {
    return failed("Enter your name, select an action and include notes when resolving a case or choosing Other.", 400);
  }
  try {
    const result = await saveDltAction(month, id, revision, { id: entryId, status, action, operator, notes, recordedAt: new Date() });
    return "case" in result ? Response.json(result.case, { headers }) : failed(result.error, result.http);
  } catch (error) {
    console.error("DLT action save failed", error instanceof Error ? error.name : "UnknownError");
    return failed("Could not save the update.", 503);
  }
}
