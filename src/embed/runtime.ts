import { formatMoney } from "../shared/money";
import type { DeliveryMethod, Lang, Localized, PriceBreakdown, PublicForm } from "../shared/types";

type Strings = {
  required: string;
  invalidPhone: string;
  chooseWilaya: string;
  chooseCommune: string;
  home: string;
  desk: string;
  subtotal: string;
  discount: string;
  delivery: string;
  total: string;
  coupon: string;
  apply: string;
  couponOk: string;
  submitting: string;
  priceError: string;
  networkError: string;
  successOrder: string;
  quantity: string;
  loading: string;
  close: string;
  orderNow: string;
  codNote: string;
  off: string;
};

const S: Record<Lang, Strings> = {
  ar: {
    required: "هذا الحقل مطلوب",
    invalidPhone: "أدخل رقم هاتف جزائري صحيح",
    chooseWilaya: "اختر الولاية",
    chooseCommune: "اختر البلدية",
    home: "توصيل إلى المنزل",
    desk: "استلام من مكتب التوصيل",
    subtotal: "المجموع الفرعي",
    discount: "الخصم",
    delivery: "التوصيل",
    total: "المجموع الكلي",
    coupon: "كود الخصم",
    apply: "تطبيق",
    couponOk: "تم تطبيق كود الخصم",
    submitting: "جارٍ تأكيد الطلب…",
    priceError: "تعذر حساب السعر. جرّب مرة أخرى.",
    networkError: "تعذر الاتصال. تحقق من اتصالك بالإنترنت.",
    successOrder: "رقم الطلب",
    quantity: "الكمية",
    loading: "جارٍ التحميل…",
    close: "إغلاق",
    orderNow: "اطلب الآن",
    codNote: "الدفع نقداً عند الاستلام",
    off: "خصم",
  },
  fr: {
    required: "Ce champ est obligatoire",
    invalidPhone: "Entrez un numéro algérien valide",
    chooseWilaya: "Choisir la wilaya",
    chooseCommune: "Choisir la commune",
    home: "Livraison à domicile",
    desk: "Retrait au bureau",
    subtotal: "Sous-total",
    discount: "Remise",
    delivery: "Livraison",
    total: "Total",
    coupon: "Code promo",
    apply: "Appliquer",
    couponOk: "Code promo appliqué",
    submitting: "Confirmation en cours…",
    priceError: "Impossible de calculer le prix. Réessayez.",
    networkError: "Connexion impossible. Vérifiez votre réseau.",
    successOrder: "Commande",
    quantity: "Quantité",
    loading: "Chargement…",
    close: "Fermer",
    orderNow: "Commander",
    codNote: "Paiement en espèces à la livraison",
    off: "remise",
  },
  en: {
    required: "This field is required",
    invalidPhone: "Enter a valid Algerian phone number",
    chooseWilaya: "Select wilaya",
    chooseCommune: "Select commune",
    home: "Home delivery",
    desk: "Stopdesk pickup",
    subtotal: "Subtotal",
    discount: "Discount",
    delivery: "Delivery",
    total: "Total",
    coupon: "Coupon code",
    apply: "Apply",
    couponOk: "Coupon applied",
    submitting: "Confirming your order…",
    priceError: "We could not calculate the price. Try again.",
    networkError: "Connection failed. Check your internet.",
    successOrder: "Order",
    quantity: "Quantity",
    loading: "Loading…",
    close: "Close",
    orderNow: "Order now",
    codNote: "Cash payment on delivery",
    off: "off",
  },
};

const CSS = `
.cf-root{--cf-accent:#C2410C;--cf-radius:10px;--cf-ink:#1B2421;--cf-muted:#5C6763;--cf-line:#D9DDD6;--cf-bg:#fff;--cf-soft:#F4F5F1;--cf-danger:#B42318;--cf-ok:#1D6B4F;
box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic",sans-serif;color:var(--cf-ink);line-height:1.5;text-align:start;direction:inherit}
.cf-root *,.cf-root *::before,.cf-root *::after{box-sizing:border-box}
.cf-card{background:var(--cf-bg);border:1px solid var(--cf-line);border-radius:calc(var(--cf-radius) + 2px);padding:20px;max-width:520px;margin:0 auto;box-shadow:0 1px 2px rgba(17,26,23,.06)}
.cf-root[data-layout="plain"] .cf-card{border:0;box-shadow:none;padding:4px;background:transparent}
.cf-title{font-size:20px;font-weight:700;margin:0 0 4px;letter-spacing:-.01em;line-height:1.25}
.cf-sub{margin:0 0 16px;color:var(--cf-muted);font-size:14px}
.cf-product{display:flex;gap:12px;align-items:center;padding:12px;background:var(--cf-soft);border-radius:var(--cf-radius);margin-bottom:16px}
.cf-product img{width:56px;height:56px;object-fit:cover;border-radius:calc(var(--cf-radius) - 2px);background:#e4e7e1}
.cf-product-title{font-weight:600;font-size:14px;margin:0}
.cf-product-price{margin:2px 0 0;color:var(--cf-accent);font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}
.cf-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.cf-field{display:flex;flex-direction:column;gap:6px;margin-bottom:12px;min-width:0}
.cf-field.cf-full{grid-column:1/-1}
.cf-label{font-size:13px;font-weight:600}
.cf-req{color:var(--cf-danger)}
.cf-input,.cf-select,.cf-textarea{width:100%;min-height:44px;border:1px solid var(--cf-line);border-radius:var(--cf-radius);padding:10px 12px;font:inherit;font-size:15px;background:#fff;color:var(--cf-ink);appearance:none}
.cf-select{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%235C6763' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center;padding-inline-end:36px}
.cf-root[dir="rtl"] .cf-select{background-position:left 12px center;padding-inline-start:36px;padding-inline-end:12px}
.cf-input:focus,.cf-select:focus,.cf-textarea:focus{outline:2px solid var(--cf-accent);outline-offset:1px;border-color:var(--cf-accent)}
.cf-input[aria-invalid="true"]{border-color:var(--cf-danger)}
.cf-err{font-size:12px;color:var(--cf-danger);min-height:0}
.cf-textarea{min-height:72px;resize:vertical}
.cf-row{display:flex;gap:8px;align-items:stretch}
.cf-qty{display:flex;align-items:center;border:1px solid var(--cf-line);border-radius:var(--cf-radius);overflow:hidden;height:44px}
.cf-qty button{width:38px;height:100%;border:0;background:var(--cf-soft);font-size:18px;cursor:pointer;color:var(--cf-ink)}
.cf-qty button:hover{background:#e9ece5}
.cf-qty input{width:52px;border:0;text-align:center;font:inherit;font-size:15px;-moz-appearance:textfield;background:#fff}
.cf-qty input::-webkit-outer-spin-button,.cf-qty input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.cf-methods{display:grid;gap:8px}
.cf-method{display:flex;align-items:center;gap:10px;border:1px solid var(--cf-line);border-radius:var(--cf-radius);padding:10px 12px;cursor:pointer;min-height:44px;font-size:14px}
.cf-method:has(input:checked){border-color:var(--cf-accent);background:color-mix(in srgb, var(--cf-accent) 6%, #fff)}
.cf-method input{accent-color:var(--cf-accent);width:18px;height:18px}
.cf-method span{margin-inline-start:auto;font-weight:600;font-variant-numeric:tabular-nums}
.cf-method[aria-disabled="true"]{opacity:.45;cursor:not-allowed}
.cf-summary{border-top:1px dashed var(--cf-line);margin-top:16px;padding-top:12px;display:grid;gap:6px;font-size:14px}
.cf-line{display:flex;justify-content:space-between;gap:12px}
.cf-line span:last-child{font-variant-numeric:tabular-nums}
.cf-line.cf-total{font-size:18px;font-weight:700;border-top:1px solid var(--cf-line);margin-top:6px;padding-top:10px}
.cf-line.cf-discount span:last-child{color:var(--cf-ok)}
.cf-msg{font-size:13px;margin:10px 0 0;padding:10px 12px;border-radius:var(--cf-radius)}
.cf-msg.cf-bad{background:#fdecea;color:var(--cf-danger)}
.cf-msg.cf-good{background:#e7f4ee;color:var(--cf-ok)}
.cf-submit{width:100%;min-height:48px;margin-top:14px;border:0;border-radius:var(--cf-radius);background:var(--cf-accent);color:#fff;font:inherit;font-size:16px;font-weight:700;cursor:pointer;transition:filter .15s ease,transform .1s ease}
.cf-submit:hover{filter:brightness(.94)}
.cf-submit:active{transform:translateY(1px)}
.cf-submit:focus-visible{outline:3px solid color-mix(in srgb, var(--cf-accent) 40%, transparent);outline-offset:2px}
.cf-submit:disabled{opacity:.6;cursor:progress}
.cf-foot{margin:10px 0 0;font-size:12px;color:var(--cf-muted);text-align:center}
.cf-badges{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px;padding:0;list-style:none}
.cf-badges li{font-size:12px;border:1px solid var(--cf-line);border-radius:999px;padding:3px 10px;color:var(--cf-muted)}
.cf-terms{display:flex;gap:8px;align-items:flex-start;font-size:13px;margin-top:12px}
.cf-terms input{accent-color:var(--cf-accent);width:18px;height:18px;margin-top:1px}
.cf-success{text-align:center;padding:18px 8px}
.cf-success h3{font-size:20px;margin:10px 0 6px}
.cf-success p{margin:0;color:var(--cf-muted);font-size:14px}
.cf-success .cf-order{display:inline-block;margin-top:12px;font-weight:700;background:var(--cf-soft);border-radius:var(--cf-radius);padding:6px 12px}
.cf-skel{animation:cfp 1.4s ease-in-out infinite;background:linear-gradient(90deg,#eceee9,#f6f7f4,#eceee9);background-size:200% 100%;border-radius:var(--cf-radius);height:14px;margin-bottom:10px}
@keyframes cfp{0%{background-position:200% 0}100%{background-position:-200% 0}}
.cf-hidden{display:none !important}
.cf-modal-btn{position:fixed;inset-inline-end:16px;bottom:16px;z-index:2147483000;min-height:50px;padding:0 22px;border-radius:999px;border:0;background:var(--cf-accent);color:#fff;font:inherit;font-weight:700;font-size:16px;cursor:pointer;box-shadow:0 8px 24px rgba(17,26,23,.22)}
.cf-overlay{position:fixed;inset:0;z-index:2147483001;background:rgba(17,26,23,.55);display:flex;align-items:flex-end;justify-content:center;padding:0}
.cf-overlay[hidden]{display:none}
.cf-sheet{background:var(--cf-bg);width:100%;max-width:560px;max-height:92vh;overflow:auto;border-radius:16px 16px 0 0;padding:8px;position:relative}
.cf-close{position:absolute;top:12px;inset-inline-end:12px;width:36px;height:36px;border-radius:999px;border:1px solid var(--cf-line);background:#fff;cursor:pointer;font-size:18px;line-height:1}
.cf-compact-head{display:flex;align-items:center;gap:12px;cursor:pointer;border:1px solid var(--cf-line);border-radius:var(--cf-radius);padding:12px;background:#fff}
.cf-compact-head img{width:44px;height:44px;border-radius:8px;object-fit:cover}
.cf-compact-head b{display:block;font-size:14px}
.cf-compact-head em{font-style:normal;color:var(--cf-accent);font-weight:700;font-variant-numeric:tabular-nums}
.cf-compact-head button{margin-inline-start:auto;border:0;background:var(--cf-accent);color:#fff;border-radius:var(--cf-radius);padding:10px 14px;font:inherit;font-weight:600;cursor:pointer;min-height:40px}
@media(min-width:640px){.cf-overlay{align-items:center;padding:24px}.cf-sheet{border-radius:16px;max-height:88vh}}
@media(max-width:420px){.cf-grid{grid-template-columns:1fr}.cf-card{padding:16px}}
@media(prefers-reduced-motion:reduce){.cf-submit{transition:none}.cf-skel{animation:none}}
`;

const esc = (value: string) =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

const pick = (value: Localized | undefined, lang: Lang): string => {
  if (!value) return "";
  return value[lang] || value.en || value.ar || value.fr || "";
};

const idemKey = (publicId: string): string => {
  const key = `codflow:idem:${publicId}`;
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const created = crypto.randomUUID();
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
};

const clearIdem = (publicId: string) => {
  try {
    sessionStorage.removeItem(`codflow:idem:${publicId}`);
  } catch {
    /* storage disabled */
  }
};

type Quote = { breakdown: PriceBreakdown; token: string; unitPriceCents: number };

class CodFlowInstance {
  el: HTMLElement;
  publicId: string;
  origin: string;
  cfg: PublicForm | null = null;
  lang: Lang = "ar";
  strings: Strings = S.ar;
  currency = "DZD";
  qty = 1;
  wilaya: number | null = null;
  commune: string | null = null;
  method: DeliveryMethod = "home";
  couponCode = "";
  quote: Quote | null = null;
  quotedUnitCents: number | null = null;
  couponMessage: { kind: "good" | "bad"; text: string } | null = null;
  communeCache = new Map<number, { fr: string; ar: string; disabled: boolean; home: number | null; desk: number | null }[]>();
  busy = false;
  root: HTMLElement | null = null;
  constructor(el: HTMLElement) {
    this.el = el;
    this.publicId = el.dataset.codflowForm || "";
    this.origin = (el.dataset.codflowOrigin || "").replace(/\/$/, "");
  }

  async start() {
    if (!this.publicId) return;
    this.el.classList.add("cf-mount");
    this.el.innerHTML = `<div class="cf-root" data-lang="ar"><div class="cf-card"><div class="cf-skel" style="width:60%"></div><div class="cf-skel"></div><div class="cf-skel" style="width:80%"></div></div></div>`;
    try {
      const res = await fetch(`${this.origin}/api/public/forms/${encodeURIComponent(this.publicId)}`, {
        headers: { accept: "application/json" },
      });
      if (!res.ok) throw new Error("config");
      this.cfg = (await res.json()) as PublicForm;
    } catch {
      this.el.innerHTML = "";
      return;
    }
    this.lang = this.cfg.language;
    this.strings = S[this.lang];
    this.currency = this.cfg.delivery.currency;
    this.method = this.cfg.delivery.methodHome ? "home" : "desk";
    if (!this.cfg.delivery.methodHome && !this.cfg.delivery.methodDesk) return;
    this.el.innerHTML = "";
    this.mount();
  }

  get mode(): "embedded" | "modal" | "compact" {
    const attr = this.el.dataset.codflowMode as string | undefined;
    return (attr as "embedded" | "modal" | "compact") || this.cfg?.displayMode || "embedded";
  }

  mount() {
    injectCss();
    if (this.mode === "modal") {
      const btn = document.createElement("button");
      btn.className = "cf-modal-btn";
      btn.type = "button";
      btn.textContent = pick(this.cfg?.settings.buttonLabel, this.lang) || this.strings.orderNow;
      const overlay = document.createElement("div");
      overlay.className = "cf-overlay";
      overlay.hidden = true;
      overlay.innerHTML = `<div class="cf-sheet" role="dialog" aria-modal="true"><button class="cf-close" type="button" aria-label="${esc(this.strings.close)}">×</button><div class="cf-host"></div></div>`;
      btn.addEventListener("click", () => {
        overlay.hidden = false;
        overlay.querySelector<HTMLButtonElement>(".cf-close")?.focus();
      });
      overlay.querySelector(".cf-close")?.addEventListener("click", () => {
        overlay.hidden = true;
        btn.focus();
      });
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) overlay.hidden = true;
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !overlay.hidden) {
          overlay.hidden = true;
          btn.focus();
        }
      });
      this.el.append(btn, overlay);
      this.root = overlay.querySelector(".cf-host");
      if (this.root) this.renderInto(this.root, true);
      return;
    }
    this.root = this.el;
    this.renderInto(this.el, this.mode === "compact");
  }

  renderInto(host: HTMLElement, collapsed: boolean) {
    const cfg = this.cfg!;
    const s = this.strings;
    const design = cfg.design;
    const root = document.createElement("div");
    root.className = "cf-root";
    root.dataset.layout = design.layout;
    root.dir = this.lang === "ar" ? "rtl" : "ltr";
    root.lang = this.lang;
    root.style.setProperty("--cf-accent", design.accent);
    root.style.setProperty("--cf-radius", `${design.radius}px`);
    if (design.font === "serif") root.style.fontFamily = 'Georgia, "Noto Naskh Arabic", serif';
    if (design.font === "mono") root.style.fontFamily = 'ui-monospace, "SFMono-Regular", monospace';

    const title = pick(design.headerTitle, this.lang);
    const subtitle = pick(design.subtitle, this.lang);
    const submitLabel = pick(design.submitLabel, this.lang) || s.orderNow;
    const product = cfg.product;
    const displayPrice =
      this.quotedUnitCents ??
      (product.mode === "manual" ? product.manualPriceCents : product.variants[0]?.priceCents ?? null);
    const priceText = displayPrice === null ? "" : formatMoney(displayPrice, this.currency, this.lang);

    const badges = design.showBadges
      ? `<ul class="cf-badges"><li>${esc(s.codNote)}</li><li>${esc(this.lang === "ar" ? "توصيل 58+ ولاية" : this.lang === "fr" ? "Livraison 58+ wilayas" : "Delivery across Algeria")}</li></ul>`
      : "";

    const compactHead = collapsed
      ? `<div class="cf-compact-head">
          ${product.imageUrl ? `<img src="${esc(product.imageUrl)}" alt="">` : ""}
          <div><b>${esc(product.title || title)}</b><em>${esc(priceText)}</em></div>
          <button type="button" data-cf-expand>${esc(pick(cfg.settings.buttonLabel, this.lang) || s.orderNow)}</button>
        </div>`
      : "";

    const methodOptions = (["home", "desk"] as DeliveryMethod[])
      .filter((m) => (m === "home" ? cfg.delivery.methodHome : cfg.delivery.methodDesk))
      .map((m) => {
        const fee = this.methodFee(m);
        return `<label class="cf-method" data-cf-method="${m}">
          <input type="radio" name="cf-method" value="${m}" ${this.method === m ? "checked" : ""} ${fee === null && this.wilaya ? "disabled" : ""}>
          <span>${esc(m === "home" ? s.home : s.desk)}</span>
          <span data-cf-fee>${fee === null ? "—" : fee === 0 ? esc(this.lang === "ar" ? "مجاني" : this.lang === "fr" ? "Gratuit" : "Free") : esc(formatMoney(fee, this.currency, this.lang))}</span>
        </label>`;
      })
      .join("");

    const fieldsMarkup = this.fieldsMarkup();

    root.innerHTML = `
      ${compactHead}
      <div class="cf-body ${collapsed ? "cf-hidden" : ""}">
        <div class="cf-card">
          <header>
            <h3 class="cf-title">${esc(title)}</h3>
            ${subtitle ? `<p class="cf-sub">${esc(subtitle)}</p>` : ""}
          </header>
          ${badges}
          <div class="cf-product">
            ${product.imageUrl ? `<img src="${esc(product.imageUrl)}" alt="${esc(product.title)}" loading="lazy">` : ""}
            <div>
              <p class="cf-product-title">${esc(product.title || title)}</p>
              <p class="cf-product-price" data-cf-price>${esc(priceText)}</p>
            </div>
          </div>
          <form class="cf-form" novalidate>
            <div class="cf-grid">${fieldsMarkup}</div>
            <div class="cf-field cf-full cf-hidden" aria-hidden="true">
              <label class="cf-label" for="cf-website">Website</label>
              <input class="cf-input" id="cf-website" name="company_website" tabindex="-1" autocomplete="off">
            </div>
            <div class="cf-field cf-full">
              <span class="cf-label">${esc(s.delivery)}</span>
              <div class="cf-methods">${methodOptions}</div>
            </div>
            <div class="cf-field cf-full">
              <label class="cf-label" for="cf-coupon">${esc(s.coupon)}</label>
              <div class="cf-row">
                <input class="cf-input" id="cf-coupon" name="coupon" autocomplete="off" placeholder="">
                <button type="button" class="cf-method" data-cf-apply style="min-height:44px;border:1px solid var(--cf-line);border-radius:var(--cf-radius);padding:0 16px;background:#fff;font:inherit;font-weight:600;cursor:pointer">${esc(s.apply)}</button>
              </div>
              <p class="cf-err" data-cf-coupon-msg role="status"></p>
            </div>
            <div class="cf-summary" aria-live="polite" data-cf-summary></div>
            <p class="cf-msg cf-bad cf-hidden" data-cf-error role="alert"></p>
            <button class="cf-submit" type="submit">${esc(submitLabel)}</button>
            <p class="cf-foot">${esc(pick(cfg.settings.codNote, this.lang))}</p>
          </form>
          <div class="cf-success cf-hidden" data-cf-success>
            <h3>${esc(pick(design.successTitle, this.lang))}</h3>
            <p>${esc(pick(design.successMessage, this.lang))}</p>
            <span class="cf-order" data-cf-order></span>
          </div>
        </div>
      </div>`;

    host.append(root);
    this.bind(root);
    this.renderSummary();
    this.updateMethods();
    window.setTimeout(() => notifyHeight(this.el), 30);
  }

  fieldsMarkup(): string {
    const cfg = this.cfg!;
    const s = this.strings;
    const f = cfg.fields;
    const parts: string[] = [];
    const label = (key: keyof typeof f) => esc(pick(f[key].label, this.lang));
    const req = (key: keyof typeof f) => (f[key].required ? `<span class="cf-req">*</span>` : "");

    if (f.quantity.enabled) {
      parts.push(`<div class="cf-field">
        <label class="cf-label" for="cf-qty">${esc(s.quantity)}</label>
        <div class="cf-qty"><button type="button" data-cf-minus aria-label="-">−</button><input id="cf-qty" name="quantity" type="number" min="1" max="${cfg.settings.maxQty}" value="${this.qty}"><button type="button" data-cf-plus aria-label="+">+</button></div>
      </div>`);
    } else {
      parts.push(`<input type="hidden" name="quantity" value="1">`);
    }

    if (f.variant.enabled && cfg.product.variants.length > 1) {
      parts.push(`<div class="cf-field"><label class="cf-label" for="cf-variant">${label("variant")}</label><select class="cf-select" id="cf-variant" name="variant">${cfg.product.variants
        .map((v) => `<option value="${esc(v.id)}" ${v.id === cfg.product.variantGid ? "selected" : ""}>${esc(v.title)} — ${esc(formatMoney(v.priceCents, this.currency, this.lang))}</option>`)
        .join("")}</select></div>`);
    }

    if (f.full_name.enabled) {
      parts.push(`<div class="cf-field cf-full"><label class="cf-label" for="cf-name">${label("full_name")} ${req("full_name")}</label><input class="cf-input" id="cf-name" name="full_name" autocomplete="name" ${f.full_name.required ? "required" : ""}></div>`);
    }
    if (f.phone.enabled) {
      parts.push(`<div class="cf-field"><label class="cf-label" for="cf-phone">${label("phone")} ${req("phone")}</label><input class="cf-input" id="cf-phone" name="phone" inputmode="tel" autocomplete="tel" dir="ltr" ${f.phone.required ? "required" : ""}></div>`);
    }
    if (f.phone_alt.enabled) {
      parts.push(`<div class="cf-field"><label class="cf-label" for="cf-phone2">${label("phone_alt")} ${req("phone_alt")}</label><input class="cf-input" id="cf-phone2" name="phone_alt" inputmode="tel" dir="ltr"></div>`);
    }
    if (f.wilaya.enabled) {
      parts.push(`<div class="cf-field"><label class="cf-label" for="cf-wilaya">${label("wilaya")} ${req("wilaya")}</label><select class="cf-select" id="cf-wilaya" name="wilaya" ${f.wilaya.required ? "required" : ""}><option value="">${esc(s.chooseWilaya)}</option>${cfg.wilayas
        .map((w) => `<option value="${w.code}">${w.code} — ${esc(this.lang === "ar" ? w.ar : this.lang === "fr" ? w.fr : w.en)}</option>`)
        .join("")}</select></div>`);
    }
    if (f.commune.enabled) {
      parts.push(`<div class="cf-field"><label class="cf-label" for="cf-commune">${label("commune")} ${req("commune")}</label><select class="cf-select" id="cf-commune" name="commune" disabled><option value="">${esc(s.chooseCommune)}</option></select></div>`);
    }
    if (f.address.enabled) {
      parts.push(`<div class="cf-field cf-full"><label class="cf-label" for="cf-address">${label("address")} ${req("address")}</label><input class="cf-input" id="cf-address" name="address" autocomplete="street-address" ${f.address.required ? "required" : ""}></div>`);
    }
    if (f.notes.enabled) {
      parts.push(`<div class="cf-field cf-full"><label class="cf-label" for="cf-notes">${label("notes")}</label><textarea class="cf-textarea" id="cf-notes" name="notes"></textarea></div>`);
    }
    if (f.email.enabled) {
      parts.push(`<div class="cf-field cf-full"><label class="cf-label" for="cf-email">${label("email")} ${req("email")}</label><input class="cf-input" id="cf-email" name="email" type="email" autocomplete="email" ${f.email.required ? "required" : ""}></div>`);
    }
    if (cfg.settings.termsRequired) {
      parts.push(`<div class="cf-field cf-full"><label class="cf-terms"><input type="checkbox" name="terms"><span>${esc(pick(cfg.settings.termsLabel, this.lang))}</span></label></div>`);
    }
    return parts.join("");
  }

  bind(root: HTMLElement) {
    const form = root.querySelector<HTMLFormElement>(".cf-form")!;
    const qtyInput = form.querySelector<HTMLInputElement>('input[name="quantity"]');

    root.querySelector<HTMLButtonElement>("[data-cf-expand]")?.addEventListener("click", () => {
      root.querySelector(".cf-body")?.classList.remove("cf-hidden");
      root.querySelector(".cf-compact-head")?.classList.add("cf-hidden");
      notifyHeight(this.el);
    });

    root.querySelector("[data-cf-minus]")?.addEventListener("click", () => {
      this.setQty(this.qty - 1);
    });
    root.querySelector("[data-cf-plus]")?.addEventListener("click", () => {
      this.setQty(this.qty + 1);
    });
    qtyInput?.addEventListener("input", () => {
      const value = Number(qtyInput.value);
      if (Number.isFinite(value) && value >= 1) {
        this.qty = Math.min(this.cfg!.settings.maxQty, Math.floor(value));
      }
    });
    qtyInput?.addEventListener("change", () => {
      this.setQty(this.qty);
    });

    const wilayaSelect = form.querySelector<HTMLSelectElement>("#cf-wilaya");
    wilayaSelect?.addEventListener("change", async () => {
      this.wilaya = wilayaSelect.value ? Number(wilayaSelect.value) : null;
      this.commune = null;
      await this.fillCommunes();
      this.updateMethods();
      this.refreshQuote();
    });

    const communeSelect = form.querySelector<HTMLSelectElement>("#cf-commune");
    communeSelect?.addEventListener("change", () => {
      this.commune = communeSelect.value || null;
      this.refreshQuote();
    });

    form.querySelectorAll<HTMLInputElement>('input[name="cf-method"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        this.method = radio.value as DeliveryMethod;
        this.refreshQuote();
      });
    });

    const couponInput = form.querySelector<HTMLInputElement>("#cf-coupon")!;
    const applyCoupon = () => {
      this.couponCode = couponInput.value.trim();
      this.couponMessage = null;
      this.refreshQuote(true);
    };
    form.querySelector("[data-cf-apply]")?.addEventListener("click", applyCoupon);
    couponInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        applyCoupon();
      }
    });

    form.querySelector<HTMLSelectElement>("#cf-variant")?.addEventListener("change", () => {
      this.refreshQuote();
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.submit(form);
    });

    form.querySelectorAll<HTMLInputElement>(".cf-input").forEach((input) => {
      input.addEventListener("input", () => {
        input.setAttribute("aria-invalid", "false");
      });
    });
  }

  setQty(next: number) {
    this.qty = Math.max(1, Math.min(this.cfg!.settings.maxQty, Math.floor(next) || 1));
    const input = this.getRoot()?.querySelector<HTMLInputElement>('input[name="quantity"]');
    if (input) input.value = String(this.qty);
    this.refreshQuote();
  }

  getRoot(): HTMLElement | null {
    return this.root ? this.root.querySelector<HTMLElement>(".cf-root") : null;
  }

  methodFee(method: DeliveryMethod): number | null {
    if (!this.wilaya) return null;
    const w = this.cfg!.wilayas.find((x) => x.code === this.wilaya);
    if (!w) return null;
    const fees = method === "home" ? w.home : w.desk;
    return fees;
  }

  updateMethods() {
    const root = this.getRoot();
    if (!root) return;
    root.querySelectorAll<HTMLElement>("[data-cf-method]").forEach((label) => {
      const method = label.dataset.cfMethod as DeliveryMethod;
      const fee = this.methodFee(method);
      const input = label.querySelector<HTMLInputElement>("input");
      const span = label.querySelector<HTMLElement>("[data-cf-fee]");
      const unavailable = this.wilaya !== null && fee === null;
      if (input) {
        input.disabled = unavailable;
        if (unavailable && input.checked) {
          const other = root.querySelector<HTMLInputElement>('input[name="cf-method"]:not(:disabled)');
          if (other) {
            other.checked = true;
            this.method = other.value as DeliveryMethod;
          }
        }
      }
      label.setAttribute("aria-disabled", unavailable ? "true" : "false");
      if (span) {
        span.textContent =
          fee === null
            ? "—"
            : fee === 0
              ? this.lang === "ar"
                ? "مجاني"
                : this.lang === "fr"
                  ? "Gratuit"
                  : "Free"
              : formatMoney(fee, this.currency, this.lang);
      }
    });
  }

  async fillCommunes() {
    const select = this.getRoot()?.querySelector<HTMLSelectElement>("#cf-commune");
    if (!select || !this.wilaya) return;
    const option0 = `<option value="">${esc(this.strings.chooseCommune)}</option>`;
    select.innerHTML = option0;
    select.disabled = true;
    let list = this.communeCache.get(this.wilaya);
    if (!list) {
      try {
        const res = await fetch(
          `${this.origin}/api/public/communes?wilaya=${this.wilaya}&form=${encodeURIComponent(this.publicId)}`,
        );
        const data = (await res.json()) as { communes: typeof list };
        list = data.communes ?? [];
        this.communeCache.set(this.wilaya, list);
      } catch {
        list = [];
      }
    }
    select.innerHTML =
      option0 +
      list
        .filter((c) => !c.disabled)
        .map((c) => `<option value="${esc(c.fr)}">${esc(this.lang === "ar" ? c.ar : c.fr)}</option>`)
        .join("");
    select.disabled = false;
  }

  buildQuoteBody() {
    const variant = this.getRoot()?.querySelector<HTMLSelectElement>("#cf-variant")?.value || undefined;
    return {
      formId: this.publicId,
      variantId: variant ?? undefined,
      quantity: this.qty,
      wilaya: this.wilaya,
      commune: this.commune,
      method: this.method,
      couponCode: this.couponCode || undefined,
    };
  }

  refreshQuote(fromCoupon = false) {
    if (!this.wilaya) {
      this.renderSummary();
      return;
    }
    void this.doQuote(fromCoupon);
  }

  async doQuote(fromCoupon: boolean) {
    const root = this.getRoot();
    if (!root) return;
    const summary = root.querySelector<HTMLElement>("[data-cf-summary]");
    if (summary) summary.innerHTML = `<div class="cf-skel" style="width:100%"></div>`;
    try {
      const res = await fetch(`${this.origin}/api/public/quote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(this.buildQuoteBody()),
      });
      const data = await res.json();
      if (!res.ok) {
        this.quote = null;
        this.showError(data.error || this.strings.priceError);
        this.renderSummary();
        this.setSubmitEnabled(false);
        return;
      }
      this.quote = { breakdown: data.breakdown, token: data.token, unitPriceCents: data.product.unitPriceCents };
      this.currency = data.breakdown.currency;
      this.quotedUnitCents = data.product.unitPriceCents;
      const priceEl = root.querySelector<HTMLElement>("[data-cf-price]");
      if (priceEl) priceEl.textContent = formatMoney(data.product.unitPriceCents, this.currency, this.lang);
      this.showError("");
      this.setSubmitEnabled(true);
      this.couponMessage = data.breakdown.couponError
        ? { kind: "bad", text: data.breakdown.couponError.message }
        : fromCoupon && data.breakdown.appliedCoupon
          ? { kind: "good", text: this.strings.couponOk }
          : null;
      this.renderSummary();
    } catch {
      this.showError(this.strings.networkError);
      this.renderSummary();
    }
  }

  setSubmitEnabled(enabled: boolean) {
    const btn = this.getRoot()?.querySelector<HTMLButtonElement>(".cf-submit");
    if (btn) btn.disabled = !enabled || this.busy;
  }

  showError(message: string) {
    const el = this.getRoot()?.querySelector<HTMLElement>("[data-cf-error]");
    if (!el) return;
    el.textContent = message;
    el.classList.toggle("cf-hidden", !message);
  }

  renderSummary() {
    const root = this.getRoot();
    if (!root) return;
    const summary = root.querySelector<HTMLElement>("[data-cf-summary]");
    const couponMsg = root.querySelector<HTMLElement>("[data-cf-coupon-msg]");
    if (couponMsg) {
      couponMsg.textContent = this.couponMessage?.text ?? "";
      couponMsg.style.color = this.couponMessage?.kind === "good" ? "var(--cf-ok)" : "var(--cf-danger)";
    }
    if (!summary) return;
    const q = this.quote?.breakdown;
    const s = this.strings;
    if (!q) {
      summary.innerHTML = `<div class="cf-line"><span>${esc(s.total)}</span><span>—</span></div>`;
      return;
    }
    const lines = [`<div class="cf-line"><span>${esc(s.subtotal)}</span><span>${esc(formatMoney(q.subtotalCents, q.currency, this.lang))}</span></div>`];
    if (q.offerDiscountCents + q.couponDiscountCents > 0) {
      lines.push(
        `<div class="cf-line cf-discount"><span>${esc(s.discount)}${q.appliedCoupon ? ` (${esc(q.appliedCoupon)})` : ""}</span><span>−${esc(formatMoney(q.offerDiscountCents + q.couponDiscountCents, q.currency, this.lang))}</span></div>`,
      );
    }
    lines.push(
      `<div class="cf-line"><span>${esc(s.delivery)}</span><span>${q.deliveryCents === 0 ? esc(this.lang === "ar" ? "مجاني" : this.lang === "fr" ? "Gratuit" : "Free") : esc(formatMoney(q.deliveryCents, q.currency, this.lang))}</span></div>`,
    );
    lines.push(`<div class="cf-line cf-total"><span>${esc(s.total)}</span><span>${esc(formatMoney(q.totalCents, q.currency, this.lang))}</span></div>`);
    summary.innerHTML = lines.join("");
    notifyHeight(this.el);
  }

  validate(form: HTMLFormElement): boolean {
    let ok = true;
    const cfg = this.cfg!;
    form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[required]").forEach((input) => {
      const value = input.value.trim();
      if (!value) {
        ok = false;
        input.setAttribute("aria-invalid", "true");
        this.showError(this.strings.required);
      }
    });
    const phone = form.querySelector<HTMLInputElement>('input[name="phone"]');
    if (phone && phone.value.trim()) {
      const digits = phone.value.replace(/[\s().-]/g, "").replace(/^\+213/, "0").replace(/^00213/, "0");
      if (!/^0[2-7]\d{7,8}$/.test(digits)) {
        ok = false;
        phone.setAttribute("aria-invalid", "true");
        this.showError(this.strings.invalidPhone);
      }
    }
    if (cfg.settings.termsRequired) {
      const terms = form.querySelector<HTMLInputElement>('input[name="terms"]');
      if (terms && !terms.checked) {
        ok = false;
        this.showError(pick(cfg.settings.termsLabel, this.lang));
      }
    }
    if (this.wilaya === null) {
      ok = false;
      this.showError(this.strings.chooseWilaya);
    }
    if (ok) this.showError("");
    return ok;
  }

  async submit(form: HTMLFormElement) {
    if (this.busy) return;
    if (!this.validate(form)) return;
    if (!this.quote) {
      await this.doQuote(false);
      if (!this.quote) return;
    }
    const root = this.getRoot();
    const btn = root?.querySelector<HTMLButtonElement>(".cf-submit");
    const cfg = this.cfg!;
    const data = new FormData(form);
    const customer = {
      fullName: String(data.get("full_name") ?? ""),
      phone: String(data.get("phone") ?? ""),
      phoneAlt: String(data.get("phone_alt") ?? ""),
      address: String(data.get("address") ?? ""),
      notes: String(data.get("notes") ?? ""),
      email: String(data.get("email") ?? ""),
      termsAccepted: data.get("terms") === "on",
    };
    this.busy = true;
    if (btn) {
      btn.dataset.label = btn.textContent ?? "";
      btn.textContent = this.strings.submitting;
      btn.disabled = true;
    }
    try {
      const res = await fetch(`${this.origin}/api/public/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...this.buildQuoteBody(),
          token: this.quote.token,
          idempotencyKey: idemKey(this.publicId),
          honeypot: String(data.get("company_website") ?? ""),
          customer,
        }),
      });
      const payload = await res.json();
      if (res.ok) {
        clearIdem(this.publicId);
        const success = root?.querySelector<HTMLElement>("[data-cf-success]");
        const orderEl = root?.querySelector<HTMLElement>("[data-cf-order]");
        form.classList.add("cf-hidden");
        if (success) success.classList.remove("cf-hidden");
        if (orderEl) orderEl.textContent = `${this.strings.successOrder}: ${payload.orderName ?? ""}`;
        notifyHeight(this.el);
        return;
      }
      if (payload.code === "price_changed" && payload.breakdown) {
        this.quote = { ...this.quote, breakdown: payload.breakdown };
        this.renderSummary();
        this.showError(payload.error);
        return;
      }
      this.showError(payload.error || this.strings.priceError);
    } catch {
      this.showError(this.strings.networkError);
    } finally {
      this.busy = false;
      if (btn) {
        btn.textContent = btn.dataset.label || pick(cfg.design.submitLabel, this.lang);
        btn.disabled = false;
      }
    }
  }
}

let cssInjected = false;
function injectCss() {
  if (cssInjected || document.getElementById("codflow-styles")) return;
  cssInjected = true;
  const style = document.createElement("style");
  style.id = "codflow-styles";
  style.textContent = CSS;
  document.head.appendChild(style);
}

function notifyHeight(el: HTMLElement) {
  try {
    const height = Math.ceil(el.getBoundingClientRect().height);
    if (window.parent !== window) {
      window.parent.postMessage({ type: "codflow:height", id: el.dataset.codflowForm, height }, "*");
    }
  } catch {
    /* ignore */
  }
}

export function mountAll() {
  const mounts = document.querySelectorAll<HTMLElement>("[data-codflow-form]");
  mounts.forEach((el) => {
    if (el.dataset.codflowMounted) return;
    el.dataset.codflowMounted = "1";
    void new CodFlowInstance(el).start();
  });
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAll);
  } else {
    mountAll();
  }
  (window as unknown as { CodFlow?: { mount: () => void } }).CodFlow = { mount: mountAll };
}
