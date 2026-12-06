import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PackageSearch, RefreshCw } from "lucide-react";
import { WILAYAS } from "../../../shared/data/wilayas";
import type { FormConfig, Lang, ProductConfig, ShopRecord } from "../../../shared/types";
import { formatMoney } from "../../../shared/money";
import { useI18n } from "../../App";
import { apiGet, apiPost, ApiError } from "../../lib/api";
import { Dialog, Field, MoneyInput, SectionCard, Spinner, Toggle, Toast } from "../../components/ui";
import { LocalizedEditor, type PanelProps } from "./panels";

type ProductListItem = {
  id: string;
  title: string;
  handle: string;
  image: string | null;
  variants: { id: string; title: string; price: string }[];
};

export function ProductPanel({
  config,
  update,
  formId,
  shopId,
  shops,
  onShopChange,
}: PanelProps & {
  formId: string;
  shopId: string | null;
  shops: ShopRecord[];
  onShopChange: (shopId: string | null) => Promise<void>;
}) {
  const { t, lang } = useI18n();
  const activeShop = shops.find((candidate) => candidate.id === shopId) ?? null;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [products, setProducts] = useState<ProductListItem[] | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadProducts = async (term = "") => {
    setProducts(null);
    setError(null);
    try {
      const data = await apiGet<{ products: ProductListItem[] }>(
        `/api/shopify/products?formId=${encodeURIComponent(formId)}&search=${encodeURIComponent(term)}`,
      );
      setProducts(data.products);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
      setProducts([]);
    }
  };

  useEffect(() => {
    if (pickerOpen) void loadProducts(search);
    // reload only when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickerOpen]);

  const sync = async (variantGid: string) => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiPost<{ product: ProductConfig }>("/api/shopify/sync-product", { formId, variantGid });
      update((draft) => {
        draft.product = data.product;
      });
      setPickerOpen(false);
      setToast(t("productSynced"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard title={t("productTitle")} description={t("productSub")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("language")} htmlFor="form-language">
            <select
              id="form-language"
              className="input"
              value={config.settings.language}
              onChange={(e) => update((d) => void (d.settings.language = e.target.value as Lang))}
            >
              <option value="ar">العربية</option>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </Field>
          <Field label={t("displayMode")} htmlFor="form-display">
            <select
              id="form-display"
              className="input"
              value={config.settings.displayMode}
              onChange={(e) =>
                update((d) => void (d.settings.displayMode = e.target.value as FormConfig["settings"]["displayMode"]))
              }
            >
              <option value="embedded">{t("modeEmbedded")}</option>
              <option value="modal">{t("modeModal")}</option>
              <option value="compact">{t("modeCompact")}</option>
            </select>
          </Field>
          <Field label={t("maxQty")} htmlFor="max-qty">
            <input
              id="max-qty"
              type="number"
              min={1}
              max={100}
              className="input tabular-nums"
              value={config.settings.maxQty}
              onChange={(e) =>
                update((d) => void (d.settings.maxQty = Math.min(100, Math.max(1, Number(e.target.value) || 1))))
              }
            />
          </Field>
          <Field label={t("wilaya")} htmlFor="default-wilaya">
            <select
              id="default-wilaya"
              className="input"
              value={config.settings.defaultWilaya ?? ""}
              onChange={(e) =>
                update((d) => void (d.settings.defaultWilaya = e.target.value ? Number(e.target.value) : null))
              }
            >
              <option value="">—</option>
              {WILAYAS.map((w) => (
                <option key={w.code} value={w.code}>
                  {w.code} — {w.fr}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3 rounded-[9px] border border-border px-3 py-2">
            <span className="text-sm font-medium">{t("termsRequired")}</span>
            <Toggle
              checked={config.settings.termsRequired}
              label={t("termsRequired")}
              onChange={(next) => update((d) => void (d.settings.termsRequired = next))}
            />
          </div>
          <LocalizedEditor
            label={t("termsLabel")}
            value={config.settings.termsLabel}
            onChange={(v) => update((d) => void (d.settings.termsLabel = v))}
          />
          <LocalizedEditor label={t("codNote")} value={config.settings.codNote} onChange={(v) => update((d) => void (d.settings.codNote = v))} />
        </div>
      </SectionCard>

      <SectionCard
        title={t("chooseProduct")}
        description={activeShop ? activeShop.shopName ?? activeShop.shopDomain : t("needShop")}
        actions={
          activeShop ? (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setPickerOpen(true)}>
              <PackageSearch className="size-4" />
              {config.product.variantGid ? t("changeProduct") : t("chooseProduct")}
            </button>
          ) : (
            <Link to="/connect" className="btn-secondary btn-sm">
              {t("connectStore")}
            </Link>
          )
        }
      >
        {shops.length > 0 ? (
          <Field label={t("storeLabel")} hint={t("storeHint")} htmlFor="form-store">
            <select
              id="form-store"
              className="input"
              value={shopId ?? ""}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value || null;
                setBusy(true);
                setError(null);
                void onShopChange(next)
                  .then(() => {
                    setProducts(null);
                    setToast(t("saved"));
                  })
                  .catch((err) => setError(err instanceof ApiError ? err.message : t("errorGeneric")))
                  .finally(() => setBusy(false));
              }}
            >
              <option value="">{t("storeNone")}</option>
              {shops.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.shopName ?? candidate.shopDomain}
                  {candidate.tokenExpired ? ` — ${t("storeNeedsRefresh")}` : ""}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {error ? <p className="mt-3 rounded-[9px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[10px] border border-border bg-bg p-3">
          {config.product.imageUrl ? (
            <img src={config.product.imageUrl} alt="" className="size-14 rounded-[8px] object-cover" loading="lazy" />
          ) : (
            <div className="grid size-14 place-items-center rounded-[8px] bg-surface-2 text-muted">
              <PackageSearch className="size-5" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{config.product.title || "—"}</p>
            <p className="truncate font-mono text-[11px] text-muted" dir="ltr">
              {config.product.variantGid ?? "manual"}
            </p>
          </div>
          <span className={`chip ${config.product.mode === "shopify" ? "chip-ok" : "chip-warn"}`}>
            {config.product.mode === "shopify" ? "Shopify" : "Manual"}
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t("manualPrice")} hint={t("manualPriceHint")} htmlFor="manual-price">
            <MoneyInput
              id="manual-price"
              currency={config.delivery.currency}
              value={config.product.manualPriceCents}
              onChange={(cents) => update((d) => void (d.product.manualPriceCents = cents))}
            />
          </Field>
          <Field label={t("productTitleLabel")} htmlFor="manual-title">
            <input
              id="manual-title"
              className="input"
              value={config.product.title}
              onChange={(e) => update((d) => void (d.product.title = e.target.value))}
            />
          </Field>
        </div>
      </SectionCard>

      <Dialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={t("chooseProduct")}
        closeLabel={t("close")}
        width="max-w-2xl"
      >
        <div className="flex gap-2">
          <input
            className="input"
            placeholder={t("searchProducts")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void loadProducts(search);
            }}
          />
          <button type="button" className="btn-secondary" onClick={() => void loadProducts(search)}>
            <RefreshCw className="size-4" /> {t("searchProducts")}
          </button>
        </div>
        {error ? <p className="mt-3 rounded-[9px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
        <div className="mt-3 max-h-[55vh] overflow-auto">
          {products === null ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted">
              <Spinner /> {t("loading")}
            </div>
          ) : products.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{t("noProducts")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {products.map((product) => (
                <li key={product.id} className="py-3">
                  <div className="flex items-center gap-3">
                    {product.image ? (
                      <img src={product.image} alt="" className="size-10 rounded-[7px] object-cover" loading="lazy" />
                    ) : null}
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold">{product.title}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {product.variants.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        className="btn-secondary btn-sm"
                        disabled={busy}
                        onClick={() => void sync(variant.id)}
                      >
                        {variant.title === "Default Title" ? t("select") : variant.title} ·{" "}
                        {formatMoney(Math.round(Number(variant.price) * 100), config.delivery.currency, lang)}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Dialog>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
