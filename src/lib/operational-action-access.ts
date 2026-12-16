import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";

const cookieName = "__Host-attendance-oac";
const lifetimeSeconds = 8 * 60 * 60;

function accessPassword() {
  const value = process.env.OAC_ACCESS_PASSWORD?.trim();
  return value && value.length >= 24 ? value : null;
}

function signature(secret: string, value: string) {
  return createHmac("sha256", secret).update("attendance:oac:" + value).digest("hex");
}

function validSession(secret: string, token: string) {
  const match = /^(\d{10,12})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
  if (!match || Number(match[1]) <= Math.floor(Date.now() / 1000)) return false;
  const expected = signature(secret, match[1] + "." + match[2]);
  return timingSafeEqual(Buffer.from(match[3], "hex"), Buffer.from(expected, "hex"));
}

export async function getOperationalActionAccess() {
  if (process.env.NODE_ENV === "development") {
    const host = (await headers()).get("host") ?? "";
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return "local";
  }
  const secret = accessPassword();
  if (!secret) return "unconfigured";
  const session = (await cookies()).get(cookieName)?.value;
  return session && validSession(secret, session) ? "signed-in" : "locked";
}

export async function startOperationalActionSession(input: string) {
  const secret = accessPassword();
  if (!secret || input.length > 256) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(secret), digest(input))) return false;

  const expiresAt = Math.floor(Date.now() / 1000) + lifetimeSeconds;
  const body = expiresAt + "." + randomBytes(16).toString("hex");
  (await cookies()).set(cookieName, body + "." + signature(secret, body), {
    secure: true, httpOnly: true, sameSite: "strict", path: "/", maxAge: lifetimeSeconds,
  });
  return true;
}

export async function endOperationalActionSession() {
  (await cookies()).set(cookieName, "", {
    secure: true, httpOnly: true, sameSite: "strict", path: "/", maxAge: 0,
  });
}
