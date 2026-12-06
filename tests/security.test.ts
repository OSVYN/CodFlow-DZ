import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultConfig } from "../src/shared/defaults";
import type { FormRecord, PriceBreakdown } from "../src/shared/types";
import { publicRoutes } from "../src/worker/routes/public";
import { buildThemeZip, renderSection, renderSnippet } from "../src/worker/export";
import { createShopifyOrder, type OrderContext } from "../src/worker/orders";
import { exchangeCode, refreshAccessToken } from "../src/worker/shopify";

const PUBLIC_ID = "AbC123xyz789";

const formRecord = (): FormRecord => ({
  id: "form-row-id",
  publicId: PUBLIC_ID,
  shopId: "shop-row-id",
  name: "Alger COD",
  status: "active",
  templateId: "classic",
  language: "fr",
  displayMode: "embedded",
  config: defaultConfig(),
  exportVersion: 3,
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
});

function fakeDb(options: { form?: Record<string, unknown> | null; shopDomain?: string | null } = {}) {
  const form =
    options.form === undefined
      ? {
          id: "form-row-id",
          public_id: PUBLIC_ID,
          user_id: "user-1",
          shop_id: "shop-row-id",
          name: "Alger COD",
          status: "active",
          template_id: "classic",
          language: "fr",
          display_mode: "embedded",
          config_json: JSON.stringify(defaultConfig()),
          export_version: 1,
          created_at: "2026-05-01T00:00:00.000Z",
          updated_at: "2026-05-01T00:00:00.000Z",
        }
      : options.form;
  const shop = options.shopDomain ? { id: "shop-row-id", shop_domain: options.shopDomain } : null;
  const prepare = (sql: string) => ({
    bind: (...args: unknown[]) => ({
      first: async () => {
        if (sql.includes("FROM shops")) return shop && args[0] === shop.shop_domain ? shop : null;
        if (sql.includes("FROM forms")) return form;
        if (sql.includes("rate_limits")) return { count: 1 };
        return null;
      },
      all: async () => ({ results: [] }),
      run: async () => ({ success: true, meta: { changes: 1 } }),
    }),
  });
  return {
    prepare,
    batch: async () => [],
    exec: async () => ({ count: 0, duration: 0 }),
  };
}

const env = (db: ReturnType<typeof fakeDb>) => ({
  DB: db,
  APP_URL: "https://forms.example.com",
  PUBLIC_ALLOWED_ORIGINS: "https://shop.example.dz",
  SHOPIFY_API_KEY: "test-key",
  SHOPIFY_API_SECRET: "test-shopify-secret",
  SHOPIFY_API_VERSION: "2026-01",
  SIGNING_SECRET: "test-signing-secret",
  TOKEN_ENCRYPTION_KEY: Buffer.from(new Uint8Array(32).fill(7)).toString("base64"),
  ASSETS: {} as Fetcher,
});

const postedBodies = (mock: { mock: { calls: unknown[][] } }): string[] =>
  mock.mock.calls.map((call) => String((call[1] as RequestInit | undefined)?.body ?? ""));

const app = () => {
  const instance = new Hono();
  instance.route("/api/public", publicRoutes);
  return instance;
};

const get = (origin: string, db = fakeDb()) =>
  app().fetch(
    new Request(`https://forms.example.com/api/public/forms/${PUBLIC_ID}`, { headers: { origin } }),
    env(db),
  );

describe("public CORS policy", () => {
  it("never echoes an arbitrary origin", async () => {
    const res = await get("https://evil.example");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("vary")).toContain("origin");
  });

  it("allows the app origin and a configured storefront origin", async () => {
    expect((await get("https://forms.example.com")).headers.get("access-control-allow-origin")).toBe(
      "https://forms.example.com",
    );
    expect((await get("https://shop.example.dz")).headers.get("access-control-allow-origin")).toBe(
      "https://shop.example.dz",
    );
  });

  it("allows a connected myshopify origin and refuses an unconnected one", async () => {
    const connected = await get("https://demo.myshopify.com", fakeDb({ shopDomain: "demo.myshopify.com" }));
    expect(connected.headers.get("access-control-allow-origin")).toBe("https://demo.myshopify.com");
    const stranger = await get("https://other.myshopify.com", fakeDb({ shopDomain: "demo.myshopify.com" }));
    expect(stranger.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("rejects a preflight from an unlisted origin", async () => {
    const res = await app().fetch(
      new Request(`https://forms.example.com/api/public/forms/${PUBLIC_ID}`, {
        method: "OPTIONS",
        headers: { origin: "https://evil.example", "access-control-request-method": "POST" },
      }),
      env(fakeDb()),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("expiring offline tokens", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for expiring offline tokens on exchange and keeps the refresh lifetime", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          access_token: "shpat_new",
          scope: "read_products,write_orders",
          expires_in: 3600,
          refresh_token: "shprt_new",
          refresh_token_expires_in: 7_776_000,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await exchangeCode(env(fakeDb()) as never, "demo.myshopify.com", "code-1");
    const body = JSON.parse(String(postedBodies(fetchMock)[0]));
    expect(body.expiring).toBe("1");
    expect(body.code).toBe("code-1");
    expect(data.refresh_token_expires_in).toBe(7_776_000);
  });

  it("rotates through the refresh_token grant with expiring=1", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: "shpat_2", expires_in: 3600, refresh_token: "shprt_2" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await refreshAccessToken(env(fakeDb()) as never, "demo.myshopify.com", "shprt_1");
    const body = JSON.parse(String(postedBodies(fetchMock)[0]));
    expect(body.grant_type).toBe("refresh_token");
    expect(body.refresh_token).toBe("shprt_1");
    expect(body.expiring).toBe("1");
    expect(data.refresh_token).toBe("shprt_2");
  });
});

describe("exported install code", () => {
  it("carries the public id and app origin but no credentials", () => {
    const form = formRecord();
    const pieces = [renderSection(form, "https://forms.example.com"), renderSnippet(form, "https://forms.example.com")];
    for (const html of pieces) {
      expect(html).toContain(PUBLIC_ID);
      expect(html).toContain("https://forms.example.com");
      expect(html).not.toContain("shpat_");
      expect(html).not.toContain("shprt_");
      expect(html).not.toContain("SHOPIFY_API_SECRET");
      expect(html).not.toContain("TOKEN_ENCRYPTION_KEY");
    }
    const zipText = new TextDecoder().decode(buildThemeZip(form, "https://forms.example.com"));
    expect(zipText).toContain(PUBLIC_ID);
    expect(zipText).not.toContain("test-shopify-secret");
  });
});

describe("order total verification", () => {
  const breakdown = (): PriceBreakdown => ({
    currency: "DZD",
    unitPriceCents: 200_000,
    quantity: 1,
    subtotalCents: 200_000,
    offerDiscountCents: 0,
    couponDiscountCents: 0,
    merchandiseCents: 200_000,
    deliveryCents: 60_000,
    totalCents: 260_000,
    freeDelivery: false,
    appliedOffer: null,
    appliedCoupon: null,
    couponError: null,
  });

  const ctx: OrderContext = {
    formName: "Alger COD",
    formPublicId: PUBLIC_ID,
    wilayaName: "Alger",
    wilayaCode: 16,
    commune: "Hydra",
    method: "home",
    customer: { fullName: "Yacine Belaid", phone: "0551234567", address: "Rue 1" },
    quantity: 1,
    variantGid: "gid://shopify/ProductVariant/1",
    idempotencyKey: "idem-1",
    couponCode: null,
    offerName: null,
    deliveryFeeCents: 60_000,
  };

  const respondWithTotal = (amount: string) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: {
              orderCreate: {
                order: { id: "gid://shopify/Order/9", name: "#1009", totalPriceSet: { shopMoney: { amount, currencyCode: "DZD" } } },
                userErrors: [],
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports a stored total that differs from the quoted total as a mismatch, not a success", async () => {
    respondWithTotal("2000.00");
    const result = await createShopifyOrder(env(fakeDb()) as never, "demo.myshopify.com", "shpat_x", breakdown(), ctx);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.kind).toBe("total_mismatch");
    if (result.kind !== "total_mismatch") throw new Error("unreachable");
    expect(result.expectedCents).toBe(260_000);
    expect(result.actualCents).toBe(200_000);
    expect(result.name).toBe("#1009");
  });

  it("accepts an order whose total matches exactly", async () => {
    respondWithTotal("2600.00");
    const result = await createShopifyOrder(env(fakeDb()) as never, "demo.myshopify.com", "shpat_x", breakdown(), ctx);
    expect(result).toMatchObject({ ok: true, name: "#1009" });
  });
});
