import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { AppError } from "./scopepay-core";

const OWNER_COOKIE = "scopepay_owner";
const SESSION_SECONDS = 8 * 60 * 60;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export type OwnerAuthDatabase = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      run(): Promise<unknown>;
    };
  };
};

/** Expect a generated secret, for example 32 random bytes encoded as hex. */
export function ownerTokenConfigured(value: string): boolean {
  return /^[A-Za-z0-9_-]{43,256}$/.test(value);
}

/** Compare fixed-length digests so the configured token is not compared directly. */
export function validOwnerToken(candidate: unknown, configured: string): boolean {
  if (
    !ownerTokenConfigured(configured) ||
    typeof candidate !== "string" ||
    candidate.length > 256
  ) {
    return false;
  }
  const supplied = createHash("sha256").update(candidate).digest();
  const expected = createHash("sha256").update(configured).digest();
  return timingSafeEqual(supplied, expected);
}

function signature(payload: string, origin: string, key: string): string {
  return createHmac("sha256", key)
    .update(`scopepay-owner-session-v1\n${origin}\n${payload}`)
    .digest("base64url");
}

function cookieOptions(request: Request, maxAge: number): string {
  return `Path=/api/setup; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}

export function createOwnerCookie(
  request: Request,
  key: string,
  now = Date.now(),
): string {
  if (!ownerTokenConfigured(key)) {
    throw new AppError(503, "Owner access is not configured for this deployment.");
  }
  const expires = Math.floor(now / 1000) + SESSION_SECONDS;
  const payload = `v1.${expires}.${randomBytes(32).toString("hex")}`;
  const signed = signature(payload, new URL(request.url).origin, key);
  return `${OWNER_COOKIE}=${payload}.${signed}; ${cookieOptions(request, SESSION_SECONDS)}`;
}

export function clearOwnerCookie(request: Request): string {
  return `${OWNER_COOKIE}=; ${cookieOptions(request, 0)}`;
}

/** Only a signed owner cookie grants access. External identity headers are ignored. */
export function hasOwnerSession(
  request: Request,
  key: string,
  now = Date.now(),
): boolean {
  if (!ownerTokenConfigured(key)) return false;
  const cookies = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${OWNER_COOKIE}=`));
  if (cookies.length !== 1) return false;
  const candidate = cookies[0].slice(OWNER_COOKIE.length + 1);
  const match = /^v1\.(\d{10})\.([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/.exec(candidate);
  if (!match) return false;
  const expires = Number(match[1]);
  const seconds = Math.floor(now / 1000);
  if (expires <= seconds || expires > seconds + SESSION_SECONDS + 60) return false;
  const payload = `v1.${match[1]}.${match[2]}`;
  const expected = Buffer.from(signature(payload, new URL(request.url).origin, key), "base64url");
  const supplied = Buffer.from(match[3], "base64url");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function requireOwnerSession(request: Request, key: string): void {
  if (!hasOwnerSession(request, key)) {
    throw new AppError(403, "Unlock owner setup to manage Stripe onboarding.");
  }
}

/** Durable counters prevent a fresh serverless instance from resetting the limit. */
export async function consumeOwnerLoginAttempt(
  request: Request,
  database: OwnerAuthDatabase,
  signingKey: string,
  now = Date.now(),
): Promise<void> {
  const window = Math.floor(now / ATTEMPT_WINDOW_MS);
  const expires = (window + 1) * ATTEMPT_WINDOW_MS;
  const increment = async (key: string) => {
    const row = await database
      .prepare(
        "INSERT INTO scopepay_auth_limits (key, attempts, expires_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = scopepay_auth_limits.attempts + 1 RETURNING attempts",
      )
      .bind(key, expires)
      .first<{ attempts: number }>();
    if (!row || !Number.isSafeInteger(Number(row.attempts))) {
      throw new AppError(503, "Owner sign-in is unavailable. Please try again shortly.");
    }
    return Number(row.attempts);
  };
  const globalAttempts = await increment(`owner-login:global:${window}`);
  if (globalAttempts === 1) {
    await database
      .prepare("DELETE FROM scopepay_auth_limits WHERE expires_at < ?")
      .bind(now - 24 * 60 * 60 * 1000)
      .run();
  }
  if (globalAttempts > 100) {
    throw new AppError(429, "Too many owner sign-in attempts. Try again in 15 minutes.");
  }
  const forwarded =
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const address = /^[A-Za-z0-9.:_-]{1,128}$/.test(forwarded) ? forwarded : "unknown";
  // The independent global limit remains effective even if IP headers are spoofed.
  const client = createHmac("sha256", signingKey).update(address).digest("hex");
  const attempts = await increment(`owner-login:client:${window}:${client}`);
  if (attempts > 10) {
    throw new AppError(429, "Too many owner sign-in attempts. Try again in 15 minutes.");
  }
}
