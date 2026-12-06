import type {
  CouponRule,
  DeliveryMethod,
  DeliverySettings,
  Offer,
  PriceBreakdown,
} from "./types";

export type PriceFailureCode =
  | "quantity"
  | "wilaya"
  | "method"
  | "no_rate"
  | "currency"
  | "overlap";

export type PriceResult =
  | { ok: true; breakdown: PriceBreakdown }
  | { ok: false; code: PriceFailureCode; message: string };

export type PriceParams = {
  currency: string;
  unitPriceCents: number;
  quantity: number;
  wilaya: number;
  commune: string | null;
  method: DeliveryMethod;
  delivery: DeliverySettings;
  offers: Offer[];
  coupon: CouponRule | null;
  couponError?: { code: string; message: string } | null;
  maxQty: number;
  methodEnabled: boolean;
  now?: Date;
};

const TIER_UNIT_LIMIT = 10_000_000_00;

const withinWindow = (start: string | null, end: string | null, now: Date) => {
  if (start && now.getTime() < Date.parse(start)) return false;
  if (end && now.getTime() > Date.parse(end)) return false;
  return true;
};

const inQty = (offer: Offer, quantity: number) =>
  quantity >= offer.minQty &&
  (offer.maxQty === null || quantity <= offer.maxQty);

export function offerDiscount(offer: Offer, unitPriceCents: number, quantity: number): number {
  const subtotal = unitPriceCents * quantity;
  switch (offer.type) {
    case "quantity_tier": {
      const tier = [...offer.tiers]
        .filter((t) => t.minQty <= quantity && t.unitPrice >= 0 && t.unitPrice <= TIER_UNIT_LIMIT)
        .sort((a, b) => b.minQty - a.minQty)[0];
      if (!tier) return 0;
      return Math.max(0, subtotal - tier.unitPrice * quantity);
    }
    case "bundle": {
      if (!offer.bundleQty || offer.bundlePrice === null || offer.bundleQty < 2) return 0;
      const groups = Math.floor(quantity / offer.bundleQty);
      if (groups < 1) return 0;
      const bundled = groups * offer.bundleQty;
      const remainder = quantity - bundled;
      const discounted = groups * offer.bundlePrice + remainder * unitPriceCents;
      return Math.max(0, subtotal - discounted);
    }
    case "fixed":
      return Math.min(subtotal, Math.max(0, Math.round(offer.value)));
    case "percent":
      return Math.min(subtotal, Math.round((subtotal * Math.max(0, Math.min(10_000, offer.value))) / 10_000));
    case "bxgy": {
      const buy = offer.buyX ?? 0;
      const get = offer.getY ?? 0;
      if (buy < 1 || get < 1) return 0;
      const groups = Math.floor(quantity / (buy + get));
      return Math.min(subtotal, groups * get * unitPriceCents);
    }
    default:
      return 0;
  }
}

export function bestOffer(
  offers: Offer[],
  unitPriceCents: number,
  quantity: number,
  now: Date,
): { offer: Offer; discount: number } | null {
  const candidates = offers
    .filter(
      (o) =>
        o.active &&
        withinWindow(o.startsAt, o.endsAt, now) &&
        inQty(o, quantity),
    )
    .map((offer) => ({ offer, discount: offerDiscount(offer, unitPriceCents, quantity) }))
    .filter((c) => c.discount > 0)
    .sort((a, b) => b.discount - a.discount || a.offer.priority - b.offer.priority);
  return candidates[0] ?? null;
}

export function deliveryFeeFor(
  delivery: DeliverySettings,
  wilaya: number,
  commune: string | null,
  method: DeliveryMethod,
): { ok: true; fee: number } | { ok: false; code: PriceFailureCode } {
  const base = delivery.perWilaya[String(wilaya)];
  const override =
    commune !== null
      ? delivery.communeOverrides[`${wilaya}::${commune}`]
      : undefined;
  const merged = { ...(base ?? {}), ...(override ?? {}) };
  if (merged.disabled) return { ok: false, code: "wilaya" };

  const globalEnabled = method === "home" ? delivery.methodHome : delivery.methodDesk;
  if (!globalEnabled) return { ok: false, code: "method" };

  const specific = method === "home" ? merged.home : merged.desk;
  if (specific === null) return { ok: false, code: "method" };
  if (typeof specific === "number") return { ok: true, fee: Math.max(0, Math.round(specific)) };

  const fallback = method === "home" ? delivery.defaultHome : delivery.defaultDesk;
  if (typeof fallback !== "number") return { ok: false, code: "no_rate" };
  return { ok: true, fee: Math.max(0, Math.round(fallback)) };
}

export function couponDiscountFor(
  coupon: CouponRule,
  merchandiseCents: number,
  quantity: number,
  now: Date,
): { ok: true; discount: number; freeDelivery: boolean } | { ok: false; code: string; message: string } {
  if (!withinWindow(coupon.startsAt, coupon.endsAt, now))
    return { ok: false, code: "coupon_expired", message: "This coupon has expired" };
  if (coupon.minQty !== null && quantity < coupon.minQty)
    return { ok: false, code: "coupon_min_qty", message: `This coupon needs at least ${coupon.minQty} item(s)` };
  if (coupon.minSubtotal !== null && merchandiseCents < coupon.minSubtotal)
    return { ok: false, code: "coupon_min_subtotal", message: "Order total is below the coupon minimum" };

  if (coupon.type === "free_delivery") return { ok: true, discount: 0, freeDelivery: true };
  if (coupon.type === "percent") {
    const bp = Math.max(0, Math.min(10_000, coupon.value));
    return { ok: true, discount: Math.round((merchandiseCents * bp) / 10_000), freeDelivery: false };
  }
  return { ok: true, discount: Math.min(merchandiseCents, Math.max(0, Math.round(coupon.value))), freeDelivery: false };
}

/**
 * Authoritative COD price calculation. All money is integer cents so that
 * Shopify totals can be compared exactly and floats never enter the total.
 */
export function priceOrder(params: PriceParams): PriceResult {
  const now = params.now ?? new Date();
  const qty = Math.floor(params.quantity);
  if (!Number.isFinite(qty) || qty < 1 || qty > params.maxQty) {
    return { ok: false, code: "quantity", message: `Quantity must be between 1 and ${params.maxQty}` };
  }
  if (!Number.isFinite(params.unitPriceCents) || params.unitPriceCents < 0) {
    return { ok: false, code: "currency", message: "Product price is unavailable" };
  }
  if (params.delivery.currency !== params.currency) {
    return { ok: false, code: "currency", message: "Currency mismatch" };
  }

  const subtotal = params.unitPriceCents * qty;
  const best = bestOffer(params.offers, params.unitPriceCents, qty, now);
  const offerDiscount = best?.discount ?? 0;
  let couponError = params.couponError ?? null;
  let couponDiscount = 0;
  let couponFree = false;
  let appliedCoupon: string | null = null;

  if (params.coupon && couponError === null) {
    if (best && !best.offer.combineWithCoupon) {
      couponError = {
        code: "coupon_not_combinable",
        message: `Coupon cannot be combined with the "${best.offer.name}" offer`,
      };
    } else {
      const result = couponDiscountFor(params.coupon, subtotal - offerDiscount, qty, now);
      if (result.ok) {
        couponDiscount = result.discount;
        couponFree = result.freeDelivery;
        appliedCoupon = params.coupon.code;
      } else {
        couponError = { code: result.code, message: result.message };
      }
    }
  }

  const delivery = deliveryFeeFor(params.delivery, params.wilaya, params.commune, params.method);
  if (!delivery.ok) {
    const messages: Record<string, string> = {
      wilaya: "Delivery is not available to this wilaya",
      method: "This delivery method is not available here",
      no_rate: "No delivery fee is configured for this wilaya",
    };
    return { ok: false, code: delivery.code, message: messages[delivery.code] ?? "Delivery unavailable" };
  }

  const merchandise = Math.max(0, subtotal - offerDiscount - couponDiscount);
  const thresholdHit =
    params.delivery.freeOver !== null && subtotal - offerDiscount >= params.delivery.freeOver;
  const deliveryCents = couponFree || thresholdHit ? 0 : delivery.fee;
  const total = merchandise + deliveryCents;

  return {
    ok: true,
    breakdown: {
      currency: params.currency,
      unitPriceCents: params.unitPriceCents,
      quantity: qty,
      subtotalCents: subtotal,
      offerDiscountCents: offerDiscount,
      couponDiscountCents: couponDiscount,
      merchandiseCents: merchandise,
      deliveryCents,
      totalCents: total,
      freeDelivery: deliveryCents === 0 && delivery.fee > 0,
      appliedOffer: best ? { id: best.offer.id, name: best.offer.name } : null,
      appliedCoupon,
      couponError,
    },
  };
}

/** Per-unit price Shopify must see so lineItems × qty equals the merchandise total. */
export function shopifyUnitPrice(breakdown: PriceBreakdown): number | null {
  if (breakdown.quantity < 1) return null;
  if (breakdown.merchandiseCents % breakdown.quantity !== 0) return null;
  return breakdown.merchandiseCents / breakdown.quantity;
}
