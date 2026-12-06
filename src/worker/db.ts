import type { FormConfig, FormRecord, FormStatus, Lang, DisplayMode, Coupon, ShopRecord } from "../shared/types";
import { defaultConfig } from "../shared/defaults";
import { hmacHex, randomToken } from "./crypto";

export type FormRow = {
  id: string;
  public_id: string;
  user_id: string;
  shop_id: string | null;
  name: string;
  status: FormStatus;
  template_id: string;
  language: Lang;
  display_mode: DisplayMode;
  config_json: string;
  export_version: number;
  created_at: string;
  updated_at: string;
};

export type ShopRow = {
  id: string;
  user_id: string;
  shop_domain: string;
  shop_name: string | null;
  currency_code: string | null;
  scope: string | null;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  refresh_lock: string | null;
  connected_at: string;
  disconnected_at: string | null;
};

export function parseConfig(json: string): FormConfig {
  try {
    const parsed = JSON.parse(json) as Partial<FormConfig>;
    return { ...defaultConfig(), ...parsed } as FormConfig;
  } catch {
    return defaultConfig();
  }
}

export function toFormRecord(row: FormRow): FormRecord {
  return {
    id: row.id,
    publicId: row.public_id,
    shopId: row.shop_id ?? null,
    name: row.name,
    status: row.status,
    templateId: row.template_id,
    language: row.language,
    displayMode: row.display_mode,
    config: parseConfig(row.config_json),
    exportVersion: row.export_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toShopRecord(row: ShopRow): ShopRecord {
  const expiresAt = row.token_expires_at ? Date.parse(row.token_expires_at) : null;
  return {
    id: row.id,
    shopDomain: row.shop_domain,
    shopName: row.shop_name,
    currencyCode: row.currency_code,
    scope: row.scope,
    connectedAt: row.connected_at,
    tokenExpired: expiresAt !== null && expiresAt <= Date.now(),
  };
}

export async function getFormOwned(db: D1Database, id: string, userId: string): Promise<FormRecord | null> {
  const row = await db
    .prepare("SELECT * FROM forms WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .first<FormRow>();
  return row ? toFormRecord(row) : null;
}

export async function getFormByPublicId(db: D1Database, publicId: string): Promise<FormRow | null> {
  return db.prepare("SELECT * FROM forms WHERE public_id = ?").bind(publicId).first<FormRow>();
}

/**
 * Every connected store of a user, oldest first. The order is stable but is
 * never used to pick a form's store: forms resolve their store through
 * `forms.shop_id` only.
 */
export async function listShopsForUser(db: D1Database, userId: string): Promise<ShopRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM shops WHERE user_id = ? AND disconnected_at IS NULL ORDER BY connected_at ASC")
    .bind(userId)
    .all<ShopRow>();
  return results ?? [];
}

/** A shop row, but only when it belongs to the given user and is connected. */
export async function getShopOwned(db: D1Database, shopId: string, userId: string): Promise<ShopRow | null> {
  return db
    .prepare("SELECT * FROM shops WHERE id = ? AND user_id = ? AND disconnected_at IS NULL")
    .bind(shopId, userId)
    .first<ShopRow>();
}

/** Connected store by Shopify domain, used to allow storefront origins. */
export async function getShopByDomain(db: D1Database, domain: string): Promise<ShopRow | null> {
  return db
    .prepare("SELECT * FROM shops WHERE shop_domain = ? AND disconnected_at IS NULL")
    .bind(domain)
    .first<ShopRow>();
}

export function newPublicId(): string {
  return randomToken(9).replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || randomToken(12);
}

type CouponRow = {
  id: string;
  form_id: string;
  code: string;
  type: Coupon["type"];
  value: number;
  min_qty: number | null;
  min_subtotal: number | null;
  starts_at: string | null;
  ends_at: string | null;
  active: number;
  usage_limit: number | null;
  used_count: number;
  created_at: string;
};

export function toCoupon(row: CouponRow): Coupon {
  return {
    id: row.id,
    formId: row.form_id,
    code: row.code,
    type: row.type,
    value: row.value,
    minQty: row.min_qty,
    minSubtotal: row.min_subtotal,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    active: row.active === 1,
    usageLimit: row.usage_limit,
    usedCount: row.used_count,
    createdAt: row.created_at,
  };
}

export type CouponRowRaw = CouponRow;

export async function listCoupons(db: D1Database, formId: string): Promise<Coupon[]> {
  const { results } = await db
    .prepare("SELECT * FROM coupons WHERE form_id = ? ORDER BY created_at DESC")
    .bind(formId)
    .all<CouponRow>();
  return (results ?? []).map(toCoupon);
}

/**
 * Fixed-window rate limit backed by D1. Returns the new count for the window.
 * The key is a keyed hash, so raw IPs are never stored.
 */
export async function hitRateLimit(
  db: D1Database,
  signingSecret: string,
  scope: string,
  identity: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; count: number; retryAfter: number }> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSeconds);
  const keyHash = (await hmacHex(signingSecret, `${scope}:${identity}`)).slice(0, 40);
  const bucket = `${keyHash}:${windowStart}`;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket_key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(bucket, windowStart)
    .first<{ count: number }>();
  if (Math.random() < 0.02) {
    await db
      .prepare("DELETE FROM rate_limits WHERE window_start < ?")
      .bind(windowStart - 86_400)
      .run();
  }
  const count = row?.count ?? limit + 1;
  return {
    allowed: count <= limit,
    count,
    retryAfter: Math.max(1, windowStart + windowSeconds - now),
  };
}
