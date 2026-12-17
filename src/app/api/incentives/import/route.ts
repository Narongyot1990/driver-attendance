import { createHash, timingSafeEqual } from "node:crypto";
import { importIncentives, IncentiveImportError } from "@/lib/incentive-import";
import { prisma } from "@/lib/prisma";

export const maxDuration = 60;

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
};

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers });
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...headers,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });
}

function authorize(request: Request) {
  const token = process.env.INCENTIVE_IMPORT_TOKEN?.trim();
  if (!token) return json({ ok: false, error: "Incentive import is not configured." }, 503);
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${token}`))) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }
  return null;
}

export async function GET(request: Request) {
  const denied = authorize(request);
  if (denied) return denied;

  try {
    await Promise.all([
      prisma.$runCommandRaw({ listIndexes: "incentive_imports" }),
      prisma.$runCommandRaw({ listIndexes: "incentive_entries" }),
    ]);
    return json({ ok: true, ready: true });
  } catch {
    return json({ ok: false, ready: false, error: "Incentive collections are not ready." }, 503);
  }
}

export async function POST(request: Request) {
  const denied = authorize(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Expected a JSON request." }, 400);
  }

  try {
    const result = await importIncentives(body);
    return json({ ok: true, ...result }, result.duplicate ? 200 : 201);
  } catch (error) {
    if (error instanceof IncentiveImportError) {
      return json({ ok: false, error: error.message, issues: error.issues }, error.status);
    }
    console.error("Incentive publication failed", error instanceof Error ? error.name : "Unknown error");
    return json({ ok: false, error: "Could not publish the incentive register." }, 500);
  }
}
