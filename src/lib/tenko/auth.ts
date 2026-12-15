import { prisma } from "@/lib/prisma";

const TENKO_BASE_URL = process.env.TENKO_BASE_URL ?? "https://tod-smart.com";
const LOGIN_PATH = "/alf/api/users/login";
const PROVIDER = "TENKO";

// Refresh this long before the real expiry so a slow request never lands
// on a token that expires mid-flight. TENKO tokens last ~30 days
// (expires_in is in seconds), so a few minutes of buffer costs nothing.
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

type TenkoLoginResponse = {
  access_token: string;
  token_type: string;
  expires_in: number; // seconds
};

// In-memory cache so a warm serverless instance doesn't hit the DB on
// every single call — the DB row is still the source of truth across
// cold starts / other instances.
let cached: { accessToken: string; expiresAt: number } | null = null;

async function login(): Promise<{ accessToken: string; tokenType: string; expiresAt: Date }> {
  const username = process.env.TENKO_USERNAME;
  const password = process.env.TENKO_PASSWORD;
  if (!username || !password) {
    throw new Error("TENKO_USERNAME / TENKO_PASSWORD are not set");
  }

  const res = await fetch(`${TENKO_BASE_URL}${LOGIN_PATH}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username, password }),
  });

  if (!res.ok) {
    throw new Error(`TENKO login failed: HTTP ${res.status} ${await res.text().catch(() => "")}`);
  }

  const data = (await res.json()) as TenkoLoginResponse;
  const expiresAt = new Date(Date.now() + data.expires_in * 1000);

  await prisma.apiToken.upsert({
    where: { provider: PROVIDER },
    update: { accessToken: data.access_token, tokenType: data.token_type, expiresAt },
    create: { provider: PROVIDER, accessToken: data.access_token, tokenType: data.token_type, expiresAt },
  });

  cached = { accessToken: data.access_token, expiresAt: expiresAt.getTime() };
  return { accessToken: data.access_token, tokenType: data.token_type, expiresAt };
}

function isExpiringSoon(expiresAtMs: number) {
  return Date.now() + REFRESH_BUFFER_MS >= expiresAtMs;
}

// Returns a valid TENKO bearer token, logging in again only when the
// cached one is missing or about to expire.
export async function getTenkoAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cached && !isExpiringSoon(cached.expiresAt)) {
    return cached.accessToken;
  }

  if (!forceRefresh) {
    const stored = await prisma.apiToken.findUnique({ where: { provider: PROVIDER } });
    if (stored && !isExpiringSoon(stored.expiresAt.getTime())) {
      cached = { accessToken: stored.accessToken, expiresAt: stored.expiresAt.getTime() };
      return stored.accessToken;
    }
  }

  const fresh = await login();
  return fresh.accessToken;
}

// Calls the TENKO API with a valid bearer token, and transparently
// retries once with a forced token refresh if the token turns out to
// already be dead server-side (revoked, clock drift, etc.) even though
// our own expiry check said it should still be good.
export async function tenkoFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getTenkoAccessToken();
  const res = await fetch(`${TENKO_BASE_URL}${path}`, {
    ...init,
    headers: { ...init.headers, Accept: "application/json", Authorization: `Bearer ${token}` },
  });

  if (res.status !== 401) return res;

  // Token looked valid on our side but TENKO rejected it — force a real
  // login and retry exactly once. If this also 401s, surface it as-is.
  const refreshed = await getTenkoAccessToken(true);
  return fetch(`${TENKO_BASE_URL}${path}`, {
    ...init,
    headers: { ...init.headers, Accept: "application/json", Authorization: `Bearer ${refreshed}` },
  });
}
