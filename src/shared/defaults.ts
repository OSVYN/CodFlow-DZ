import type {
  DesignSettings,
  DeliverySettings,
  FieldsConfig,
  FieldSetting,
  FormConfig,
  FormSettings,
  Localized,
  Offer,
  ProductConfig,
} from "./types";

const field = (label: Localized, enabled = true, required = true): FieldSetting => ({
  enabled,
  required: enabled && required,
  label,
});

export const defaultFields = (): FieldsConfig => ({
  full_name: field({ ar: "الاسم الكامل", fr: "Nom complet", en: "Full name" }),
  phone: field({ ar: "رقم الهاتف", fr: "Téléphone", en: "Phone number" }),
  phone_alt: field({ ar: "رقم هاتف ثانٍ", fr: "Téléphone secondaire", en: "Second phone" }, true, false),
  wilaya: field({ ar: "الولاية", fr: "Wilaya", en: "Wilaya" }),
  commune: field({ ar: "البلدية", fr: "Commune", en: "Commune" }, true, false),
  address: field({ ar: "العنوان", fr: "Adresse", en: "Address" }),
  delivery_method: field({ ar: "طريقة التوصيل", fr: "Mode de livraison", en: "Delivery method" }),
  quantity: field({ ar: "الكمية", fr: "Quantité", en: "Quantity" }),
  variant: field({ ar: "الخيار", fr: "Variante", en: "Variant" }, false, false),
  product: field({ ar: "المنتج", fr: "Produit", en: "Product" }, false, false),
  notes: field({ ar: "ملاحظات", fr: "Remarques", en: "Notes" }, true, false),
  email: field({ ar: "البريد الإلكتروني", fr: "E-mail", en: "Email" }, false, false),
});

export const defaultDelivery = (currency = "DZD"): DeliverySettings => ({
  currency,
  methodHome: true,
  methodDesk: true,
  defaultHome: 60000,
  defaultDesk: 40000,
  perWilaya: {},
  communeOverrides: {},
  freeOver: null,
});

export const defaultDesign = (): DesignSettings => ({
  accent: "#C2410C",
  radius: 10,
  font: "sans",
  layout: "card",
  showBadges: true,
  headerTitle: {
    ar: "اطلب الآن — الدفع عند الاستلام",
    fr: "Commandez maintenant — Paiement à la livraison",
    en: "Order now — Cash on delivery",
  },
  subtitle: {
    ar: "املأ معلوماتك، ونتصل بك لتأكيد الطلب.",
    fr: "Remplissez vos informations, nous vous appelons pour confirmer.",
    en: "Leave your details and we will call you to confirm.",
  },
  submitLabel: {
    ar: "تأكيد الطلب",
    fr: "Confirmer la commande",
    en: "Confirm order",
  },
  successTitle: { ar: "تم استلام طلبك", fr: "Commande reçue", en: "Order received" },
  successMessage: {
    ar: "سنتصل بك قريباً لتأكيد الطلب. شكراً لثقتك.",
    fr: "Nous vous appelons bientôt pour confirmer. Merci de votre confiance.",
    en: "We will call you shortly to confirm. Thank you.",
  },
});

export const defaultSettings = (): FormSettings => ({
  language: "ar",
  displayMode: "embedded",
  buttonLabel: { ar: "اطلب الآن", fr: "Commander", en: "Order now" },
  maxQty: 10,
  termsRequired: false,
  termsLabel: {
    ar: "أوافق على شروط البيع",
    fr: "J'accepte les conditions de vente",
    en: "I accept the terms of sale",
  },
  defaultWilaya: null,
  codNote: {
    ar: "الدفع نقداً عند الاستلام",
    fr: "Paiement en espèces à la livraison",
    en: "Cash payment on delivery",
  },
});

export const defaultProduct = (): ProductConfig => ({
  mode: "manual",
  productGid: null,
  variantGid: null,
  title: "",
  imageUrl: null,
  handle: null,
  manualPriceCents: null,
  useStorefrontPrice: false,
  variants: [],
});

export const newOffer = (index = 0): Offer => ({
  id: crypto.randomUUID(),
  name: index === 0 ? "Buy 2 get 300 DZD off" : `Offer ${index + 1}`,
  type: "bundle",
  active: false,
  priority: index,
  minQty: 1,
  maxQty: null,
  tiers: [
    { minQty: 2, unitPrice: 0 },
    { minQty: 3, unitPrice: 0 },
  ],
  bundleQty: 2,
  bundlePrice: null,
  value: 0,
  buyX: null,
  getY: null,
  startsAt: null,
  endsAt: null,
  combineWithCoupon: true,
});

export const defaultConfig = (): FormConfig => ({
  fields: defaultFields(),
  delivery: defaultDelivery(),
  offers: [],
  design: defaultDesign(),
  settings: defaultSettings(),
  product: defaultProduct(),
});

export type Template = {
  id: string;
  name: string;
  tagline: string;
  language: "ar" | "fr" | "en";
  apply: (base: FormConfig) => FormConfig;
};

const clone = (c: FormConfig): FormConfig => JSON.parse(JSON.stringify(c)) as FormConfig;

export const TEMPLATES: Template[] = [
  {
    id: "minimal",
    name: "Minimal COD",
    tagline: "Clean card, name, phone, wilaya, address.",
    language: "ar",
    apply: (base) => {
      const c = clone(base);
      c.design.layout = "card";
      c.design.showBadges = false;
      c.fields.phone_alt.enabled = false;
      c.fields.notes.enabled = false;
      c.fields.commune.enabled = true;
      return c;
    },
  },
  {
    id: "arabic-first",
    name: "Arabic first",
    tagline: "RTL layout, larger labels, Arabic success message.",
    language: "ar",
    apply: (base) => {
      const c = clone(base);
      c.settings.language = "ar";
      c.design.radius = 14;
      c.design.font = "sans";
      c.design.headerTitle.ar = "اطلب الآن — الدفع عند الاستلام";
      return c;
    },
  },
  {
    id: "french",
    name: "Français",
    tagline: "French storefront copy, same fields.",
    language: "fr",
    apply: (base) => {
      const c = clone(base);
      c.settings.language = "fr";
      return c;
    },
  },
  {
    id: "compact",
    name: "Compact bar",
    tagline: "Small footprint, modal or inline quick order.",
    language: "ar",
    apply: (base) => {
      const c = clone(base);
      c.settings.displayMode = "compact";
      c.design.layout = "plain";
      c.design.showBadges = false;
      c.fields.phone_alt.enabled = false;
      c.fields.notes.enabled = false;
      c.fields.email.enabled = false;
      return c;
    },
  },
  {
    id: "trust",
    name: "Trust card",
    tagline: "Cash-on-delivery notes, badges and terms.",
    language: "ar",
    apply: (base) => {
      const c = clone(base);
      c.design.layout = "card";
      c.design.showBadges = true;
      c.settings.termsRequired = true;
      c.fields.phone_alt.enabled = true;
      c.fields.notes.enabled = true;
      return c;
    },
  },
];

export function configFromTemplate(templateId: string): FormConfig {
  const template = TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0];
  return template.apply(defaultConfig());
}
