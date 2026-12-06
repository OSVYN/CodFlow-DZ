import { describe, expect, it } from "vitest";
import { defaultConfig, TEMPLATES, configFromTemplate } from "../src/shared/defaults";
import { formConfigSchema, normalizePhone, orderSchema, quoteSchema } from "../src/shared/validation";
import { normalizeShopDomain } from "../src/shared/shop";
import type { FormConfig, FormRecord } from "../src/shared/types";
import { buildThemeZip, renderSection, renderSnippet, safeFileSlug } from "../src/worker/export";
import { createZip } from "../src/worker/zip";
import { newPublicId } from "../src/worker/db";
import {
  base64ToBytes,
  createSignedToken,
  decryptSecret,
  encryptSecret,
  hmacHex,
  pbkdf2Hash,
  safeEqual,
  signPayload,
  verifyPassword,
  verifyPayload,
} from "../src/worker/crypto";
import { verifyOAuthHmac, verifyWebhookHmac } from "../src/worker/shopify";

const form = (over: Partial<FormRecord> = {}): FormRecord => ({
  id: "form-row-id",
  publicId: "AbC123xyz789",
  shopId: "shop-row-id",
  name: "Alger COD form",
  status: "active",
  templateId: "classic",
  language: "fr",
  displayMode: "embedded",
  config: defaultConfig(),
  exportVersion: 1,
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
  ...over,
});

const zipNames = (bytes: Uint8Array): string[] => {
  const text = new TextDecoder("latin1").decode(bytes);
  return [...text.matchAll(/(?:sections|snippets|assets)\/[a-z0-9./-]+\.(?:liquid|js|css)|INSTALLATION\.md/g)].map(
    (m) => m[0],
  );
};

describe("form configuration", () => {
  it("accepts the default config and every shipped template", () => {
    expect(formConfigSchema.safeParse(defaultConfig()).success).toBe(true);
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(2);
    for (const template of TEMPLATES) {
      const parsed = formConfigSchema.safeParse(configFromTemplate(template.id));
      expect(parsed.success, template.id).toBe(true);
    }
  });

  it("rejects forged or out-of-range field values", () => {
    const base = defaultConfig();
    const bad: Partial<FormConfig>[] = [
      { design: { ...base.design, accent: "red" } },
      { settings: { ...base.settings, maxQty: 0 } },
      { settings: { ...base.settings, maxQty: 101 } },
      { delivery: { ...base.delivery, defaultHome: -1 } },
    ];
    for (const patch of bad) {
      expect(formConfigSchema.safeParse({ ...base, ...patch }).success).toBe(false);
    }
  });

  it("produces unique public ids of the expected shape", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newPublicId()));
    expect(ids.size).toBe(500);
    for (const id of ids) {
      expect(id).toMatch(/^[A-Za-z0-9]{8,12}$/);
    }
  });
});

describe("order and quote payloads", () => {
  it("accepts a quote for a real commune and rejects an unknown wilaya", () => {
    expect(
      quoteSchema.safeParse({ formId: "AbC123xyz789", quantity: 2, wilaya: 16, commune: "Hydra", method: "home" }).success,
    ).toBe(true);
    expect(quoteSchema.safeParse({ formId: "AbC123xyz789", quantity: 2, wilaya: 70, method: "home" }).success).toBe(false);
    expect(quoteSchema.safeParse({ formId: "AbC123xyz789", quantity: 0, wilaya: 16, method: "home" }).success).toBe(false);
  });

  it("requires a customer, token and idempotency key for an order", () => {
    const base = {
      formId: "AbC123xyz789",
      quantity: 1,
      wilaya: 16,
      method: "home" as const,
      token: "signed-token-value-long-enough",
      idempotencyKey: "idem-key-1234",
      customer: { fullName: "Amine Test", phone: "0551234567" },
    };
    expect(orderSchema.safeParse(base).success).toBe(true);
    expect(orderSchema.safeParse({ ...base, customer: undefined }).success).toBe(false);
    expect(orderSchema.safeParse({ ...base, honeypot: "bot" }).success).toBe(false);
  });

  it("normalizes Algerian phone numbers and rejects obvious junk", () => {
    expect(normalizePhone("+213 551 23 45 67")).toBe("0551234567");
    expect(normalizePhone("00213 661 23 45 67")).toBe("0661234567");
    expect(normalizePhone("0551-234-567")).toBe("0551234567");
    expect(normalizePhone("213 551 23 45 67")).toBe("0551234567");
    expect(normalizePhone("+213 21 23 45 67")).toBe("021234567");
    expect(normalizePhone("21321234567")).toBe("021234567");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("hello")).toBeNull();
    expect(normalizePhone("0151234567")).toBeNull();
  });
});

describe("shopify domain and signing", () => {
  it("accepts myshopify domains only", () => {
    expect(normalizeShopDomain("demo-store.myshopify.com")).toBe("demo-store.myshopify.com");
    expect(normalizeShopDomain("https://Demo-Store.myshopify.com/admin")).toBe("demo-store.myshopify.com");
    expect(normalizeShopDomain("evil.com")).toBeNull();
    expect(normalizeShopDomain("demo-store.myshopify.com.evil.com")).toBeNull();
    expect(normalizeShopDomain("demo.myshopify.com/x")).toBe("demo.myshopify.com");
    expect(normalizeShopDomain("evil.com.myshopify.com.evil.com")).toBeNull();
  });

  it("verifies the OAuth hmac and rejects a tampered query", async () => {
    const secret = "shpss_test_secret";
    const params = new URLSearchParams({
      shop: "demo-store.myshopify.com",
      code: "code-123",
      state: "state-abc",
      timestamp: "1710000000",
    });
    const message = [...params.entries()]
      .filter(([key]) => key !== "hmac" && key !== "signature")
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => `${key}=${value}`)
      .join("&");
    const hmac = await hmacHex(secret, message);
    expect(await verifyOAuthHmac(new URL(`https://app.example/auth/shopify?${params}&hmac=${hmac}`), secret)).toBe(true);
    expect(await verifyOAuthHmac(new URL(`https://app.example/auth/shopify?${params}&hmac=${"0".repeat(64)}`), secret)).toBe(false);
    const tampered = new URLSearchParams(params);
    tampered.set("shop", "attacker.myshopify.com");
    expect(await verifyOAuthHmac(new URL(`https://app.example/auth/shopify?${tampered}&hmac=${hmac}`), secret)).toBe(false);
  });

  it("verifies webhook hmac over the raw body", async () => {
    const secret = "shpss_test_secret";
    const body = JSON.stringify({ id: 1 });
    const bytes = new TextEncoder().encode(body);
    const digest = await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), bytes);
    const header = btoa(String.fromCharCode(...new Uint8Array(digest)));
    expect(await verifyWebhookHmac(body, header, secret)).toBe(true);
    expect(await verifyWebhookHmac(body, header, "other-secret")).toBe(false);
    expect(await verifyWebhookHmac(`${body} `, header, secret)).toBe(false);
    expect(await verifyWebhookHmac(body, undefined, secret)).toBe(false);
  });
});

describe("secrets and tokens", () => {
  const keyB64 = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");

  it("round-trips an encrypted Shopify token and rejects a wrong key", async () => {
    const encrypted = await encryptSecret(keyB64, "shpat_secret_value");
    expect(encrypted).not.toContain("shpat_secret_value");
    expect(await decryptSecret(keyB64, encrypted)).toBe("shpat_secret_value");
    const otherKey = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
    await expect(decryptSecret(otherKey, encrypted)).rejects.toBeTruthy();
  });

  it("requires the right password and uses a unique salt", async () => {
    const salt = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
    const hash = await pbkdf2Hash("correct horse", base64ToBytes(salt), 100_000);
    expect(await verifyPassword("correct horse", salt, 100_000, hash)).toBe(true);
    expect(await verifyPassword("wrong horse", salt, 100_000, hash)).toBe(false);
    const salt2 = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
    expect(await pbkdf2Hash("correct horse", base64ToBytes(salt2), 100_000)).not.toBe(hash);
  });

  it("rejects expired and tampered signed tokens", async () => {
    const secret = "signing-secret";
    const good = await signPayload(secret, { f: "AbC123", t: 1000, exp: Date.now() + 60_000 });
    expect(await verifyPayload(secret, good)).toMatchObject({ f: "AbC123", t: 1000 });
    expect(await verifyPayload("other-secret", good)).toBeNull();
    const expired = await createSignedToken(secret, { f: "AbC123" }, -1000);
    expect(await verifyPayload(secret, expired)).toBeNull();
    const [, sig] = good.split(".");
    const forgedBody = Buffer.from(JSON.stringify({ f: "Zzz999", t: 1, exp: Date.now() + 60_000 })).toString("base64url");
    expect(await verifyPayload(secret, `${forgedBody}.${sig}`)).toBeNull();
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abc")).toBe(true);
  });
});

describe("export package", () => {
  it("renders the section and snippet with the form key and origin", () => {
    const section = renderSection(form(), "https://forms.example.com");
    expect(section).toContain("AbC123xyz789");
    expect(section).toContain('data-codflow-origin="https://forms.example.com"');
    expect(section).toContain("{% schema %}");
    const snippet = renderSnippet(form(), "https://forms.example.com");
    expect(snippet).toContain("data-codflow-form=\"AbC123xyz789\"");
    expect(snippet).toContain("codflow-form.js");
  });

  it("builds a valid zip with all five files", async () => {
    const bytes = buildThemeZip(form(), "https://forms.example.com");
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const names = new Set(zipNames(bytes));
    for (const name of ["sections/codflow-form.liquid", "snippets/codflow-form.liquid", "assets/codflow-form.js", "assets/codflow-form.css", "INSTALLATION.md"]) {
      expect(names.has(name), name).toBe(true);
    }
    const err = await createZip([]);
    expect(err).toBeInstanceOf(Uint8Array);
  });

  it("slugifies the download file name", () => {
    expect(safeFileSlug("Alger COD form #1 / promo")).toBe("alger-cod-form-1-promo");
    expect(safeFileSlug("###")).toBe("codflow-form");
    expect(safeFileSlug("a".repeat(200)).length).toBe(60);
  });
});
