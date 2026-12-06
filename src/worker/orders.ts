import type { Env } from "./env";
import { apiVersion, shopifyGraphql } from "./shopify";
import type { PriceBreakdown } from "../shared/types";
import { shopifyUnitPrice } from "../shared/pricing";

export type OrderCustomer = {
  fullName: string;
  phone: string;
  phoneAlt?: string;
  address?: string;
  notes?: string;
  email?: string;
};

export type OrderContext = {
  formName: string;
  formPublicId: string;
  wilayaName: string;
  wilayaCode: number;
  commune: string | null;
  method: "home" | "desk";
  customer: OrderCustomer;
  quantity: number;
  variantGid: string;
  idempotencyKey: string;
  couponCode: string | null;
  offerName: string | null;
  deliveryFeeCents: number;
};

const decimal = (cents: number) => (cents / 100).toFixed(2);

export function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function buildOrderNote(ctx: OrderContext, breakdown: PriceBreakdown): string {
  const lines = [
    "Payment Method: Cash on Delivery (COD)",
    "Form: CodFlow DZ",
    `CodFlow form: ${ctx.formName} (${ctx.formPublicId})`,
    `Wilaya: ${ctx.wilayaName}`,
    ctx.commune ? `Commune: ${ctx.commune}` : null,
    `Delivery: ${ctx.method === "home" ? "Home delivery" : "Stopdesk pickup"} — ${decimal(ctx.deliveryFeeCents)} ${breakdown.currency}`,
    `Quantity: ${ctx.quantity}`,
    ctx.offerName ? `Offer: ${ctx.offerName}` : null,
    ctx.couponCode ? `Coupon: ${ctx.couponCode}` : null,
    ctx.customer.phoneAlt ? `Second phone: ${ctx.customer.phoneAlt}` : null,
    ctx.customer.notes ? `Customer note: ${ctx.customer.notes}` : null,
    `CodFlow Ref: ${ctx.idempotencyKey}`,
  ];
  return lines.filter(Boolean).join("\n");
}

export type CreateOrderResult =
  | { ok: true; gid: string; name: string; total: string | null }
  | { ok: false; kind: "rejected" | "ambiguous"; message: string }
  | {
      ok: false;
      kind: "total_mismatch";
      message: string;
      gid: string;
      name: string;
      expectedCents: number;
      actualCents: number;
      currency: string;
    };

const ORDER_CREATE = `mutation CreateOrder($order: OrderCreateOrderInput!) {
  orderCreate(order: $order) {
    order { id name totalPriceSet { shopMoney { amount currencyCode } } }
    userErrors { field message }
  }
}`;

export async function createShopifyOrder(
  env: Env,
  shopDomain: string,
  accessToken: string,
  breakdown: PriceBreakdown,
  ctx: OrderContext,
): Promise<CreateOrderResult> {
  const unit = shopifyUnitPrice(breakdown);
  if (unit === null) {
    return { ok: false, kind: "rejected", message: "Discount cannot be represented as a per-unit price" };
  }
  const { firstName, lastName } = splitName(ctx.customer.fullName);
  const address = {
    firstName,
    lastName,
    address1: ctx.customer.address || ctx.commune || ctx.wilayaName,
    city: ctx.commune || ctx.wilayaName,
    province: ctx.wilayaName,
    provinceCode: `DZ-${String(ctx.wilayaCode).padStart(2, "0")}`,
    countryCode: "DZ",
    phone: ctx.customer.phone,
  };

  const order = {
    email: ctx.customer.email || null,
    phone: ctx.customer.phone,
    note: buildOrderNote(ctx, breakdown),
    tags: ["CodFlow DZ", "COD"],
    customAttributes: [
      { key: "CodFlow form", value: ctx.formPublicId },
      { key: "Payment method", value: "Cash on Delivery (COD)" },
      { key: "Wilaya", value: ctx.wilayaName },
      { key: "Delivery", value: ctx.method === "home" ? "Home" : "Stopdesk" },
      { key: "CodFlow ref", value: ctx.idempotencyKey },
    ],
    financialStatus: "PENDING",
    taxesIncluded: true,
    lineItems: [
      {
        variantId: ctx.variantGid,
        quantity: ctx.quantity,
        priceSet: { shopMoney: { amount: decimal(unit), currencyCode: breakdown.currency } },
        taxable: false,
      },
    ],
    shippingLines: [
      {
        title: ctx.method === "home" ? "Livraison à domicile" : "Retrait stopdesk",
        priceSet: {
          shopMoney: { amount: decimal(breakdown.deliveryCents), currencyCode: breakdown.currency },
        },
      },
    ],
    shippingAddress: address,
    billingAddress: address,
  };

  const { data, errors } = await shopifyGraphql<{
    orderCreate: {
      order: { id: string; name: string; totalPriceSet: { shopMoney: { amount: string } } } | null;
      userErrors: { field: string[] | null; message: string }[];
    };
  }>(shopDomain, accessToken, apiVersion(env), ORDER_CREATE, { order });

  if (errors.length) {
    return { ok: false, kind: "rejected", message: errors[0].message };
  }
  const result = data?.orderCreate;
  if (!result) return { ok: false, kind: "ambiguous", message: "No order returned" };
  if (result.userErrors?.length) {
    return { ok: false, kind: "rejected", message: result.userErrors.map((e) => e.message).join("; ") };
  }
  if (!result.order) return { ok: false, kind: "ambiguous", message: "Empty order payload" };

  const expected = breakdown.totalCents;
  const actual = result.order.totalPriceSet
    ? Math.round(Number(result.order.totalPriceSet.shopMoney.amount) * 100)
    : null;
  if (actual !== null && actual !== expected) {
    // The order exists, so it must not be retried — but it is not what the
    // customer was quoted, so it is never reported as a success either.
    console.error("CodFlow order total mismatch", {
      expected,
      actual,
      order: result.order.name,
      gid: result.order.id,
    });
    return {
      ok: false,
      kind: "total_mismatch",
      message: `Shopify stored ${(actual / 100).toFixed(2)} ${breakdown.currency} instead of ${(expected / 100).toFixed(2)} ${breakdown.currency}`,
      gid: result.order.id,
      name: result.order.name,
      expectedCents: expected,
      actualCents: actual,
      currency: breakdown.currency,
    };
  }
  return { ok: true, gid: result.order.id, name: result.order.name, total: result.order.totalPriceSet?.shopMoney.amount ?? null };
}
