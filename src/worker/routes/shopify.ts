import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { AppEnv } from "../env";
import type { FormRecord } from "../../shared/types";
import { secrets } from "../env";
import { encryptionKey, requireUser } from "../auth";
import { getFormOwned, getShopOwned, listShopsForUser, toShopRecord, type ShopRow } from "../db";
import {
  buildAuthorizeUrl,
  exchangeCode,
  fetchShopIdentity,
  fetchVariant,
  listProducts,
  newNonce,
  normalizeShopDomain,
  oauthScopes,
  readState,
  signState,
  verifyOAuthHmac,
  verifyWebhookHmac,
} from "../shopify";
import { encryptSecret } from "../crypto";
import { randomToken } from "../crypto";

export const shopifyRoutes = new Hono<AppEnv>();

const OSTATE_COOKIE = "cdf_oauth_state";
const cents = (amount: string) => Math.round(Number(amount) * 100);

shopifyRoutes.get("/start", async (c) => {
  const user = await requireUser(c);
  const appUrl = c.env.APP_URL.replace(/\/$/, "");
  if (!user) return c.redirect(`${appUrl}/signin?next=%2Fconnect`);
  const shop = normalizeShopDomain(c.req.query("shop") ?? "");
  if (!shop) return c.redirect(`${appUrl}/connect?error=invalid_shop`);

  const { signingSecret } = secrets(c.env, new URL(c.req.url).hostname);
  const state = await signState(signingSecret, { uid: user.id, shop, nonce: newNonce() });
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, OSTATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "Lax",
    secure,
    path: "/",
    maxAge: 600,
  });
  const url = await buildAuthorizeUrl(c.env, shop, state, `${appUrl}/auth/shopify/callback`);
  return c.redirect(url);
});

shopifyRoutes.get("/callback", async (c) => {
  const appUrl = c.env.APP_URL.replace(/\/$/, "");
  const url = new URL(c.req.url);
  const { signingSecret, shopifySecret } = secrets(c.env, url.hostname);
  const shop = normalizeShopDomain(url.searchParams.get("shop") ?? "");
  if (!shop) return c.redirect(`${appUrl}/connect?error=invalid_shop`);

  const user = await requireUser(c);
  if (!user) return c.redirect(`${appUrl}/signin?next=%2Fconnect`);

  const cookieState = getCookie(c, OSTATE_COOKIE) ?? "";
  deleteCookie(c, OSTATE_COOKIE, { path: "/" });
  const stateParam = url.searchParams.get("state") ?? "";
  if (!cookieState || cookieState !== stateParam) {
    return c.redirect(`${appUrl}/connect?error=state_mismatch`);
  }
  const state = await readState(signingSecret, stateParam);
  if (!state || state.uid !== user.id || state.shop !== shop) {
    return c.redirect(`${appUrl}/connect?error=state_mismatch`);
  }
  if (!(await verifyOAuthHmac(url, shopifySecret))) {
    return c.redirect(`${appUrl}/connect?error=hmac_failed`);
  }
  const code = url.searchParams.get("code");
  if (!code) return c.redirect(`${appUrl}/connect?error=missing_code`);

  try {
    const token = await exchangeCode(c.env, shop, code);
    const accessToken = token.access_token as string;
    const identity = await fetchShopIdentity(c.env, shop, accessToken).catch(() => null);
    const key = encryptionKey(c);
    const existing = await c.env.DB.prepare("SELECT id, user_id FROM shops WHERE shop_domain = ?")
      .bind(shop)
      .first<{ id: string; user_id: string }>();
    if (existing && existing.user_id !== user.id) {
      return c.redirect(`${appUrl}/connect?error=shop_in_use`);
    }
    const expiresAt = token.expires_in
      ? new Date(Date.now() + token.expires_in * 1000).toISOString()
      : null;
    const refreshExpiresAt = token.refresh_token_expires_in
      ? new Date(Date.now() + token.refresh_token_expires_in * 1000).toISOString()
      : null;
    const encAccess = await encryptSecret(key, accessToken);
    const encRefresh = token.refresh_token ? await encryptSecret(key, token.refresh_token) : null;
    const now = new Date().toISOString();

    if (existing) {
      await c.env.DB.prepare(
        `UPDATE shops SET access_token_enc = ?, refresh_token_enc = ?, token_expires_at = ?, refresh_token_expires_at = ?, refresh_lock = NULL, scope = ?, shop_name = ?, currency_code = ?, connected_at = ?, disconnected_at = NULL WHERE id = ?`,
      )
        .bind(
          encAccess,
          encRefresh,
          expiresAt,
          refreshExpiresAt,
          token.scope ?? oauthScopes(),
          identity?.name ?? null,
          identity?.currencyCode ?? "DZD",
          now,
          existing.id,
        )
        .run();
    } else {
      const shopId = randomToken(16);
      await c.env.DB.prepare(
        `INSERT INTO shops (id, user_id, shop_domain, shop_name, currency_code, scope, access_token_enc, refresh_token_enc, token_expires_at, refresh_token_expires_at, connected_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          shopId,
          user.id,
          shop,
          identity?.name ?? null,
          identity?.currencyCode ?? "DZD",
          token.scope ?? oauthScopes(),
          encAccess,
          encRefresh,
          expiresAt,
          refreshExpiresAt,
          now,
        )
        .run();
    }
    return c.redirect(`${appUrl}/connect?connected=${encodeURIComponent(shop)}`);
  } catch (error) {
    console.error("Shopify OAuth failed", error);
    return c.redirect(`${appUrl}/connect?error=oauth_failed`);
  }
});

/**
 * Resolves the store for a storefront-facing API call. A form's store is only
 * ever the store stored on the form (`forms.shop_id`); a bare shopId is
 * accepted for the connect screen and is verified against the session.
 */
async function resolveCallShop(
  db: D1Database,
  userId: string,
  input: { formId?: string | null; shopId?: string | null },
): Promise<{ shop: ShopRow | null; form: FormRecord | null; error?: string }> {
  if (input.formId) {
    const form = await getFormOwned(db, input.formId, userId);
    if (!form) return { shop: null, form: null, error: "Form not found" };
    if (!form.shopId) return { shop: null, form, error: "This form has no store connected" };
    const shop = await getShopOwned(db, form.shopId, userId);
    if (!shop) return { shop: null, form, error: "The store of this form is not connected" };
    return { shop, form };
  }
  if (input.shopId) {
    const shop = await getShopOwned(db, input.shopId, userId);
    return shop ? { shop, form: null } : { shop: null, form: null, error: "That store is not connected to this account" };
  }
  return { shop: null, form: null, error: "formId or shopId is required" };
}

shopifyRoutes.get("/status", async (c) => {
  const user = c.get("user");
  const shops = (await listShopsForUser(c.env.DB, user.id)).map(toShopRecord);
  return c.json({ shop: shops[0] ?? null, shops });
});

shopifyRoutes.get("/products", async (c) => {
  const user = c.get("user");
  const resolved = await resolveCallShop(c.env.DB, user.id, {
    formId: c.req.query("formId"),
    shopId: c.req.query("shopId"),
  });
  if (!resolved.shop) return c.json({ error: resolved.error ?? "Connect a Shopify store first" }, resolved.form ? 400 : 404);
  const shopRow = resolved.shop;
  const { encryptionKeyB64: keyB64, shopifySecret } = secrets(c.env, new URL(c.req.url).hostname);
  const { ensureAccessToken } = await import("../shopify");
  try {
    const token = await ensureAccessToken(c.env.DB, c.env, shopRow, {
      encryptionKey: keyB64,
      shopifySecret,
    });
    const products = await listProducts(c.env, shopRow.shop_domain, token, c.req.query("search") ?? undefined);
    return c.json({ products });
  } catch (error) {
    console.error("Product list failed", error);
    return c.json({ error: "Shopify did not return products. Reconnect the store." }, 502);
  }
});

shopifyRoutes.post("/sync-product", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => null)) as { formId?: string; variantGid?: string } | null;
  if (!body?.formId || !body.variantGid) return c.json({ error: "formId and variantGid are required" }, 400);
  if (!/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(body.variantGid)) {
    return c.json({ error: "Invalid variant id" }, 400);
  }
  const form = await getFormOwned(c.env.DB, body.formId, user.id);
  if (!form) return c.json({ error: "Form not found" }, 404);
  if (!form.shopId) return c.json({ error: "Connect a store to this form before choosing a product" }, 400);
  const shopRow = await getShopOwned(c.env.DB, form.shopId, user.id);
  if (!shopRow) return c.json({ error: "The store of this form is not connected" }, 400);

  const { encryptionKeyB64: keyB64, shopifySecret } = secrets(c.env, new URL(c.req.url).hostname);
  const { ensureAccessToken } = await import("../shopify");
  try {
    const token = await ensureAccessToken(c.env.DB, c.env, shopRow, { encryptionKey: keyB64, shopifySecret });
    const variant = await fetchVariant(c.env, shopRow.shop_domain, token, body.variantGid);
    if (!variant) return c.json({ error: "Variant not found in this store" }, 404);
    if (!variant.product?.id || !variant.id) {
      return c.json({ error: "Shopify returned an incomplete product. Try again." }, 502);
    }
    if (form.config.product.productGid && variant.product.id && form.config.product.productGid !== variant.product.id) {
      return c.json({ error: "That variant belongs to a different product" }, 400);
    }

    const { config } = form;
    config.product = {
      ...config.product,
      mode: "shopify",
      productGid: variant.product.id,
      variantGid: variant.id,
      title: variant.title === "Default Title" ? variant.product.title : `${variant.product.title} — ${variant.title}`,
      imageUrl: variant.product.featuredImage?.url ?? null,
      handle: variant.product.handle,
      variants: [{ id: variant.id, title: variant.title, priceCents: cents(variant.price) }],
    };
    if (shopRow.currency_code) config.delivery.currency = shopRow.currency_code;
    await c.env.DB.prepare("UPDATE forms SET config_json = ?, updated_at = ?, export_version = export_version + 1 WHERE id = ?")
      .bind(JSON.stringify(config), new Date().toISOString(), form.id)
      .run();
    return c.json({ product: config.product, priceCents: cents(variant.price) });
  } catch (error) {
    console.error("Product sync failed", error);
    return c.json({ error: "Could not load the product from Shopify" }, 502);
  }
});

shopifyRoutes.post("/disconnect", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => null)) as { shopId?: string } | null;
  let shopRow: ShopRow | null = null;
  if (body?.shopId) {
    shopRow = await getShopOwned(c.env.DB, body.shopId, user.id);
    if (!shopRow) return c.json({ error: "That store is not connected to this account" }, 404);
  } else {
    const shops = await listShopsForUser(c.env.DB, user.id);
    if (shops.length > 1) return c.json({ error: "shopId is required when more than one store is connected" }, 400);
    shopRow = shops[0] ?? null;
  }
  if (!shopRow) return c.json({ ok: true });
  await c.env.DB.prepare(
    "UPDATE shops SET access_token_enc = NULL, refresh_token_enc = NULL, token_expires_at = NULL, refresh_token_expires_at = NULL, refresh_lock = NULL, disconnected_at = ? WHERE id = ?",
  )
    .bind(new Date().toISOString(), shopRow.id)
    .run();
  return c.json({ ok: true });
});

export const webhookRoutes = new Hono<AppEnv>();

webhookRoutes.post("/shopify", async (c) => {
  const raw = await c.req.text();
  const { shopifySecret } = secrets(c.env, new URL(c.req.url).hostname);
  if (!(await verifyWebhookHmac(raw, c.req.header("x-shopify-hmac-sha256"), shopifySecret))) {
    return c.json({ error: "Invalid signature" }, 401);
  }
  const topic = c.req.header("x-shopify-topic") ?? "";
  const shop = c.req.header("x-shopify-shop-domain") ?? "";
  if (topic === "app/uninstalled" && shop) {
    await c.env.DB.prepare(
      "UPDATE shops SET access_token_enc = NULL, refresh_token_enc = NULL, token_expires_at = NULL, disconnected_at = ? WHERE shop_domain = ?",
    )
      .bind(new Date().toISOString(), shop)
      .run();
  }
  return c.json({ ok: true });
});
