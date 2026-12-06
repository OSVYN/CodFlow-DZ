export type Lang = "ar" | "fr" | "en";
export type DisplayMode = "embedded" | "modal" | "compact";
export type DeliveryMethod = "home" | "desk";
export type FormStatus = "active" | "inactive";

export type Localized = { ar: string; fr: string; en: string };

export const FIELD_KEYS = [
  "full_name",
  "phone",
  "phone_alt",
  "wilaya",
  "commune",
  "address",
  "delivery_method",
  "quantity",
  "variant",
  "product",
  "notes",
  "email",
] as const;

export type FieldKey = (typeof FIELD_KEYS)[number];

export type FieldSetting = {
  enabled: boolean;
  required: boolean;
  label: Localized;
};

export type FieldsConfig = Record<FieldKey, FieldSetting>;

export type WilayaRate = {
  home?: number | null;
  desk?: number | null;
  disabled?: boolean;
};

export type DeliverySettings = {
  currency: string;
  methodHome: boolean;
  methodDesk: boolean;
  defaultHome: number;
  defaultDesk: number;
  perWilaya: Record<string, WilayaRate>;
  /** keyed `wilaya::commune-fr`, overrides the wilaya rate */
  communeOverrides: Record<string, WilayaRate>;
  freeOver: number | null;
};

export type OfferType =
  | "quantity_tier"
  | "bundle"
  | "fixed"
  | "percent"
  | "bxgy";

export type Offer = {
  id: string;
  name: string;
  type: OfferType;
  active: boolean;
  priority: number;
  minQty: number;
  maxQty: number | null;
  tiers: { minQty: number; unitPrice: number }[];
  bundleQty: number | null;
  bundlePrice: number | null;
  /** minutes of percent off 0..10000 for `percent`; cents for `fixed` */
  value: number;
  buyX: number | null;
  getY: number | null;
  startsAt: string | null;
  endsAt: string | null;
  combineWithCoupon: boolean;
};

export type CouponType = "percent" | "fixed" | "free_delivery";

export type Coupon = {
  id: string;
  formId: string;
  code: string;
  type: CouponType;
  value: number;
  minQty: number | null;
  minSubtotal: number | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  usageLimit: number | null;
  usedCount: number;
  createdAt: string;
};

/** Public-safe coupon search result, never exposes usage counts. */
export type CouponRule = {
  id: string;
  code: string;
  type: CouponType;
  value: number;
  minQty: number | null;
  minSubtotal: number | null;
  startsAt: string | null;
  endsAt: string | null;
};

export type DesignSettings = {
  accent: string;
  radius: number;
  font: "sans" | "serif" | "mono";
  layout: "card" | "plain";
  showBadges: boolean;
  headerTitle: Localized;
  subtitle: Localized;
  submitLabel: Localized;
  successTitle: Localized;
  successMessage: Localized;
};

export type FormSettings = {
  language: Lang;
  displayMode: DisplayMode;
  buttonLabel: Localized;
  maxQty: number;
  termsRequired: boolean;
  termsLabel: Localized;
  defaultWilaya: number | null;
  codNote: Localized;
};

export type ProductConfig = {
  mode: "shopify" | "manual";
  productGid: string | null;
  variantGid: string | null;
  title: string;
  imageUrl: string | null;
  handle: string | null;
  /** manual preview price in cents, used only when mode is "manual" */
  manualPriceCents: number | null;
  /** keep the storefront price authoritative when available */
  useStorefrontPrice: boolean;
  /** synced variant list, used by the storefront variant picker */
  variants: { id: string; title: string; priceCents: number }[];
};

export type FormConfig = {
  fields: FieldsConfig;
  delivery: DeliverySettings;
  offers: Offer[];
  design: DesignSettings;
  settings: FormSettings;
  product: ProductConfig;
};

export type FormRecord = {
  id: string;
  publicId: string;
  /** The Shopify store this form belongs to. Null means the form has no store yet. */
  shopId: string | null;
  name: string;
  status: FormStatus;
  templateId: string;
  language: Lang;
  displayMode: DisplayMode;
  config: FormConfig;
  exportVersion: number;
  createdAt: string;
  updatedAt: string;
};

export type ShopRecord = {
  id: string;
  shopDomain: string;
  shopName: string | null;
  currencyCode: string | null;
  scope: string | null;
  connectedAt: string;
  /** True when the stored access token has expired and must be refreshed. */
  tokenExpired: boolean;
};

export type UserRecord = {
  id: string;
  email: string;
  createdAt: string;
};

export type ProductInfo = {
  variantGid: string;
  productGid: string;
  title: string;
  variantTitle: string | null;
  priceCents: number;
  currency: string;
  imageUrl: string | null;
  handle: string | null;
  available: boolean;
};

export type QuoteRequest = {
  formId: string;
  variantId?: string | null;
  quantity: number;
  wilaya: number;
  commune: string | null;
  method: DeliveryMethod;
  couponCode?: string | null;
  unitPriceCents?: number | null;
  currency?: string | null;
};

export type PublicWilaya = {
  code: number;
  fr: string;
  ar: string;
  en: string;
  disabled: boolean;
  /** effective fee in cents; null means this method is unavailable */
  home: number | null;
  desk: number | null;
};

export type PublicForm = {
  publicId: string;
  name: string;
  status: string;
  language: Lang;
  displayMode: DisplayMode;
  template: string;
  updatedAt: string;
  design: DesignSettings;
  settings: FormSettings;
  fields: FieldsConfig;
  delivery: {
    currency: string;
    methodHome: boolean;
    methodDesk: boolean;
    defaultHome: number;
    defaultDesk: number;
    freeOver: number | null;
  };
  wilayas: PublicWilaya[];
  product: {
    mode: ProductConfig["mode"];
    title: string;
    imageUrl: string | null;
    handle: string | null;
    variantGid: string | null;
    variants: ProductConfig["variants"];
    manualPriceCents: number | null;
    useStorefrontPrice: boolean;
  };
  offers: { id: string; name: string; type: OfferType }[];
  hasShop: boolean;
};

export type PriceBreakdown = {
  currency: string;
  unitPriceCents: number;
  quantity: number;
  subtotalCents: number;
  offerDiscountCents: number;
  couponDiscountCents: number;
  merchandiseCents: number;
  deliveryCents: number;
  totalCents: number;
  freeDelivery: boolean;
  appliedOffer: { id: string; name: string } | null;
  appliedCoupon: string | null;
  couponError: { code: string; message: string } | null;
};
