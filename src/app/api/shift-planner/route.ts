import { readShiftPlanMonth, saveShiftPlanCells, type ShiftPlanCellInput } from "@/lib/shift-planner-data";
import { isShiftPlanCode, resolvePlannerMonth } from "@/lib/shift-planner";
import { todayBangkok } from "@/lib/date";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const month = resolvePlannerMonth(params.get("month"), todayBangkok().slice(0, 7));
  const data = await readShiftPlanMonth(month);
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const operator = typeof body?.operator === "string" ? body.operator.trim().slice(0, 100) : "";
  const cells = Array.isArray(body?.cells) ? body.cells : null;
  if (!operator) return Response.json({ error: "Enter your name before saving." }, { status: 400 });
  if (!cells || cells.length === 0 || cells.length > 2000) {
    return Response.json({ error: "Invalid selection." }, { status: 400 });
  }

  const parsed: ShiftPlanCellInput[] = [];
  for (const cell of cells) {
    const employeeId = typeof cell?.employeeId === "string" ? cell.employeeId : null;
    const date = typeof cell?.date === "string" ? cell.date : null;
    const code = cell?.code === null ? null : isShiftPlanCode(cell?.code) ? cell.code : undefined;
    if (!employeeId || !date || !datePattern.test(date) || code === undefined) {
      return Response.json({ error: "Invalid cell in selection." }, { status: 400 });
    }
    parsed.push({ employeeId, date, code });
  }

  await saveShiftPlanCells(parsed, operator);
  return Response.json({ ok: true });
}
