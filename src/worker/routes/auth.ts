import { Hono } from "hono";
import { loginSchema, signupSchema } from "../../shared/validation";
import type { AppEnv } from "../env";
import { secrets } from "../env";
import { checkPassword, createSession, destroySession, hashClientIp, hashPassword, loadSession } from "../auth";
import { listShopsForUser, hitRateLimit, toShopRecord } from "../db";
import { randomToken } from "../crypto";

export const authRoutes = new Hono<AppEnv>();

authRoutes.get("/me", async (c) => {
  const session = await loadSession(c);
  if (!session) return c.json({ user: null }, 401);
  const shops = (await listShopsForUser(c.env.DB, session.user.id)).map(toShopRecord);
  return c.json({
    user: { email: session.user.email },
    csrf: session.csrf,
    shop: shops[0] ?? null,
    shops,
  });
});

authRoutes.post("/signup", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Enter a valid email and a password of 8 characters or more" }, 400);

  const { signingSecret } = secrets(c.env, new URL(c.req.url).hostname);
  const limit = await hitRateLimit(c.env.DB, signingSecret, "signup", await hashClientIp(c), 10, 3600);
  if (!limit.allowed) return c.json({ error: "Too many attempts. Try again later." }, 429);

  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(parsed.data.email)
    .first<{ id: string }>();
  if (existing) return c.json({ error: "An account with this email already exists" }, 409);

  const id = randomToken(16);
  const pwd = await hashPassword(parsed.data.password);
  const now = new Date().toISOString();
  try {
    await c.env.DB.prepare(
      "INSERT INTO users (id, email, password_hash, password_salt, iterations, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, parsed.data.email, pwd.hash, pwd.salt, pwd.iterations, now)
      .run();
  } catch {
    return c.json({ error: "An account with this email already exists" }, 409);
  }
  const session = await createSession(c, id);
  return c.json({ user: { email: parsed.data.email }, csrf: session.csrf, shop: null, shops: [] }, 201);
});

authRoutes.post("/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid email or password" }, 400);

  const { signingSecret } = secrets(c.env, new URL(c.req.url).hostname);
  const ipHash = await hashClientIp(c);
  const limit = await hitRateLimit(c.env.DB, signingSecret, "login", `${ipHash}:${parsed.data.email}`, 10, 900);
  if (!limit.allowed) return c.json({ error: "Too many attempts. Try again in a few minutes." }, 429);

  const row = await c.env.DB.prepare(
    "SELECT id, email, password_hash, password_salt, iterations, created_at FROM users WHERE email = ?",
  )
    .bind(parsed.data.email)
    .first<{
      id: string;
      email: string;
      password_hash: string;
      password_salt: string;
      iterations: number;
      created_at: string;
    }>();
  if (!row || !(await checkPassword(parsed.data.password, row))) {
    return c.json({ error: "Invalid email or password" }, 401);
  }
  const session = await createSession(c, row.id);
  const shops = (await listShopsForUser(c.env.DB, row.id)).map(toShopRecord);
  return c.json({
    user: { email: row.email },
    csrf: session.csrf,
    shop: shops[0] ?? null,
    shops,
  });
});

authRoutes.post("/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});
