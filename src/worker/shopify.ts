import type { Env } from "./env";
import { decryptSecret, encryptSecret, hmacHex, safeEqual, randomToken, signPayload, verifyPayload } from "./crypto";
import type { ShopRow } from "./db";
import { normalizeShopDomain } from "../shared/shop";

export type ShopifySecrets = { encryptionKey: string; shopifySecret: string };

export { normalizeShopDomain };

export function apiVersion(env: Env): string {
  return env.SHOPIFY_API_VERSION || "2026-10";
}

export function oauthScopes(): string {
  return "read_products,write_orders";
}

export type OAuthState = { uid: string; shop: string; nonce: string; exp?: number };

export async function buildAuthorizeUrl(
  env: Env,
  shop: string,
  state: string,
  redirectUri: string,
): Promise<string> {
  const params = new URLSearchParams({
    client_id: env.SHOPIFY_API_KEY,
    scope: oauthScopes(),
    redirect_uri: redirectUri,
    state,
    // expiring offline access tokens (documented flow)
    expiring: "1",
  });
  return `https://${shop}/admin/oauth/authorize?${params.toString()}`;
}

/** Verifies the HMAC Shopify adds to OAuth redirects, over the decoded query pairs. */
export async function verifyOAuthHmac(url: URL, secret: string): Promise<boolean> {
  const hmac = url.searchParams.get("hmac");
  if (!hmac) return false;
  const pairs: string[] = [];
  const entries = [...url.searchParams.entries()].filter(([k]) => k !== "hmac" && k !== "signature");
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  for (const [k, v] of entries) pairs.push(`${k}=${v}`);
  const digest = await hmacHex(secret, pairs.join("&"));
  return safeEqual(digest, hmac.toLowerCase());
}

export async function verifyWebhookHmac(body: string, header: string | undefined, secret: string): Promise<boolean> {
  if (!header) return false;
  const { hmacBase64 } = await import("./crypto");
  const digest = await hmacBase64(secret, body);
  return safeEqual(digest, header);
}

export async function signState(secret: string, payload: OAuthState): Promise<string> {
  return signPayload(secret, { ...payload, exp: Date.now() + 10 * 60 * 1000 });
}

export async function readState(secret: string, token: string): Promise<OAuthState | null> {
  const payload = await verifyPayload<OAuthState & { exp: number }>(secret, token);
  if (!payload) return null;
  if (!payload.uid || !payload.shop) return null;
  return payload;
}

export function newNonce(): string {
  return randomToken(16);
}

type AccessTokenResponse = {
  access_token?: string;
  scope?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  error?: string;
  error_description?: string;
};

/** Raised when a store must be reconnected by the merchant; safe to show. */
export class ShopConnectionError extends Error {
  code: "not_connected" | "refresh_in_progress" | "reconnect_required";
  constructor(code: ShopConnectionError["code"], message: string) {
    super(message);
    this.name = "ShopConnectionError";
    this.code = code;
  }
}

const REFRESH_LEASE_MS = 60_000;
const REFRESH_MARGIN_MS = 120_000;

export async function exchangeCode(env: Env, shop: string, code: string): Promise<AccessTokenResponse> {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_id: env.SHOPIFY_API_KEY,
      client_secret: env.SHOPIFY_API_SECRET,
      code,
      // Offline tokens are requested as expiring, which is what Shopify
      // validates here; the auth URL alone is not enough.
      expiring: "1",
    }),
  });
  const data = (await res.json()) as AccessTokenResponse;
  if (!res.ok || !data.access_token) {
    throw new Error(`Token exchange failed (${res.status}): ${data.error ?? "unknown"}`);
  }
  return data;
}

export async function refreshAccessToken(env: Env, shop: string, refreshToken: string): Promise<AccessTokenResponse> {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_id: env.SHOPIFY_API_KEY,
      client_secret: env.SHOPIFY_API_SECRET,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      expiring: "1",
    }),
  });
  const data = (await res.json()) as AccessTokenResponse;
  if (!res.ok || !data.access_token) {
    const revoked = data.error === "invalid_grant" || data.error === "invalid_request" || res.status === 401;
    if (revoked) {
      throw new ShopConnectionError(
        "reconnect_required",
        "Shopify rejected the stored credentials for this store. Reconnect it in CodFlow DZ.",
      );
    }
    throw new Error(`Token refresh failed (${res.status}): ${data.error ?? "unknown"}`);
  }
  return data;
}

export type ShopifyGraphQLError = { message: string; extensions?: { code?: string } };

export async function shopifyGraphql<T>(
  shop: string,
  accessToken: string,
  version: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<{ data: T; errors: ShopifyGraphQLError[]; status: number }> {
  const res = await fetch(`https://${shop}/admin/api/${version}/graphql.json`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-access-token": accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 429) {
    const retry = Number(res.headers.get("retry-after") ?? "2");
    await new Promise((r) => setTimeout(r, Math.min(retry, 10) * 1000));
    return shopifyGraphql(shop, accessToken, version, query, variables);
  }
  const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: ShopifyGraphQLError[] };
  return { data: json.data as T, errors: json.errors ?? [], status: res.status };
}

export type TokenState = { accessToken: string; shopRow: ShopRow };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readShopRow(db: D1Database, id: string): Promise<ShopRow | null> {
  return db.prepare("SELECT * FROM shops WHERE id = ? AND disconnected_at IS NULL").bind(id).first<ShopRow>();
}

/** Claims the refresh lease in D1. Two isolates can never rotate the same token. */
async function claimRefreshLease(db: D1Database, shopId: string, lease: string, staleBefore: string): Promise<boolean> {
  const row = await db
    .prepare(
      "UPDATE shops SET refresh_lock = ? WHERE id = ? AND (refresh_lock IS NULL OR refresh_lock < ?) RETURNING id",
    )
    .bind(lease, shopId, staleBefore)
    .first<{ id: string }>();
  return Boolean(row?.id);
}

async function releaseRefreshLease(db: D1Database, shopId: string, lease: string): Promise<void> {
  await db.prepare("UPDATE shops SET refresh_lock = NULL WHERE id = ? AND refresh_lock = ?").bind(shopId, lease).run();
}

/**
 * Returns a valid access token, refreshing it through a D1 lease when it is
 * near expiry. The row in D1 — not the caller's snapshot — is authoritative,
 * because another isolate may have rotated the token a moment ago.
 */
export async function ensureAccessToken(
  db: D1Database,
  env: Env,
  shopRow: ShopRow,
  secrets: ShopifySecrets,
): Promise<string> {
  const row = (await readShopRow(db, shopRow.id)) ?? shopRow;
  const expiresAt = row.token_expires_at ? Date.parse(row.token_expires_at) : null;
  const needsRefresh = expiresAt !== null && expiresAt - Date.now() < REFRESH_MARGIN_MS;
  if (!needsRefresh) {
    if (!row.access_token_enc) {
      throw new ShopConnectionError("not_connected", "Store is not connected. Connect it again in CodFlow DZ.");
    }
    return decryptSecret(secrets.encryptionKey, row.access_token_enc);
  }

  if (!row.refresh_token_enc) {
    throw new ShopConnectionError("reconnect_required", "The store session expired. Reconnect the store in CodFlow DZ.");
  }
  const refreshExpiresAt = row.refresh_token_expires_at ? Date.parse(row.refresh_token_expires_at) : null;
  if (refreshExpiresAt !== null && refreshExpiresAt <= Date.now()) {
    throw new ShopConnectionError("reconnect_required", "The store refresh token expired. Reconnect the store in CodFlow DZ.");
  }

  const lease = new Date().toISOString();
  const claimed = await claimRefreshLease(db, row.id, lease, new Date(Date.now() - REFRESH_LEASE_MS).toISOString());
  if (!claimed) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await sleep(500);
      const polled = await readShopRow(db, row.id);
      if (polled?.access_token_enc && polled.access_token_enc !== row.access_token_enc) {
        const expires = polled.token_expires_at ? Date.parse(polled.token_expires_at) : null;
        if (expires === null || expires - Date.now() > REFRESH_MARGIN_MS) {
          return decryptSecret(secrets.encryptionKey, polled.access_token_enc);
        }
      }
    }
    throw new ShopConnectionError("refresh_in_progress", "The store token is being refreshed. Try again in a few seconds.");
  }

  try {
    const current = (await readShopRow(db, row.id)) ?? row;
    if (current.access_token_enc && current.access_token_enc !== row.access_token_enc) {
      const expires = current.token_expires_at ? Date.parse(current.token_expires_at) : null;
      if (expires === null || expires - Date.now() > REFRESH_MARGIN_MS) {
        return decryptSecret(secrets.encryptionKey, current.access_token_enc);
      }
    }

    const refresh = await decryptSecret(secrets.encryptionKey, current.refresh_token_enc ?? row.refresh_token_enc);
    const data = await refreshAccessToken(env, current.shop_domain, refresh);
    if (!data.access_token) throw new Error("Refresh returned no token");
    const encryptedAccess = await encryptSecret(secrets.encryptionKey, data.access_token);
    const encryptedRefresh = data.refresh_token
      ? await encryptSecret(secrets.encryptionKey, data.refresh_token)
      : current.refresh_token_enc;
    const newExpiry = data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null;
    const newRefreshExpiry = data.refresh_token_expires_in
      ? new Date(Date.now() + data.refresh_token_expires_in * 1000).toISOString()
      : current.refresh_token_expires_at;
    await db
      .prepare(
        "UPDATE shops SET access_token_enc = ?, refresh_token_enc = ?, token_expires_at = ?, refresh_token_expires_at = ?, scope = ?, refresh_lock = NULL WHERE id = ?",
      )
      .bind(encryptedAccess, encryptedRefresh, newExpiry, newRefreshExpiry, data.scope ?? current.scope, row.id)
      .run();
    return data.access_token;
  } catch (error) {
    if (error instanceof ShopConnectionError) {
      await db
        .prepare(
          "UPDATE shops SET access_token_enc = NULL, refresh_token_enc = NULL, token_expires_at = NULL, refresh_token_expires_at = NULL, refresh_lock = NULL WHERE id = ?",
        )
        .bind(row.id)
        .run();
      throw error;
    }
    await releaseRefreshLease(db, row.id, lease);
    throw error;
  }
}

export type ShopIdentity = { name: string; currencyCode: string; myshopifyDomain: string };

export async function fetchShopIdentity(
  env: Env,
  shop: string,
  accessToken: string,
): Promise<ShopIdentity | null> {
  const { data } = await shopifyGraphql<{ shop: ShopIdentity }>(
    shop,
    accessToken,
    apiVersion(env),
    `query ShopIdentity { shop { name currencyCode myshopifyDomain } }`,
  );
  return data?.shop ?? null;
}

export type VariantResult = {
  id: string;
  title: string;
  price: string;
  availableForSale: boolean;
  product: {
    id: string;
    title: string;
    handle: string;
    featuredImage: { url: string } | null;
  };
};

export async function fetchVariant(
  env: Env,
  shop: string,
  accessToken: string,
  variantGid: string,
): Promise<VariantResult | null> {
  const { data, errors } = await shopifyGraphql<{ productVariant: VariantResult | null }>(
    shop,
    accessToken,
    apiVersion(env),
    `query Variant($id: ID!) {
      productVariant(id: $id) {
        id
        title
        price
        availableForSale
        product { id title handle featuredImage { url } }
      }
    }`,
    { id: variantGid },
  );
  if (errors.length) throw new Error(errors[0].message);
  return data?.productVariant ?? null;
}

export async function listProducts(
  env: Env,
  shop: string,
  accessToken: string,
  search?: string,
): Promise<{ id: string; title: string; handle: string; image: string | null; variants: { id: string; title: string; price: string }[] }[]> {
  const { data, errors } = await shopifyGraphql<{
    products: {
      edges: {
        node: {
          id: string;
          title: string;
          handle: string;
          featuredImage: { url: string } | null;
          variants: { edges: { node: { id: string; title: string; price: string } }[] };
        };
      }[];
    };
  }>(
    shop,
    accessToken,
    apiVersion(env),
    `query Products($query: String) {
      products(first: 20, query: $query, sortKey: TITLE) {
        edges { node { id title handle featuredImage { url }
          variants(first: 20) { edges { node { id title price } } } } }
      }
    }`,
    { query: search ? `title:*${search}*` : null },
  );
  if (errors.length) throw new Error(errors[0].message);
  return (data?.products.edges ?? []).map(({ node }) => ({
    id: node.id,
    title: node.title,
    handle: node.handle,
    image: node.featuredImage?.url ?? null,
    variants: node.variants.edges.map((v) => v.node),
  }));
}
