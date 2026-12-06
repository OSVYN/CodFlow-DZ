import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { defaultConfig } from "../src/shared/defaults";
import type { FormConfig } from "../src/shared/types";
import { publicRoutes } from "../src/worker/routes/public";
import { getFormByPublicId } from "../src/worker/db";

const PUBLIC_ID = "AbC123xyz789";

type Row = Record<string, unknown>;

const formRow = (over: Row = {}) => ({
  id: "form-row-id",
  public_id: PUBLIC_ID,
  user_id: "user-1",
  shop_id: null,
  name: "Alger COD",
  status: "active",
  template_id: "classic",
  language: "fr",
  display_mode: "embedded",
  config_json: JSON.stringify({
    ...defaultConfig(),
    product: { ...defaultConfig().product, title: "Burner Espresso", manualPriceCents: 200_000 },
    delivery: {
      ...defaultConfig().delivery,
      defaultHome: 600_00,
      defaultDesk: 400_00,
      perWilaya: { "31": { home: 900_00 } },
    },
    offers: [
      {
        id: "tier",
        name: "Buy 3",
        type: "quantity_tier",
        active: true,
        priority: 0,
        minQty: 3,
        maxQty: null,
        tiers: [{ minQty: 3, unitPrice: 180_000 }],
        bundleQty: null,
        bundlePrice: null,
        value: 0,
        buyX: null,
        getY: null,
        startsAt: null,
        endsAt: null,
        combineWithCoupon: true,
      },
    ],
  } satisfies FormConfig),
  export_version: 1,
  created_at: "2026-05-01T00:00:00.000Z",
  updated_at: "2026-05-01T00:00:00.000Z",
  ...over,
});

const couponRow = (over: Row = {}) => ({
  id: "coupon-1",
  form_id: "form-row-id",
  code: "WELCOME10",
  type: "percent",
  value: 1000,
  min_qty: null,
  min_subtotal: null,
  starts_at: null,
  ends_at: null,
  active: 1,
  ...over,
});

function fakeDb(options: { form?: Row | null; coupon?: Row | null; rateCount?: number } = {}) {
  const form = options.form === undefined ? formRow() : options.form;
  const coupon = options.coupon === undefined ? null : options.coupon;
  const writes: string[] = [];
  const statement = (sql: string) => ({
    bind: () => ({
      first: async () => {
        if (sql.includes("FROM forms")) return form;
        if (sql.includes("FROM coupons")) return coupon;
        if (sql.includes("rate_limits")) return { count: options.rateCount ?? 1 };
        if (sql.includes("FROM shops")) return null;
        return null;
      },
      all: async () => ({ results: [] }),
      run: async () => {
        writes.push(sql);
        return { success: true, meta: { changes: 1 } };
      },
    }),
  });
  return {
    writes,
    prepare: (sql: string) => statement(sql),
    batch: async () => [],
    exec: async () => ({ count: 0, duration: 0 }),
  };
}

const env = (db: ReturnType<typeof fakeDb>) => ({
  DB: db,
  APP_URL: "https://forms.example.com",
  SHOPIFY_API_KEY: "test-key",
  SHOPIFY_API_SECRET: "test-shopify-secret",
  SHOPIFY_API_VERSION: "2026-01",
  SIGNING_SECRET: "test-signing-secret",
  TOKEN_ENCRYPTION_KEY: Buffer.from(new Uint8Array(32).fill(7)).toString("base64"),
  ASSETS: {} as Fetcher,
});

const app = () => {
  const instance = new Hono();
  instance.route("/api/public", publicRoutes);
  return instance;
};

const post = (path: string, body: unknown, db = fakeDb()) =>
  app().fetch(
    new Request(`https://forms.example.com/api/public${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "41.100.1.1" },
      body: JSON.stringify(body),
    }),
    env(db),
  );

describe("public form endpoint", () => {
  it("serves the published form with its delivery settings and active offers", async () => {
    const db = fakeDb();
    const res = await app().fetch(new Request(`https://forms.example.com/api/public/forms/${PUBLIC_ID}`), env(db));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { publicId: string; product: { title: string }; delivery: { defaultHome: number }; offers: { id: string }[] };
    expect(body.publicId).toBe(PUBLIC_ID);
    expect(body.product.title).toBe("Burner Espresso");
    expect(body.delivery.defaultHome).toBe(600_00);
    expect(body.offers.map((o) => o.id)).toContain("tier");
  });

  it("hides a draft form and reports an unknown key as 404", async () => {
    const draft = await app().fetch(
      new Request(`https://forms.example.com/api/public/forms/${PUBLIC_ID}`),
      env(fakeDb({ form: formRow({ status: "draft" }) })),
    );
    expect(draft.status).toBe(404);
    const missing = await app().fetch(
      new Request("https://forms.example.com/api/public/forms/doesNotExist1"),
      env(fakeDb({ form: null })),
    );
    expect(missing.status).toBe(404);
  });

  it("rejects an invalid wilaya and an over-limit quantity on quote", async () => {
    const badWilaya = await post("/quote", { formId: PUBLIC_ID, quantity: 1, wilaya: 70, method: "home" });
    expect(badWilaya.status).toBe(400);
    const badQty = await post("/quote", { formId: PUBLIC_ID, quantity: 99, wilaya: 16, method: "home" });
    expect(badQty.status).toBe(400);
  });

  it("returns a priced breakdown for the configured wilaya rate and tier offer", async () => {
    const res = await post("/quote", { formId: PUBLIC_ID, quantity: 3, wilaya: 31, commune: null, method: "home" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      breakdown: { subtotalCents: number; offerDiscountCents: number; deliveryCents: number; totalCents: number };
      product: { title: string };
    };
    expect(body.breakdown.subtotalCents).toBe(600_000);
    expect(body.breakdown.offerDiscountCents).toBe(60_000);
    expect(body.breakdown.deliveryCents).toBe(900_00);
    expect(body.breakdown.totalCents).toBe(540_000 + 900_00);
  });

  it("applies a coupon from the database and refuses an unknown code", async () => {
    const withCoupon = await post(
      "/quote",
      { formId: PUBLIC_ID, quantity: 2, wilaya: 16, method: "home", couponCode: "WELCOME10" },
      fakeDb({ coupon: couponRow() }),
    );
    expect(withCoupon.status).toBe(200);
    const body = (await withCoupon.json()) as { breakdown: { couponDiscountCents: number; totalCents: number } };
    expect(body.breakdown.couponDiscountCents).toBe(40_000);
    expect(body.breakdown.totalCents).toBe(360_000 + 600_00);

    const unknown = await post(
      "/quote",
      { formId: PUBLIC_ID, quantity: 2, wilaya: 16, method: "home", couponCode: "NOPE" },
      fakeDb({ coupon: null }),
    );
    expect(unknown.status).toBe(200);
    const unknownBody = (await unknown.json()) as { breakdown: { couponDiscountCents: number; couponError: { code: string } } };
    expect(unknownBody.breakdown.couponDiscountCents).toBe(0);
    expect(unknownBody.breakdown.couponError.code).toBe("coupon_invalid");
  });

  it("serves the commune list for a wilaya and refuses an out-of-range one", async () => {
    const ok = await app().fetch(new Request("https://forms.example.com/api/public/communes?wilaya=16"), env(fakeDb()));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { communes: { fr: string; ar: string }[] };
    expect(body.communes.map((c) => c.fr)).toContain("Hydra");
    expect(body.communes[0].ar.length).toBeGreaterThan(0);

    const bad = await app().fetch(new Request("https://forms.example.com/api/public/communes?wilaya=70"), env(fakeDb()));
    expect(bad.status).toBe(400);
  });

  it("returns 429 once the quote rate limit is used up", async () => {
    const res = await post("/quote", { formId: PUBLIC_ID, quantity: 1, wilaya: 16, method: "home" }, fakeDb({ rateCount: 9999 }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
  });

  it("does not leak a form whose key does not exist when quoting", async () => {
    const res = await post("/quote", { formId: "nope1234", quantity: 1, wilaya: 16, method: "home" }, fakeDb({ form: null }));
    expect(res.status).toBe(404);
  });
});

describe("form lookup helper", () => {
  it("returns null for an unknown public id", async () => {
    expect(await getFormByPublicId(fakeDb({ form: null }) as unknown as D1Database, "missing001")).toBeNull();
  });
});
