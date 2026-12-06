import { z } from "zod";

export const ALGERIAN_PHONE = /^0[2-7]\d{7,8}$/;

export function normalizePhone(input: string): string | null {
  let digits = input.replace(/[\s().-]/g, "");
  digits = digits.replace(/^\+/, "").replace(/^00/, "").replace(/^213/, "0");
  return ALGERIAN_PHONE.test(digits) ? digits : null;
}

export const localeString = z.object({
  ar: z.string().max(400),
  fr: z.string().max(400),
  en: z.string().max(400),
});

const fieldSetting = z.object({
  enabled: z.boolean(),
  required: z.boolean(),
  label: localeString,
});

const fieldsSchema = z.object({
  full_name: fieldSetting,
  phone: fieldSetting,
  phone_alt: fieldSetting,
  wilaya: fieldSetting,
  commune: fieldSetting,
  address: fieldSetting,
  delivery_method: fieldSetting,
  quantity: fieldSetting,
  variant: fieldSetting,
  product: fieldSetting,
  notes: fieldSetting,
  email: fieldSetting,
});

const moneyCents = z.number().int().min(0).max(100_000_000_00);
const nullableDate = z.string().datetime().nullable();

const wilayaRate = z.object({
  home: moneyCents.nullable().optional(),
  desk: moneyCents.nullable().optional(),
  disabled: z.boolean().optional(),
});

const offerSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  type: z.enum(["quantity_tier", "bundle", "fixed", "percent", "bxgy"]),
  active: z.boolean(),
  priority: z.number().int().min(0).max(999),
  minQty: z.number().int().min(1).max(999),
  maxQty: z.number().int().min(1).max(999).nullable(),
  tiers: z.array(z.object({ minQty: z.number().int().min(1).max(999), unitPrice: moneyCents })).max(10),
  bundleQty: z.number().int().min(1).max(999).nullable(),
  bundlePrice: moneyCents.nullable(),
  value: z.number().int().min(0).max(10_000_000),
  buyX: z.number().int().min(1).max(999).nullable(),
  getY: z.number().int().min(1).max(999).nullable(),
  startsAt: nullableDate,
  endsAt: nullableDate,
  combineWithCoupon: z.boolean(),
});

export const formConfigSchema = z.object({
  fields: fieldsSchema,
  delivery: z.object({
    currency: z.string().length(3),
    methodHome: z.boolean(),
    methodDesk: z.boolean(),
    defaultHome: moneyCents,
    defaultDesk: moneyCents,
    perWilaya: z.record(z.string(), wilayaRate),
    communeOverrides: z.record(z.string(), wilayaRate),
    freeOver: moneyCents.nullable(),
  }),
  offers: z.array(offerSchema).max(10),
  design: z.object({
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    radius: z.number().int().min(0).max(28),
    font: z.enum(["sans", "serif", "mono"]),
    layout: z.enum(["card", "plain"]),
    showBadges: z.boolean(),
    headerTitle: localeString,
    subtitle: localeString,
    submitLabel: localeString,
    successTitle: localeString,
    successMessage: localeString,
  }),
  settings: z.object({
    language: z.enum(["ar", "fr", "en"]),
    displayMode: z.enum(["embedded", "modal", "compact"]),
    buttonLabel: localeString,
    maxQty: z.number().int().min(1).max(100),
    termsRequired: z.boolean(),
    termsLabel: localeString,
    defaultWilaya: z.number().int().min(1).max(69).nullable(),
    codNote: localeString,
  }),
  product: z.object({
    mode: z.enum(["shopify", "manual"]),
    productGid: z.string().max(200).nullable(),
    variantGid: z.string().max(200).nullable(),
    title: z.string().max(200),
    imageUrl: z.string().url().max(500).nullable(),
    handle: z.string().max(200).nullable(),
    manualPriceCents: moneyCents.nullable(),
    useStorefrontPrice: z.boolean(),
    variants: z
      .array(
        z.object({
          id: z.string().max(200),
          title: z.string().max(200),
          priceCents: moneyCents,
        }),
      )
      .max(100),
  }),
});

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(160),
  password: z.string().min(8).max(200),
});

export const loginSchema = signupSchema;

export const createFormSchema = z.object({
  name: z.string().trim().min(1).max(120),
  templateId: z.string().min(1).max(40),
  language: z.enum(["ar", "fr", "en"]).default("ar"),
  shopId: z.string().min(1).max(64).nullable().optional(),
});

export const updateFormSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  config: formConfigSchema.optional(),
  shopId: z.string().min(1).max(64).nullable().optional(),
});

export const quoteSchema = z.object({
  formId: z.string().min(6).max(64),
  variantId: z.string().max(200).nullish(),
  quantity: z.number().int().min(1).max(100),
  wilaya: z.number().int().min(1).max(69),
  commune: z.string().max(120).nullish(),
  method: z.enum(["home", "desk"]),
  couponCode: z.string().trim().max(40).nullish(),
});

export const orderSchema = quoteSchema.extend({
  token: z.string().min(20).max(4000),
  idempotencyKey: z.string().min(8).max(100),
  honeypot: z.string().max(0).optional().default(""),
  customer: z.object({
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(8).max(20),
    phoneAlt: z.string().trim().max(20).optional().default(""),
    address: z.string().trim().max(300).optional().default(""),
    notes: z.string().trim().max(600).optional().default(""),
    email: z.string().trim().max(160).optional().default(""),
    termsAccepted: z.boolean().optional().default(false),
  }),
});

export const couponInputSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(40).regex(/^[A-Z0-9_-]+$/),
  type: z.enum(["percent", "fixed", "free_delivery"]),
  value: z.number().int().min(0).max(10_000_000),
  minQty: z.number().int().min(1).max(999).nullable().default(null),
  minSubtotal: moneyCents.nullable().default(null),
  startsAt: nullableDate.default(null),
  endsAt: nullableDate.default(null),
  active: z.boolean().default(true),
  usageLimit: z.number().int().min(1).max(1_000_000).nullable().default(null),
});
