import { describe, expect, it } from "vitest";
import { defaultConfig } from "../src/shared/defaults";
import {
  bestOffer,
  couponDiscountFor,
  deliveryFeeFor,
  offerDiscount,
  priceOrder,
  shopifyUnitPrice,
  type PriceParams,
} from "../src/shared/pricing";
import type { CouponRule, DeliverySettings, Offer, PriceBreakdown } from "../src/shared/types";

const NOW = new Date("2026-05-01T12:00:00.000Z");

const delivery = (over: Partial<DeliverySettings> = {}): DeliverySettings => ({
  ...defaultConfig().delivery,
  currency: "DZD",
  methodHome: true,
  methodDesk: true,
  defaultHome: 600_00,
  defaultDesk: 400_00,
  perWilaya: {},
  communeOverrides: {},
  freeOver: null,
  ...over,
});

const offer = (over: Partial<Offer> = {}): Offer => ({
  id: "offer-1",
  name: "Offer",
  type: "fixed",
  active: true,
  priority: 0,
  minQty: 1,
  maxQty: null,
  tiers: [],
  bundleQty: null,
  bundlePrice: null,
  value: 0,
  buyX: null,
  getY: null,
  startsAt: null,
  endsAt: null,
  combineWithCoupon: true,
  ...over,
});

const coupon = (over: Partial<CouponRule> = {}): CouponRule => ({
  id: "c1",
  code: "WELCOME10",
  type: "percent",
  value: 1000,
  minQty: null,
  minSubtotal: null,
  startsAt: null,
  endsAt: null,
  ...over,
});

const params = (over: Partial<PriceParams> = {}): PriceParams => ({
  currency: "DZD",
  unitPriceCents: 200_000,
  quantity: 1,
  wilaya: 16,
  commune: null,
  method: "home",
  delivery: delivery(),
  offers: [],
  coupon: null,
  maxQty: 10,
  methodEnabled: true,
  now: NOW,
  ...over,
});

const ok = (result: ReturnType<typeof priceOrder>): PriceBreakdown => {
  if (!result.ok) throw new Error(`expected success, got ${result.code}: ${result.message}`);
  return result.breakdown;
};

describe("product price and quantity", () => {
  it("charges unit price times quantity plus delivery", () => {
    const b = ok(priceOrder(params({ quantity: 3 })));
    expect(b.unitPriceCents).toBe(200_000);
    expect(b.quantity).toBe(3);
    expect(b.subtotalCents).toBe(600_000);
    expect(b.deliveryCents).toBe(600_00);
    expect(b.totalCents).toBe(660_000);
    expect(b.merchandiseCents).toBe(600_000);
  });

  it("rejects quantity below 1 and above the form maximum", () => {
    expect(priceOrder(params({ quantity: 0 }))).toMatchObject({ ok: false, code: "quantity" });
    expect(priceOrder(params({ quantity: 11, maxQty: 10 }))).toMatchObject({ ok: false, code: "quantity" });
  });

  it("accepts the boundary quantities 1 and maxQty", () => {
    expect(ok(priceOrder(params({ quantity: 1 }))).quantity).toBe(1);
    expect(ok(priceOrder(params({ quantity: 10, maxQty: 10 }))).quantity).toBe(10);
  });

  it("keeps every amount an integer number of cents", () => {
    const b = ok(priceOrder(params({ quantity: 2, offers: [offer({ type: "percent", value: 333 })] })));
    for (const value of [b.subtotalCents, b.offerDiscountCents, b.merchandiseCents, b.deliveryCents, b.totalCents]) {
      expect(Number.isInteger(value)).toBe(true);
    }
    expect(b.totalCents).toBe(b.merchandiseCents + b.deliveryCents);
  });
});

describe("offers", () => {
  it("applies a quantity tier unit price", () => {
    const tiered = offer({ type: "quantity_tier", tiers: [{ minQty: 3, unitPrice: 180_000 }] });
    expect(offerDiscount(tiered, 200_000, 2)).toBe(0);
    expect(offerDiscount(tiered, 200_000, 3)).toBe(60_000);
    const b = ok(priceOrder(params({ quantity: 3, offers: [tiered] })));
    expect(b.offerDiscountCents).toBe(60_000);
    expect(b.merchandiseCents).toBe(540_000);
    expect(b.appliedOffer?.id).toBe("offer-1");
  });

  it("picks the deepest matching tier", () => {
    const tiered = offer({
      type: "quantity_tier",
      tiers: [
        { minQty: 2, unitPrice: 190_000 },
        { minQty: 4, unitPrice: 170_000 },
      ],
    });
    expect(offerDiscount(tiered, 200_000, 4)).toBe(120_000);
  });

  it("applies a bundle price to whole groups only", () => {
    const bundle = offer({ type: "bundle", bundleQty: 2, bundlePrice: 350_000 });
    expect(offerDiscount(bundle, 200_000, 1)).toBe(0);
    expect(offerDiscount(bundle, 200_000, 3)).toBe(50_000);
    expect(offerDiscount(bundle, 200_000, 4)).toBe(100_000);
  });

  it("applies a fixed amount off, capped at the subtotal", () => {
    expect(offerDiscount(offer({ type: "fixed", value: 30_000 }), 200_000, 2)).toBe(30_000);
    expect(offerDiscount(offer({ type: "fixed", value: 900_000 }), 200_000, 2)).toBe(400_000);
  });

  it("applies a percent off in basis points", () => {
    expect(offerDiscount(offer({ type: "percent", value: 2500 }), 200_000, 2)).toBe(100_000);
    expect(offerDiscount(offer({ type: "percent", value: 20_000 }), 200_000, 2)).toBe(400_000);
  });

  it("applies buy X get Y free", () => {
    const bxgy = offer({ type: "bxgy", buyX: 2, getY: 1 });
    expect(offerDiscount(bxgy, 200_000, 2)).toBe(0);
    expect(offerDiscount(bxgy, 200_000, 3)).toBe(200_000);
    expect(offerDiscount(bxgy, 200_000, 6)).toBe(400_000);
  });

  it("ignores inactive offers, offers outside their window and quantities outside the range", () => {
    const base = offer({ type: "fixed", value: 50_000 });
    expect(bestOffer([{ ...base, active: false }], 200_000, 2, NOW)).toBeNull();
    expect(bestOffer([{ ...base, startsAt: "2026-06-01T00:00:00.000Z" }], 200_000, 2, NOW)).toBeNull();
    expect(bestOffer([{ ...base, endsAt: "2026-04-01T00:00:00.000Z" }], 200_000, 2, NOW)).toBeNull();
    expect(bestOffer([{ ...base, minQty: 5 }], 200_000, 2, NOW)).toBeNull();
    expect(bestOffer([{ ...base, maxQty: 1 }], 200_000, 2, NOW)).toBeNull();
  });

  it("chooses the largest discount and breaks ties by priority", () => {
    const small = offer({ id: "small", type: "fixed", value: 10_000, priority: 0 });
    const big = offer({ id: "big", type: "fixed", value: 40_000, priority: 5 });
    expect(bestOffer([small, big], 200_000, 2, NOW)?.offer.id).toBe("big");
    const first = offer({ id: "first", type: "fixed", value: 10_000, priority: 3 });
    const second = offer({ id: "second", type: "fixed", value: 10_000, priority: 1 });
    expect(bestOffer([first, second], 200_000, 2, NOW)?.offer.id).toBe("second");
  });
});

describe("coupons", () => {
  it("applies a percent coupon to the post-offer merchandise total", () => {
    const b = ok(
      priceOrder(
        params({
          quantity: 2,
          offers: [offer({ type: "fixed", value: 40_000 })],
          coupon: coupon({ value: 1000 }),
        }),
      ),
    );
    expect(b.offerDiscountCents).toBe(40_000);
    expect(b.couponDiscountCents).toBe(36_000);
    expect(b.merchandiseCents).toBe(324_000);
    expect(b.appliedCoupon).toBe("WELCOME10");
  });

  it("applies a fixed coupon and caps it at the merchandise total", () => {
    const b = ok(priceOrder(params({ quantity: 1, unitPriceCents: 100_00, coupon: coupon({ type: "fixed", value: 500_00 }) })));
    expect(b.couponDiscountCents).toBe(100_00);
    expect(b.merchandiseCents).toBe(0);
    expect(b.totalCents).toBe(b.deliveryCents);
  });

  it("makes delivery free without touching the merchandise total", () => {
    const b = ok(priceOrder(params({ coupon: coupon({ type: "free_delivery" }) })));
    expect(b.couponDiscountCents).toBe(0);
    expect(b.deliveryCents).toBe(0);
    expect(b.freeDelivery).toBe(true);
    expect(b.totalCents).toBe(200_000);
  });

  it("rejects expired, below-minimum and too-small orders without losing the order", () => {
    expect(couponDiscountFor(coupon({ endsAt: "2026-04-01T00:00:00.000Z" }), 200_000, 2, NOW)).toMatchObject({
      ok: false,
      code: "coupon_expired",
    });
    expect(couponDiscountFor(coupon({ minQty: 3 }), 200_000, 2, NOW)).toMatchObject({ ok: false, code: "coupon_min_qty" });
    expect(couponDiscountFor(coupon({ minSubtotal: 900_000 }), 200_000, 2, NOW)).toMatchObject({
      ok: false,
      code: "coupon_min_subtotal",
    });
    const b = ok(priceOrder(params({ quantity: 2, coupon: coupon({ minQty: 5 }) })));
    expect(b.couponDiscountCents).toBe(0);
    expect(b.appliedCoupon).toBeNull();
    expect(b.couponError?.code).toBe("coupon_min_qty");
    expect(b.totalCents).toBe(400_000 + 600_00);
  });

  it("refuses a coupon when the winning offer is not combinable", () => {
    const b = ok(
      priceOrder(params({ quantity: 2, offers: [offer({ type: "fixed", value: 40_000, combineWithCoupon: false })], coupon: coupon() })),
    );
    expect(b.offerDiscountCents).toBe(40_000);
    expect(b.couponDiscountCents).toBe(0);
    expect(b.couponError?.code).toBe("coupon_not_combinable");
  });
});

describe("delivery", () => {
  it("uses the wilaya rate and falls back to the default", () => {
    const d = delivery({ perWilaya: { "16": { home: 900_00, desk: 500_00 } } });
    expect(deliveryFeeFor(d, 16, null, "home")).toEqual({ ok: true, fee: 900_00 });
    expect(deliveryFeeFor(d, 16, null, "desk")).toEqual({ ok: true, fee: 500_00 });
    expect(deliveryFeeFor(d, 31, null, "home")).toEqual({ ok: true, fee: 600_00 });
  });

  it("lets a commune override the wilaya rate", () => {
    const d = delivery({
      perWilaya: { "16": { home: 900_00 } },
      communeOverrides: { "16::Bab El Oued": { home: 1100_00 } },
    });
    expect(deliveryFeeFor(d, 16, "Bab El Oued", "home")).toEqual({ ok: true, fee: 1100_00 });
    expect(deliveryFeeFor(d, 16, "Hydra", "home")).toEqual({ ok: true, fee: 900_00 });
  });

  it("blocks a disabled wilaya and a disabled commune", () => {
    const d = delivery({
      perWilaya: { "16": { disabled: true } },
      communeOverrides: { "16::Hydra": { disabled: true } },
    });
    expect(deliveryFeeFor(d, 16, null, "home")).toEqual({ ok: false, code: "wilaya" });
    const d2 = delivery({ communeOverrides: { "16::Hydra": { disabled: true } } });
    expect(deliveryFeeFor(d2, 16, "Hydra", "home")).toEqual({ ok: false, code: "wilaya" });
    expect(priceOrder(params({ commune: "Hydra", delivery: d2 }))).toMatchObject({ ok: false, code: "wilaya" });
  });

  it("blocks a method that is switched off globally or for one wilaya", () => {
    expect(deliveryFeeFor(delivery({ methodDesk: false }), 16, null, "desk")).toEqual({ ok: false, code: "method" });
    expect(deliveryFeeFor(delivery({ perWilaya: { "16": { desk: null } } }), 16, null, "desk")).toEqual({
      ok: false,
      code: "method",
    });
  });

  it("drops delivery above the free-delivery threshold", () => {
    const b = ok(priceOrder(params({ quantity: 2, delivery: delivery({ freeOver: 300_000 }) })));
    expect(b.subtotalCents).toBe(400_000);
    expect(b.deliveryCents).toBe(0);
    expect(b.freeDelivery).toBe(true);
    const below = ok(priceOrder(params({ quantity: 1, delivery: delivery({ freeOver: 300_000 }) })));
    expect(below.deliveryCents).toBe(600_00);
    expect(below.freeDelivery).toBe(false);
  });
});

describe("pricing guards", () => {
  it("rejects a currency mismatch between product and delivery settings", () => {
    expect(priceOrder(params({ currency: "EUR", delivery: delivery({ currency: "DZD" }) }))).toMatchObject({
      ok: false,
      code: "currency",
    });
  });

  it("rejects a missing product price", () => {
    expect(priceOrder(params({ unitPriceCents: -1 }))).toMatchObject({ ok: false, code: "currency" });
  });

  it("derives a Shopify unit price only when the merchandise total divides evenly", () => {
    const b = ok(priceOrder(params({ quantity: 2, offers: [offer({ type: "percent", value: 1000 })] })));
    expect(shopifyUnitPrice(b)).toBe(180_000);
    const odd = ok(priceOrder(params({ quantity: 3, unitPriceCents: 100_00, offers: [offer({ type: "fixed", value: 1 })] })));
    expect(shopifyUnitPrice(odd)).toBeNull();
  });
});
