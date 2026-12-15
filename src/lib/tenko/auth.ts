const TENKO_BASE_URL = (process.env.TENKO_BASE_URL ?? "https://tod-smart.com").replace(/\/+$/, "");
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

type TenkoToken = { accessToken: string; expiresAt: number };

let cached: TenkoToken | undefined;
let pendingLogin: Promise<TenkoToken> | undefined;

async function login(): Promise<TenkoToken> {
  const username = process.env.TENKO_USERNAME;
  const password = process.env.TENKO_PASSWORD;
  if (!username || !password) throw new Error("TENKO login credentials are missing");

  const response = await fetch(`${TENKO_BASE_URL}/alf/api/users/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username, password }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`TENKO login failed: HTTP ${response.status}`);

  const { access_token, expires_in } = await response.json();
  const seconds = Number(expires_in);
  if (typeof access_token !== "string" || !access_token || !Number.isFinite(seconds) || seconds <= 0) {
    throw new Error("TENKO login returned an invalid token");
  }
  return { accessToken: access_token, expiresAt: Date.now() + seconds * 1000 };
}

async function getToken(): Promise<TenkoToken> {
  if (cached && cached.expiresAt > Date.now() + REFRESH_BUFFER_MS) return cached;

  pendingLogin ??= login()
    .then((token) => { cached = token; return token; })
    .finally(() => { pendingLogin = undefined; });
  return pendingLogin;
}

export async function tenkoFetch(path: string, signal: AbortSignal): Promise<Response> {
  const request = (token: TenkoToken) => fetch(`${TENKO_BASE_URL}${path}`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token.accessToken}` },
    cache: "no-store",
    signal,
  });

  const token = await getToken();
  const response = await request(token);
  if (response.status !== 401) return response;

  await response.body?.cancel();
  if (cached === token) cached = undefined;
  return request(await getToken());
}
