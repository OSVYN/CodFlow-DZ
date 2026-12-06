import { Hono } from "hono";
import { configFromTemplate } from "../../shared/defaults";
import { couponInputSchema, createFormSchema, formConfigSchema, updateFormSchema } from "../../shared/validation";
import type { AppEnv } from "../env";
import {
  getFormOwned,
  getShopOwned,
  listCoupons,
  listShopsForUser,
  newPublicId,
  toCoupon,
  type CouponRowRaw,
  type FormRow,
  type ShopRow,
} from "../db";
import { buildThemeZip, renderInstallGuide, renderSection, renderSnippet, safeFileSlug } from "../export";
import { uint8ToBase64 } from "../zip";

export const formRoutes = new Hono<AppEnv>();

const nowIso = () => new Date().toISOString();

/**
 * Resolves the store a form is being bound to. An explicit shopId is always
 * verified against the signed-in user; the single-connected-store shortcut only
 * applies when the user has exactly one store, so a newly connected store can
 * never silently take over forms.
 */
async function resolveShopChoice(
  db: D1Database,
  userId: string,
  requestedShopId: string | null | undefined,
): Promise<{ shop: ShopRow | null; error?: string }> {
  if (requestedShopId === null) return { shop: null };
  if (requestedShopId) {
    const shop = await getShopOwned(db, requestedShopId, userId);
    return shop ? { shop } : { shop: null, error: "That store is not connected to this account" };
  }
  const shops = await listShopsForUser(db, userId);
  return { shop: shops.length === 1 ? shops[0] : null };
}

formRoutes.get("/", async (c) => {
  const user = c.get("user");
  const { results } = await c.env.DB.prepare(
    "SELECT id, public_id, shop_id, name, status, template_id, language, display_mode, updated_at FROM forms WHERE user_id = ? ORDER BY updated_at DESC",
  )
    .bind(user.id)
    .all<
      Pick<
        FormRow,
        "id" | "public_id" | "shop_id" | "name" | "status" | "template_id" | "language" | "display_mode" | "updated_at"
      >
    >();
  return c.json({
    forms: (results ?? []).map((r) => ({
      id: r.id,
      publicId: r.public_id,
      shopId: r.shop_id ?? null,
      name: r.name,
      status: r.status,
      templateId: r.template_id,
      language: r.language,
      displayMode: r.display_mode,
      updatedAt: r.updated_at,
    })),
  });
});

formRoutes.post("/", async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = createFormSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Form name and template are required" }, 400);

  const { shop, error } = await resolveShopChoice(c.env.DB, user.id, parsed.data.shopId);
  if (error) return c.json({ error }, 400);
  const config = configFromTemplate(parsed.data.templateId);
  config.settings.language = parsed.data.language;
  if (shop?.currency_code) config.delivery.currency = shop.currency_code;
  if (!shop) config.product.mode = "manual";

  const id = crypto.randomUUID();
  const publicId = newPublicId();
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO forms (id, public_id, user_id, shop_id, name, status, template_id, language, display_mode, config_json, export_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'inactive', ?, ?, ?, ?, 1, ?, ?)`,
  )
    .bind(
      id,
      publicId,
      user.id,
      shop?.id ?? null,
      parsed.data.name,
      parsed.data.templateId,
      parsed.data.language,
      config.settings.displayMode,
      JSON.stringify(config),
      now,
      now,
    )
    .run();

  const form = await getFormOwned(c.env.DB, id, user.id);
  return c.json({ form }, 201);
});

formRoutes.get("/:id", async (c) => {
  const form = await getFormOwned(c.env.DB, c.req.param("id"), c.get("user").id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  return c.json({ form, coupons: await listCoupons(c.env.DB, form.id) });
});

formRoutes.put("/:id", async (c) => {
  const user = c.get("user");
  const form = await getFormOwned(c.env.DB, c.req.param("id"), user.id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const parsed = updateFormSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return c.json({ error: `${issue?.path.join(".") || "config"}: ${issue?.message ?? "invalid"}`, issues: parsed.error.issues }, 400);
  }

  const name = parsed.data.name ?? form.name;
  const status = parsed.data.status ?? form.status;
  const config = parsed.data.config ?? form.config;
  if (parsed.data.config) {
    const check = formConfigSchema.safeParse(parsed.data.config);
    if (!check.success) {
      const issue = check.error.issues[0];
      return c.json({ error: `${issue?.path.join(".") || "config"}: ${issue?.message ?? "invalid"}` }, 400);
    }
  }

  const previousShopId = form.shopId;
  let nextShopId = previousShopId;
  if (parsed.data.shopId !== undefined && parsed.data.shopId !== previousShopId) {
    const { shop, error } = await resolveShopChoice(c.env.DB, user.id, parsed.data.shopId);
    if (error) return c.json({ error }, 400);
    nextShopId = shop?.id ?? null;
    if (nextShopId !== previousShopId) {
      if (shop?.currency_code) config.delivery.currency = shop.currency_code;
      config.product.mode = "manual";
      config.product.variantGid = null;
      config.product.productGid = null;
      config.product.title = "";
      config.product.handle = null;
      config.product.imageUrl = null;
      config.product.handle = null;
    }
  }

  if (parsed.data.status === "active") {
    if (!nextShopId) {
      return c.json({ error: "Connect a store before activating this form" }, 400);
    }
    if (config.product.mode === "shopify" && !config.product.variantGid) {
      return c.json({ error: "Choose a Shopify product before activating this form" }, 400);
    }
    if (config.product.mode === "manual" && !config.product.manualPriceCents) {
      return c.json({ error: "Set a product price before activating this form" }, 400);
    }
  }

  await c.env.DB.prepare(
    `UPDATE forms SET shop_id = ?, name = ?, status = ?, language = ?, display_mode = ?, config_json = ?, export_version = export_version + 1, updated_at = ? WHERE id = ? AND user_id = ?`,
  )
    .bind(
      nextShopId,
      name,
      status,
      config.settings.language,
      config.settings.displayMode,
      JSON.stringify(config),
      nowIso(),
      form.id,
      user.id,
    )
    .run();

  const updated = await getFormOwned(c.env.DB, form.id, user.id);
  return c.json({ form: updated });
});

formRoutes.post("/:id/duplicate", async (c) => {
  const user = c.get("user");
  const form = await getFormOwned(c.env.DB, c.req.param("id"), user.id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  const id = crypto.randomUUID();
  const publicId = newPublicId();
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO forms (id, public_id, user_id, shop_id, name, status, template_id, language, display_mode, config_json, export_version, created_at, updated_at)
     SELECT ?, ?, user_id, shop_id, ?, 'inactive', template_id, language, display_mode, config_json, 1, ?, ? FROM forms WHERE id = ?`,
  )
    .bind(id, publicId, `${form.name} copy`, now, now, form.id)
    .run();
  const created = await getFormOwned(c.env.DB, id, user.id);
  if (!created) return c.json({ error: "Could not duplicate the form" }, 500);
  return c.json({ form: created }, 201);
});

formRoutes.delete("/:id", async (c) => {
  const user = c.get("user");
  const form = await getFormOwned(c.env.DB, c.req.param("id"), user.id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  await c.env.DB.prepare("DELETE FROM coupons WHERE form_id = ?").bind(form.id).run();
  await c.env.DB.prepare("DELETE FROM forms WHERE id = ? AND user_id = ?").bind(form.id, user.id).run();
  return c.json({ ok: true });
});

/* ---------- coupons ---------- */

formRoutes.get("/:id/coupons", async (c) => {
  const form = await getFormOwned(c.env.DB, c.req.param("id"), c.get("user").id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  return c.json({ coupons: await listCoupons(c.env.DB, form.id) });
});

formRoutes.post("/:id/coupons", async (c) => {
  const user = c.get("user");
  const form = await getFormOwned(c.env.DB, c.req.param("id"), user.id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  const parsed = couponInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid coupon", issues: parsed.error.issues }, 400);
  if (parsed.data.type !== "free_delivery" && parsed.data.value === 0) {
    return c.json({ error: "Set a discount value" }, 400);
  }
  if (parsed.data.type === "percent" && parsed.data.value > 10_000) {
    return c.json({ error: "Percent cannot exceed 100" }, 400);
  }
  const existing = await c.env.DB.prepare("SELECT id FROM coupons WHERE form_id = ? AND code = ?")
    .bind(form.id, parsed.data.code)
    .first<{ id: string }>();
  if (existing) return c.json({ error: "This coupon code already exists" }, 409);

  const id = crypto.randomUUID();
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO coupons (id, form_id, code, type, value, min_qty, min_subtotal, starts_at, ends_at, active, usage_limit, used_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(
      id,
      form.id,
      parsed.data.code,
      parsed.data.type,
      parsed.data.value,
      parsed.data.minQty,
      parsed.data.minSubtotal,
      parsed.data.startsAt,
      parsed.data.endsAt,
      parsed.data.active ? 1 : 0,
      parsed.data.usageLimit,
      now,
      now,
    )
    .run();
  const row = await c.env.DB.prepare("SELECT * FROM coupons WHERE id = ?").bind(id).first<CouponRowRaw>();
  return c.json({ coupon: row ? toCoupon(row) : null }, 201);
});

formRoutes.patch("/:id/coupons/:couponId", async (c) => {
  const user = c.get("user");
  const form = await getFormOwned(c.env.DB, c.req.param("id"), user.id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  const parsed = couponInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid coupon" }, 400);
  const result = await c.env.DB.prepare(
    `UPDATE coupons SET type = ?, value = ?, min_qty = ?, min_subtotal = ?, starts_at = ?, ends_at = ?, active = ?, usage_limit = ?, updated_at = ? WHERE id = ? AND form_id = ?`,
  )
    .bind(
      parsed.data.type,
      parsed.data.value,
      parsed.data.minQty,
      parsed.data.minSubtotal,
      parsed.data.startsAt,
      parsed.data.endsAt,
      parsed.data.active ? 1 : 0,
      parsed.data.usageLimit,
      nowIso(),
      c.req.param("couponId"),
      form.id,
    )
    .run();
  if (!result.meta.changes) return c.json({ error: "Coupon not found" }, 404);
  return c.json({ ok: true });
});

formRoutes.delete("/:id/coupons/:couponId", async (c) => {
  const user = c.get("user");
  const form = await getFormOwned(c.env.DB, c.req.param("id"), user.id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  await c.env.DB.prepare("DELETE FROM coupons WHERE id = ? AND form_id = ?")
    .bind(c.req.param("couponId"), form.id)
    .run();
  return c.json({ ok: true });
});

/* ---------- export ---------- */

const appUrl = (c: { env: AppEnv["Bindings"] }) => c.env.APP_URL.replace(/\/$/, "");

formRoutes.get("/:id/export", async (c) => {
  const form = await getFormOwned(c.env.DB, c.req.param("id"), c.get("user").id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  const origin = appUrl(c);
  return c.json({
    publicId: form.publicId,
    origin,
    liquid: renderSection(form, origin),
    snippet: renderSnippet(form, origin),
    guide: renderInstallGuide(form, origin),
    exportVersion: form.exportVersion,
  });
});

formRoutes.get("/:id/export/zip", async (c) => {
  const form = await getFormOwned(c.env.DB, c.req.param("id"), c.get("user").id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  const zip = buildThemeZip(form, appUrl(c));
  const base64 = uint8ToBase64(zip);
  return c.json({
    filename: `codflow-${safeFileSlug(form.name)}-v${form.exportVersion}.zip`,
    base64,
    bytes: zip.byteLength,
  });
});

formRoutes.get("/:id/export/zip/file", async (c) => {
  const form = await getFormOwned(c.env.DB, c.req.param("id"), c.get("user").id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  const zip = buildThemeZip(form, appUrl(c));
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="codflow-${safeFileSlug(form.name)}-v${form.exportVersion}.zip"`,
      "cache-control": "no-store",
    },
  });
});
