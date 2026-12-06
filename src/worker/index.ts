import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "./env";
import { requireCsrf, requireUser } from "./auth";
import { authRoutes } from "./routes/auth";
import { formRoutes } from "./routes/forms";
import { publicRoutes } from "./routes/public";
import { shopifyRoutes, webhookRoutes } from "./routes/shopify";

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  await next();
  c.header("x-content-type-options", "nosniff");
  c.header("referrer-policy", "strict-origin-when-cross-origin");
  if (c.req.path.startsWith("/api/")) {
    c.header("cache-control", "no-store");
  }
});

const requiresAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "Sign in to continue" }, 401);
  if (!(await requireCsrf(c))) return c.json({ error: "Invalid CSRF token. Reload the page." }, 403);
  await next();
};

app.route("/api/auth", authRoutes);
app.use("/api/forms/*", requiresAuth);
app.use("/api/forms", requiresAuth);
app.route("/api/forms", formRoutes);
app.use("/api/shopify/*", requiresAuth);
app.route("/api/shopify", shopifyRoutes);
app.route("/auth/shopify", shopifyRoutes);
app.route("/webhooks", webhookRoutes);
app.use("/api/public/orders", bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: "Payload too large" }, 413) }));
app.route("/api/public", publicRoutes);

app.get("/api/health", (c) => c.json({ ok: true, service: "codflow-dz", version: c.env.SHOPIFY_API_VERSION }));

app.notFound((c) => {
  if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/auth/") || c.req.path.startsWith("/webhooks/")) {
    return c.json({ error: "Not found" }, 404);
  }
  if (c.env.ASSETS) return c.env.ASSETS.fetch(c.req.raw);
  return c.text("Not found", 404);
});

app.onError((error, c) => {
  console.error("Unhandled error", error);
  if (c.req.path.startsWith("/api/")) return c.json({ error: "Something went wrong on our side" }, 500);
  return c.text("Internal error", 500);
});

export default app;
