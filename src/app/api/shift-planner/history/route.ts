import { readRecentShiftPlanChanges } from "@/lib/shift-planner-data";

export async function GET(request: Request) {
  const limitParam = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 200 ? limitParam : 50;
  const changes = await readRecentShiftPlanChanges(limit);
  return Response.json({ changes }, { headers: { "Cache-Control": "no-store" } });
}
