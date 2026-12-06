import { Hono } from "hono";
import type { Context } from "hono";
import { COMMUNES_BY_WILAYA } from "../../shared/data/communes";
import { WILAYAS } from "../../shared/data/wilayas";
import { priceOrder, type PriceResult } from "../../shared/pricing";
import type { CouponRule, DeliverySettings, FormConfig, FormRecord, ProductInfo } from "../../shared/types";
import { orderSchema, quoteSchema } from "../../shared/validation";
import { normalizePhone } from "../../shared/validation";
import type { AppEnv } from "../env";
import { secrets } from "../env";
import { clientIp, loadSession } from "../auth";
import { getFormByPublicId, getShopByDomain, hitRateLimit, parseConfig, toCoupon, type CouponRowRaw, type ShopRow } from "../db";
import { createSignedToken, sha256Base64Url, verifyPayload, randomToken } from "../crypto";
import { ensureAccessToken, fetchVariant, ShopConnectionError } from "../shopify";
import { createShopifyOrder, type OrderCustomer } from "../orders";

export const publicRoutes = new Hono<AppEnv>();

const APP_ORIGIN = (env: AppEnv["Bindings"]): string | null => {
  try {
    return new URL(env.APP_URL).origin;
  } catch {
    return null;
  }
};

/**
 * Which browser origins may call the public API. Allow-listed shop origins are
 * the merchant's own storefront domains (configured in PUBLIC_ALLOWED_ORIGINS),
 * the app origin itself, and the myshopify domain of any connected store.
 * A public form id is a reference, never an authorisation.
 */
async function isAllowedOrigin(c: Context<AppEnv>, origin: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return false;
  const here = new URL(c.req.url).origin;
  if (origin === here) return true;
  if (origin === APP_ORIGIN(c.env)) return true;
  const configured = (c.env.PUBLIC_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;
  if (parsed.hostname.endsWith(".myshopify.com")) {
    return (await getShopByDomain(c.env.DB, parsed.hostname)) !== null;
  }
  return false;
}

publicRoutes.use("*", async (c, next) => {
  const origin = c.req.header("origin");
  const preflight = c.req.method === "OPTIONS";
  if (origin) {
    c.header("vary", "origin");
    if (await isAllowedOrigin(c, origin)) {
      c.header("access-control-allow-origin", origin);
      c.header("access-control-allow-methods", "GET,POST,OPTIONS");
      c.header("access-control-allow-headers", "content-type");
      c.header("access-control-max-age", "600");
    } else if (preflight) {
      return c.body(null, 403);
    }
  }
  if (preflight) return c.body(null, 204);
  await next();
});

const CACHE_TTL = 60;
const cents = (amount: string) => Math.round(Number(amount) * 100);

type Ctx = {
  formRow: { id: string; public_id: string; user_id: string; shop_id: string | null; status: string; name: string; updated_at: string; language: string; display_mode: string; template_id: string; config_json: string; export_version: number; created_at: string };
  form: FormRecord;
  config: FormConfig;
};

async function loadPublicForm(c: Context<AppEnv>, publicId: string, requireActive: boolean): Promise<Ctx | null> {
  const row = await getFormByPublicId(c.env.DB, publicId);
  if (!row) return null;
  if (row.status !== "active") {
    if (requireActive) return null;
    const session = await loadSession(c);
    if (!session || session.user.id !== row.user_id) return null;
  }
  const config = parseConfig(row.config_json);
  return {
    formRow: row,
    form: {
      id: row.id,
      publicId: row.public_id,
      shopId: row.shop_id ?? null,
      name: row.name,
      status: row.status as FormRecord["status"],
      templateId: row.template_id,
      language: row.language as FormRecord["language"],
      displayMode: row.display_mode as FormRecord["displayMode"],
      config,
      exportVersion: row.export_version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    config,
  };
}

function publicConfig(ctx: Ctx, shopCurrency: string | null) {
  const { config, formRow } = ctx;
  const effective = (code: number, method: "home" | "desk"): number | null => {
    const rate = config.delivery.perWilaya[String(code)] ?? {};
    const specific = method === "home" ? rate.home : rate.desk;
    if (typeof specific === "number") return specific;
    if (specific === null) return null;
    const fallback = method === "home" ? config.delivery.defaultHome : config.delivery.defaultDesk;
    return typeof fallback === "number" ? fallback : null;
  };
  const wilayas = WILAYAS.map((w) => {
    const rate = config.delivery.perWilaya[String(w.code)] ?? {};
    return {
      code: w.code,
      fr: w.fr,
      ar: w.ar,
      en: w.en,
      disabled: rate.disabled === true,
      home: effective(w.code, "home"),
      desk: effective(w.code, "desk"),
    };
  }).filter((w) => !w.disabled);

  return {
    publicId: formRow.public_id,
    name: formRow.name,
    status: formRow.status,
    language: config.settings.language,
    displayMode: config.settings.displayMode,
    template: formRow.template_id,
    updatedAt: formRow.updated_at,
    design: config.design,
    settings: config.settings,
    fields: config.fields,
    delivery: {
      currency: shopCurrency ?? config.delivery.currency,
      methodHome: config.delivery.methodHome,
      methodDesk: config.delivery.methodDesk,
      defaultHome: config.delivery.defaultHome,
      defaultDesk: config.delivery.defaultDesk,
      freeOver: config.delivery.freeOver,
    },
    wilayas,
    product: {
      mode: config.product.mode,
      title: config.product.title,
      imageUrl: config.product.imageUrl,
      handle: config.product.handle,
      variantGid: config.product.variantGid,
      variants: config.product.variants,
      manualPriceCents: config.product.manualPriceCents,
      useStorefrontPrice: config.product.useStorefrontPrice,
    },
    offers: config.offers
      .filter((o) => o.active)
      .map((o) => ({ id: o.id, name: o.name, type: o.type })),
    hasShop: Boolean(formRow.shop_id),
  };
}

publicRoutes.get("/forms/:publicId", async (c) => {
  const ctx = await loadPublicForm(c, c.req.param("publicId"), false);
  if (!ctx) return c.json({ error: "Form not found" }, 404);
  const shopRow = ctx.formRow.shop_id
    ? await c.env.DB.prepare("SELECT currency_code FROM shops WHERE id = ?")
        .bind(ctx.formRow.shop_id)
        .first<{ currency_code: string | null }>()
    : null;

  const etag = `"${ctx.formRow.updated_at}-${ctx.formRow.export_version}-${shopRow?.currency_code ?? "x"}"`;
  if (c.req.header("if-none-match") === etag) return c.body(null, 304);

  const body = publicConfig(ctx, shopRow?.currency_code ?? null);
  return c.json(body, 200, {
    etag,
    "cache-control": `public, max-age=${CACHE_TTL}, stale-while-revalidate=300`,
  });
});

publicRoutes.get("/communes", async (c) => {
  const wilaya = Number(c.req.query("wilaya"));
  if (!Number.isInteger(wilaya) || wilaya < 1 || wilaya > 69) return c.json({ error: "Invalid wilaya" }, 400);
  const formId = c.req.query("form");
  let overrides = {} as FormConfig["delivery"]["communeOverrides"];
  if (formId) {
    const row = await getFormByPublicId(c.env.DB, formId);
    if (row) overrides = parseConfig(row.config_json).delivery.communeOverrides;
  }
  const list = (COMMUNES_BY_WILAYA.get(wilaya) ?? []).map((commune) => {
    const override = overrides[`${wilaya}::${commune.fr}`];
    return {
      fr: commune.fr,
      ar: commune.ar,
      disabled: override?.disabled === true,
      home: override?.home ?? null,
      desk: override?.desk ?? null,
    };
  });
  return c.json({ wilaya, communes: list }, 200, {
    "cache-control": "public, max-age=3600",
  });
});

type ResolvedProduct = { info: ProductInfo; variantGid: string };

async function resolveShopProduct(
  env: AppEnv["Bindings"],
  shopRow: ShopRow,
  config: FormConfig,
  variantId: string | null,
  keyB64: string,
): Promise<{ ok: true; product: ResolvedProduct; currency: string } | { ok: false; error: string; status: number }> {
  const allowed = new Set<string>([
    ...(config.product.variantGid ? [config.product.variantGid] : []),
    ...config.product.variants.map((v) => v.id),
  ]);
  const requested =
    variantId && /^gid:\/\/shopify\/ProductVariant\/\d+$/.test(variantId) && allowed.has(variantId)
      ? variantId
      : null;
  const wanted = requested ?? config.product.variantGid;
  if (!wanted) return { ok: false, error: "This form has no Shopify product", status: 400 };

  const cacheRow = await env.DB.prepare(
    "SELECT payload, fetched_at FROM product_cache WHERE shop_id = ? AND variant_gid = ?",
  )
    .bind(shopRow.id, wanted)
    .first<{ payload: string; fetched_at: string }>();

  if (cacheRow && Date.now() - Date.parse(cacheRow.fetched_at) < 5 * 60 * 1000) {
    const info = JSON.parse(cacheRow.payload) as ProductInfo;
    return { ok: true, product: { info, variantGid: wanted }, currency: info.currency };
  }

  try {
    const token = await ensureAccessToken(env.DB, env, shopRow, {
      encryptionKey: keyB64,
      shopifySecret: "",
    });
    const variant = await fetchVariant(env, shopRow.shop_domain, token, wanted);
    if (!variant) return { ok: false, error: "Product variant not found in the store", status: 404 };
    if (config.product.productGid && variant.product.id !== config.product.productGid) {
      return { ok: false, error: "This form points at a product that no longer exists in the store", status: 409 };
    }
    const info: ProductInfo = {
      variantGid: variant.id,
      productGid: variant.product.id,
      title:
        variant.title === "Default Title"
          ? variant.product.title
          : `${variant.product.title} — ${variant.title}`,
      variantTitle: variant.title,
      priceCents: cents(variant.price),
      currency: shopRow.currency_code ?? "DZD",
      imageUrl: variant.product.featuredImage?.url ?? null,
      handle: variant.product.handle,
      available: variant.availableForSale,
    };
    await env.DB.prepare(
      `INSERT INTO product_cache (shop_id, variant_gid, payload, fetched_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(shop_id, variant_gid) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
    )
      .bind(shopRow.id, wanted, JSON.stringify(info), new Date().toISOString())
      .run();
    return { ok: true, product: { info, variantGid: wanted }, currency: info.currency };
  } catch (error) {
    if (error instanceof ShopConnectionError) {
      console.error("Store connection needs attention", error.code);
      return { ok: false, error: "This store is temporarily unavailable. Please try again later.", status: 503 };
    }
    console.error("Shopify variant lookup failed", error);
    return { ok: false, error: "Could not verify the product with Shopify", status: 502 };
  }
}

async function resolveCoupon(
  db: D1Database,
  formId: string,
  code: string | null | undefined,
): Promise<{ coupon: CouponRule | null; row: CouponRowRaw | null; error: { code: string; message: string } | null }> {
  if (!code) return { coupon: null, row: null, error: null };
  const row = await db
    .prepare("SELECT * FROM coupons WHERE form_id = ? AND code = ?")
    .bind(formId, code.trim().toUpperCase())
    .first<CouponRowRaw>();
  if (!row) return { coupon: null, row: null, error: { code: "coupon_invalid", message: "This coupon code is not valid" } };
  if (row.active !== 1) return { coupon: null, row: null, error: { code: "coupon_inactive", message: "This coupon is no longer active" } };
  if (row.usage_limit !== null && row.used_count >= row.usage_limit) {
    return { coupon: null, row: null, error: { code: "coupon_used_up", message: "This coupon has reached its usage limit" } };
  }
  const coupon = toCoupon(row);
  return {
    coupon: {
      id: coupon.id,
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      minQty: coupon.minQty,
      minSubtotal: coupon.minSubtotal,
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
    },
    row,
    error: null,
  };
}

type QuoteOk = {
  ok: true;
  breakdown: NonNullable<Extract<PriceResult, { ok: true }>["breakdown"]>;
  product: { title: string; imageUrl: string | null; unitPriceCents: number; currency: string; variantGid: string; variants: { id: string; title: string; priceCents: number }[] };
  couponRowId: string | null;
};

type QuoteFail = { ok: false; status: number; error: string; code?: string };

async function computeQuote(
  env: AppEnv["Bindings"],
  ctx: Ctx,
  input: {
    variantId?: string | null;
    quantity: number;
    wilaya: number;
    commune?: string | null;
    method: "home" | "desk";
    couponCode?: string | null;
  },
  keyB64: string,
): Promise<QuoteOk | QuoteFail> {
  const { config, formRow } = ctx;
  if (config.product.mode === "shopify" && formRow.shop_id) {
    const shopRow = await env.DB.prepare("SELECT * FROM shops WHERE id = ?")
      .bind(formRow.shop_id)
      .first<Parameters<typeof resolveShopProduct>[1]>();
    if (!shopRow || !shopRow.access_token_enc) return { ok: false, status: 503, error: "This store is not connected" };
    const resolved = await resolveShopProduct(env, shopRow, config, input.variantId ?? null, keyB64);
    if (!resolved.ok) return { ok: false, status: resolved.status, error: resolved.error };
    if (!resolved.product.info.available) {
      return { ok: false, status: 409, error: "This product is out of stock" };
    }
    const delivery: DeliverySettings = { ...config.delivery, currency: resolved.currency };
    const couponInfo = await resolveCoupon(env.DB, formRow.id, input.couponCode);
    const priced = priceOrder({
      currency: resolved.currency,
      unitPriceCents: resolved.product.info.priceCents,
      quantity: input.quantity,
      wilaya: input.wilaya,
      commune: input.commune ?? null,
      method: input.method,
      delivery,
      offers: config.offers,
      coupon: couponInfo.coupon,
      couponError: couponInfo.error,
      maxQty: config.settings.maxQty,
      methodEnabled: input.method === "home" ? config.delivery.methodHome : config.delivery.methodDesk,
    });
    if (!priced.ok) return { ok: false, status: 400, error: priced.message, code: priced.code };
    const variants = config.product.variants.length
      ? config.product.variants
      : [{ id: resolved.product.info.variantGid, title: resolved.product.info.variantTitle ?? "Default", priceCents: resolved.product.info.priceCents }];
    return {
      ok: true,
      breakdown: priced.breakdown,
      product: {
        title: resolved.product.info.title,
        imageUrl: resolved.product.info.imageUrl,
        unitPriceCents: resolved.product.info.priceCents,
        currency: resolved.currency,
        variantGid: resolved.product.variantGid,
        variants,
      },
      couponRowId: couponInfo.row?.id ?? null,
    };
  }

  const manual = config.product.manualPriceCents;
  if (manual === null) return { ok: false, status: 400, error: "Set a product price in the form settings" };
  const couponInfo = await resolveCoupon(env.DB, formRow.id, input.couponCode);
  const priced = priceOrder({
    currency: config.delivery.currency,
    unitPriceCents: manual,
    quantity: input.quantity,
    wilaya: input.wilaya,
    commune: input.commune ?? null,
    method: input.method,
    delivery: config.delivery,
    offers: config.offers,
    coupon: couponInfo.coupon,
    couponError: couponInfo.error,
    maxQty: config.settings.maxQty,
    methodEnabled: input.method === "home" ? config.delivery.methodHome : config.delivery.methodDesk,
  });
  if (!priced.ok) return { ok: false, status: 400, error: priced.message, code: priced.code };
  return {
    ok: true,
    breakdown: priced.breakdown,
    product: {
      title: config.product.title || "Cash on delivery order",
      imageUrl: config.product.imageUrl,
      unitPriceCents: manual,
      currency: config.delivery.currency,
      variantGid: config.product.variantGid ?? "",
      variants: config.product.variants,
    },
    couponRowId: couponInfo.row?.id ?? null,
  };
}

function quoteHash(formId: string, input: Record<string, unknown>, total: number): string {
  return JSON.stringify({ formId, ...input, total });
}

publicRoutes.post("/quote", async (c) => {
  const parsed = quoteSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid quote request" }, 400);
  const ctx = await loadPublicForm(c, parsed.data.formId, false);
  if (!ctx) return c.json({ error: "Form not found" }, 404);

  const { signingSecret } = secrets(c.env, new URL(c.req.url).hostname);
  const limit = await hitRateLimit(c.env.DB, signingSecret, "quote", `${clientIp(c)}:${ctx.formRow.id}`, 120, 60);
  if (!limit.allowed) {
    return c.json({ error: "Too many requests. Slow down." }, 429, { "retry-after": String(limit.retryAfter) });
  }

  const quote = await computeQuote(c.env, ctx, parsed.data, secrets(c.env, new URL(c.req.url).hostname).encryptionKeyB64);
  if (!quote.ok) return c.json({ error: quote.error, code: quote.code }, quote.status as 400);

  const input = {
    variantId: quote.product.variantGid,
    quantity: parsed.data.quantity,
    wilaya: parsed.data.wilaya,
    commune: parsed.data.commune ?? null,
    method: parsed.data.method,
    coupon: quote.breakdown.appliedCoupon,
  };
  const token = await createSignedToken(
    signingSecret,
    {
      f: ctx.formRow.public_id,
      t: quote.breakdown.totalCents,
      h: await sha256Base64Url(quoteHash(ctx.formRow.public_id, input, quote.breakdown.totalCents)),
    },
    15 * 60 * 1000,
  );

  return c.json({
    breakdown: quote.breakdown,
    product: quote.product,
    token,
    wilaya: WILAYAS.find((w) => w.code === parsed.data.wilaya)?.fr ?? null,
  });
});

publicRoutes.post("/orders", async (c) => {
  const parsed = orderSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid order", code: "invalid_input" }, 400);
  }
  const input = parsed.data;
  const ctx = await loadPublicForm(c, input.formId, true);
  if (!ctx) return c.json({ error: "This form is not available", code: "unavailable" }, 404);

  const { signingSecret, encryptionKeyB64: keyB64 } = secrets(c.env, new URL(c.req.url).hostname);
  const ipLimit = await hitRateLimit(c.env.DB, signingSecret, "order-ip", `${clientIp(c)}:${ctx.formRow.id}`, 10, 3600);
  if (!ipLimit.allowed) {
    return c.json({ error: "Too many orders from this connection. Try later.", code: "rate_limited" }, 429);
  }

  if (input.honeypot) return c.json({ error: "Rejected", code: "bot" }, 400);

  const phone = normalizePhone(input.customer.phone);
  if (!phone) return c.json({ error: "Enter a valid Algerian phone number", code: "phone" }, 400);
  if (ctx.config.settings.termsRequired && !input.customer.termsAccepted) {
    return c.json({ error: "Please accept the terms of sale", code: "terms" }, 400);
  }
  if (input.customer.phoneAlt && !normalizePhone(input.customer.phoneAlt)) {
    return c.json({ error: "The second phone number is invalid", code: "phone_alt" }, 400);
  }

  const phoneLimit = await hitRateLimit(c.env.DB, signingSecret, "order-phone", `${phone}:${ctx.formRow.id}`, 5, 3600);
  if (!phoneLimit.allowed) {
    return c.json({ error: "Too many orders with this phone number. Contact the store.", code: "rate_limited" }, 429);
  }

  const token = await verifyPayload<{ f: string; t: number; h: string }>(signingSecret, input.token);
  if (!token || token.f !== ctx.formRow.public_id) {
    return c.json({ error: "Your session expired. Reload the form and try again.", code: "token" }, 409);
  }

  // Re-price from the database — never trust amounts sent by the browser.
  const quote = await computeQuote(c.env, ctx, input, keyB64);
  if (!quote.ok) return c.json({ error: quote.error, code: quote.code }, quote.status as 400);
  const inputHash = {
    variantId: quote.product.variantGid,
    quantity: input.quantity,
    wilaya: input.wilaya,
    commune: input.commune ?? null,
    method: input.method,
    coupon: quote.breakdown.appliedCoupon,
  };
  const expectedHash = await sha256Base64Url(
    quoteHash(ctx.formRow.public_id, inputHash, quote.breakdown.totalCents),
  );
  if (quote.breakdown.totalCents !== token.t || expectedHash !== token.h) {
    return c.json(
      {
        error: "The price changed. Review the new total and confirm again.",
        code: "price_changed",
        breakdown: quote.breakdown,
      },
      409,
    );
  }

  const shopRow = ctx.formRow.shop_id
    ? await c.env.DB.prepare("SELECT * FROM shops WHERE id = ?").bind(ctx.formRow.shop_id).first<ShopRow>()
    : null;

  const shop = shopRow && !shopRow.disconnected_at ? shopRow : null;
  if (!shop) {
    return c.json({ error: "This store is not connected to CodFlow DZ yet.", code: "shop_disconnected" }, 503);
  }
  if (!quote.product.variantGid) {
    return c.json({ error: "Set a Shopify product before taking orders.", code: "no_product" }, 400);
  }

  const idemKey = `${ctx.formRow.id}:${input.idempotencyKey}`;
  const existing = await c.env.DB.prepare("SELECT * FROM idempotency_keys WHERE key = ?")
    .bind(idemKey)
    .first<{ status: string; order_gid: string | null; order_name: string | null }>();
  if (existing) {
    if (existing.status === "completed") {
      return c.json({
        orderName: existing.order_name,
        totalCents: quote.breakdown.totalCents,
        currency: quote.breakdown.currency,
        duplicate: true,
      });
    }
    return c.json({ error: "This order is already being processed.", code: "in_progress" }, 409);
  }
  const now = new Date().toISOString();
  const inserted = await c.env.DB.prepare(
    "INSERT OR IGNORE INTO idempotency_keys (key, form_id, status, created_at, updated_at) VALUES (?, ?, 'processing', ?, ?)",
  )
    .bind(idemKey, ctx.formRow.id, now, now)
    .run();
  if (!inserted.meta.changes) {
    return c.json({ error: "This order is already being processed.", code: "in_progress" }, 409);
  }

  let reservedCoupon: string | null = null;
  if (quote.couponRowId) {
    const reserved = await c.env.DB.prepare(
      "UPDATE coupons SET used_count = used_count + 1 WHERE id = ? AND active = 1 AND (usage_limit IS NULL OR used_count < usage_limit) RETURNING used_count",
    )
      .bind(quote.couponRowId)
      .first<{ used_count: number }>();
    if (!reserved) {
      await c.env.DB.prepare("UPDATE idempotency_keys SET status = 'failed', error = 'coupon_used_up', updated_at = ? WHERE key = ?")
        .bind(new Date().toISOString(), idemKey)
        .run();
      return c.json({ error: "This coupon has reached its usage limit.", code: "coupon_used_up" }, 409);
    }
    reservedCoupon = quote.couponRowId;
  }

  const customer: OrderCustomer = {
    fullName: input.customer.fullName,
    phone,
    phoneAlt: input.customer.phoneAlt ? normalizePhone(input.customer.phoneAlt) ?? undefined : undefined,
    address: input.customer.address,
    notes: input.customer.notes,
    email: input.customer.email,
  };

  try {
    const accessToken = await ensureAccessToken(c.env.DB, c.env, shop, {
      encryptionKey: keyB64,
      shopifySecret: secrets(c.env, new URL(c.req.url).hostname).shopifySecret,
    });
    const wilaya = WILAYAS.find((w) => w.code === input.wilaya);
    const result = await createShopifyOrder(c.env, shop.shop_domain, accessToken, quote.breakdown, {
      formName: ctx.form.name,
      formPublicId: ctx.formRow.public_id,
      wilayaName: wilaya ? `${wilaya.fr} (${wilaya.ar})` : String(input.wilaya),
      wilayaCode: input.wilaya,
      commune: input.commune ?? null,
      method: input.method,
      customer,
      quantity: input.quantity,
      variantGid: quote.product.variantGid,
      idempotencyKey: input.idempotencyKey,
      couponCode: quote.breakdown.appliedCoupon,
      offerName: quote.breakdown.appliedOffer?.name ?? null,
      deliveryFeeCents: quote.breakdown.deliveryCents,
    });

    if (!result.ok && result.kind === "total_mismatch") {
      // The order exists in Shopify, so the coupon stays consumed and the key is
      // never retried; the customer is told to contact the store instead.
      if (reservedCoupon) {
        await c.env.DB.prepare(
          "INSERT OR IGNORE INTO coupon_usages (id, coupon_id, form_id, idempotency_key, order_name, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
          .bind(randomToken(12), reservedCoupon, ctx.formRow.id, input.idempotencyKey, result.name, new Date().toISOString())
          .run();
      }
      await c.env.DB.prepare(
        "UPDATE idempotency_keys SET status = 'unknown', error = ?, order_gid = ?, order_name = ?, updated_at = ? WHERE key = ?",
      )
        .bind(`total_mismatch: ${result.message}`.slice(0, 300), result.gid, result.name, new Date().toISOString(), idemKey)
        .run();
      return c.json(
        {
          error: "The order was saved in Shopify with a different total than the one quoted. Contact the store to confirm it.",
          code: "total_mismatch",
        },
        502,
      );
    }

    if (!result.ok) {
      if (reservedCoupon) {
        await c.env.DB.prepare("UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE id = ?")
          .bind(reservedCoupon)
          .run();
      }
      await c.env.DB.prepare("UPDATE idempotency_keys SET status = ?, error = ?, updated_at = ? WHERE key = ?")
        .bind(result.kind === "ambiguous" ? "unknown" : "failed", result.message.slice(0, 300), new Date().toISOString(), idemKey)
        .run();
      if (result.kind === "ambiguous") {
        return c.json(
          { error: "We could not confirm the order with Shopify. Contact the store before reordering.", code: "unknown" },
          502,
        );
      }
      console.error("Shopify rejected order", result.message);
      return c.json({ error: "Shopify refused the order. Please check your details.", code: "shopify_rejected" }, 422);
    }

    await c.env.DB.prepare(
      "UPDATE idempotency_keys SET status = 'completed', order_gid = ?, order_name = ?, updated_at = ? WHERE key = ?",
    )
      .bind(result.gid, result.name, new Date().toISOString(), idemKey)
      .run();
    if (reservedCoupon) {
      await c.env.DB.prepare(
        "INSERT OR IGNORE INTO coupon_usages (id, coupon_id, form_id, idempotency_key, order_name, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(randomToken(12), reservedCoupon, ctx.formRow.id, input.idempotencyKey, result.name, new Date().toISOString())
        .run();
    }

    return c.json({
      orderName: result.name,
      totalCents: quote.breakdown.totalCents,
      currency: quote.breakdown.currency,
      breakdown: quote.breakdown,
    });
  } catch (error) {
    console.error("Order creation failed", error);
    if (reservedCoupon) {
      await c.env.DB.prepare("UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE id = ?")
        .bind(reservedCoupon)
        .run();
    }
    const reconnect = error instanceof ShopConnectionError;
    await c.env.DB.prepare("UPDATE idempotency_keys SET status = 'unknown', error = ?, updated_at = ? WHERE key = ?")
      .bind(reconnect ? "store_connection" : "network", new Date().toISOString(), idemKey)
      .run();
    if (reconnect) {
      return c.json({ error: "This store is temporarily unavailable. Please try again later.", code: "store_unavailable" }, 503);
    }
    return c.json(
      { error: "We could not confirm the order with Shopify. Contact the store before reordering.", code: "unknown" },
      502,
    );
  }
});
