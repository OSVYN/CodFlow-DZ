import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { UserRecord } from "../shared/types";
import type { AppEnv } from "./env";
import { secrets } from "./env";
import { randomToken, sha256Hex, hmacHex, pbkdf2Hash, verifyPassword, bytesToBase64 } from "./crypto";

export const SESSION_COOKIE = "cdf_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

export function clientIp(c: Context<AppEnv>): string {
  return (
    c.req.header("cf-connecting-ip") ??
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    "0.0.0.0"
  );
}

export async function hashClientIp(c: Context<AppEnv>): Promise<string> {
  const { signingSecret } = secrets(c.env, new URL(c.req.url).hostname);
  return (await hmacHex(signingSecret, clientIp(c))).slice(0, 32);
}

export async function hashPassword(password: string): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2Hash(password, salt, PBKDF2_ITERATIONS);
  return { hash, salt: bytesToBase64(salt), iterations: PBKDF2_ITERATIONS };
}

export async function checkPassword(
  password: string,
  row: { password_hash: string; password_salt: string; iterations: number },
): Promise<boolean> {
  return verifyPassword(password, row.password_salt, row.iterations, row.password_hash);
}

export async function createSession(
  c: Context<AppEnv>,
  userId: string,
): Promise<{ token: string; csrf: string }> {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const id = await sha256Hex(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_MS);
  await c.env.DB.prepare(
    "INSERT INTO sessions (id, user_id, csrf_token, ip_hash, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, userId, csrf, await hashClientIp(c), now.toISOString(), now.toISOString(), expires.toISOString())
    .run();
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure,
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return { token, csrf };
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const id = await sha256Hex(token);
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

type SessionRow = {
  id: string;
  user_id: string;
  csrf_token: string;
  expires_at: string;
  last_seen_at: string;
};

export async function loadSession(c: Context<AppEnv>): Promise<{ user: UserRecord; sessionId: string; csrf: string } | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const id = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT s.id, s.user_id, s.csrf_token, s.expires_at, s.last_seen_at, u.email, u.created_at AS user_created_at
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
  )
    .bind(id)
    .first<SessionRow & { email: string; user_created_at: string }>();
  if (!row) return null;
  if (Date.parse(row.expires_at) < Date.now()) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return null;
  }
  if (Date.now() - Date.parse(row.last_seen_at) > 60 * 60 * 1000) {
    await c.env.DB.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), id)
      .run();
  }
  return {
    user: { id: row.user_id, email: row.email, createdAt: row.user_created_at },
    sessionId: row.id,
    csrf: row.csrf_token,
  };
}

/** Requires a session on the current request; returns 401 through the context otherwise. */
export async function requireUser(c: Context<AppEnv>): Promise<UserRecord | null> {
  const session = await loadSession(c);
  if (!session) return null;
  c.set("user", session.user);
  c.set("sessionId", session.sessionId);
  c.set("csrfToken", session.csrf);
  return session.user;
}

export async function requireCsrf(c: Context<AppEnv>): Promise<boolean> {
  if (["GET", "HEAD", "OPTIONS"].includes(c.req.method)) return true;
  const header = c.req.header("x-csrf-token") ?? "";
  const expected = c.get("csrfToken") ?? "";
  return header !== "" && header === expected;
}

/** Decoded bytes of the dev/prod encryption key, for AES helpers. */
export function encryptionKey(c: Context<AppEnv>): string {
  return secrets(c.env, new URL(c.req.url).hostname).encryptionKeyB64;
}
