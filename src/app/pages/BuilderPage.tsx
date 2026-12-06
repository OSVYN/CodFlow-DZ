import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, ExternalLink, Monitor, Save, Smartphone } from "lucide-react";
import type { Coupon, FormConfig, FormRecord } from "../../shared/types";
import { apiGet, apiPut, ApiError } from "../lib/api";
import { useI18n } from "../App";
import { Spinner, Toast } from "../components/ui";
import { buildPreviewDoc } from "../lib/preview";
import { useSession } from "../lib/session";
import { FieldsPanel, DeliveryPanel, OffersPanel, DesignPanel } from "./builder/panels";
import { ProductPanel } from "./builder/ProductPanel";
import { CouponsPanel } from "./builder/CouponsPanel";

type Tab = "fields" | "delivery" | "offers" | "coupons" | "design" | "product";

export default function BuilderPage() {
  const { id } = useParams();
  const { t } = useI18n();
  const { shops } = useSession();
  const [form, setForm] = useState<FormRecord | null>(null);
  const [config, setConfig] = useState<FormConfig | null>(null);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [name, setName] = useState("");
  const [tab, setTab] = useState<Tab>("fields");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [device, setDevice] = useState<"phone" | "desktop">("phone");
  const [showPreview, setShowPreview] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const data = await apiGet<{ form: FormRecord; coupons: Coupon[] }>(`/api/forms/${id}`);
      setForm(data.form);
      setConfig(data.form.config);
      setName(data.form.name);
      setCoupons(data.coupons);
      setTick((v) => v + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
    }
  }, [id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Rebinding a form to another store is an explicit save on this form only;
   * the server resets its product choice because a variant belongs to one store.
   */
  const changeShop = useCallback(
    async (shopId: string | null) => {
      if (!id) return;
      const data = await apiPut<{ form: FormRecord }>(`/api/forms/${id}`, { shopId });
      setForm(data.form);
      setConfig(data.form.config);
      setName(data.form.name);
      setTick((v) => v + 1);
      setDirty(false);
    },
    [id],
  );

  useEffect(() => {
    if (!dirty) return;
    const warning = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warning);
    return () => window.removeEventListener("beforeunload", warning);
  }, [dirty]);

  const update = useCallback((mutate: (draft: FormConfig) => void) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      mutate(next);
      return next;
    });
    setDirty(true);
  }, []);

  const save = async (): Promise<boolean> => {
    if (!id || !config) return false;
    setSaving(true);
    setError(null);
    try {
      const data = await apiPut<{ form: FormRecord }>(`/api/forms/${id}`, { name: name.trim() || "Untitled form", config });
      setForm(data.form);
      setConfig(data.form.config);
      setName(data.form.name);
      setDirty(false);
      setTick((v) => v + 1);
      setToast(t("saved"));
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toggleLive = async () => {
    if (!form || !id) return;
    if (dirty && !(await save())) return;
    try {
      const data = await apiPut<{ form: FormRecord }>(`/api/forms/${id}`, {
        status: form.status === "active" ? "inactive" : "active",
      });
      setForm(data.form);
      setConfig(data.form.config);
      setToast(data.form.status === "active" ? t("liveNow") : t("draftNow"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
    }
  };

  const tabs = useMemo(
    () =>
      [
        ["fields", t("tabFields")],
        ["delivery", t("tabDelivery")],
        ["offers", t("tabOffers")],
        ["coupons", t("tabCoupons")],
        ["design", t("tabDesign")],
        ["product", t("tabProduct")],
      ] as [Tab, string][],
    [t],
  );

  if (error && !form) {
    return <p className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>;
  }
  if (!form || !config) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted">
        <Spinner /> {t("loading")}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link to="/forms" className="btn-ghost btn-sm">
          <ArrowLeft className="size-4" /> {t("backToForms")}
        </Link>
        <span className={`chip ${form.status === "active" ? "chip-ok" : ""}`}>
          <span className={`size-1.5 rounded-full ${form.status === "active" ? "bg-ok" : "bg-border-strong"}`} />
          {form.status === "active" ? t("statusActive") : t("statusInactive")}
        </span>
        {dirty ? <span className="chip chip-warn">{t("unsaved")}</span> : null}
      </div>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="sr-only">{name || t("formName")}</h1>
          <label htmlFor="form-title" className="sr-only">
            {t("formName")}
          </label>
          <input
            id="form-title"
            className="-ms-2 w-full max-w-xl rounded-[8px] border border-transparent bg-transparent px-2 py-1 text-[24px] font-bold tracking-[-0.02em] outline-none hover:border-border focus:border-accent focus:bg-surface"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
          />
          <p className="mt-0.5 font-mono text-[11px] text-muted" dir="ltr">
            {form.publicId}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" onClick={() => void toggleLive()}>
            {form.status === "active" ? t("deactivate") : t("activate")}
          </button>
          <Link to={`/forms/${form.id}/export`} className="btn-secondary">
            <Download className="size-4" /> {t("export")}
          </Link>
          <button type="button" className="btn-primary" onClick={() => void save()} disabled={saving || !dirty}>
            {saving ? <Spinner /> : <Save className="size-4" />}
            {saving ? t("saving") : t("save")}
          </button>
        </div>
      </header>

      {error ? (
        <p className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-3">
          <div className="flex gap-1 overflow-x-auto rounded-[10px] border border-border bg-surface p-1" role="tablist">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`shrink-0 rounded-[7px] px-3 py-1.5 text-sm font-semibold transition-colors ${
                  tab === key ? "bg-heading text-white" : "text-muted hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {label}
                {key === "coupons" && coupons.length ? (
                  <span className="ms-1.5 text-[11px] opacity-70">{coupons.length}</span>
                ) : null}
              </button>
            ))}
          </div>

          <div className="rise">
            {tab === "fields" ? <FieldsPanel config={config} update={update} /> : null}
            {tab === "delivery" ? <DeliveryPanel config={config} update={update} /> : null}
            {tab === "offers" ? <OffersPanel config={config} update={update} /> : null}
            {tab === "coupons" ? <CouponsPanel formId={form.id} coupons={coupons} reload={load} /> : null}
            {tab === "design" ? <DesignPanel config={config} update={update} /> : null}
            {tab === "product" ? (
              <ProductPanel
                config={config}
                update={update}
                formId={form.id}
                shopId={form.shopId}
                shops={shops}
                onShopChange={changeShop}
              />
            ) : null}
          </div>
        </div>

        <div className="min-w-0">
          <div className="hidden xl:sticky xl:top-4 xl:block">
            <PreviewCard
              form={form}
              device={device}
              setDevice={setDevice}
              tick={tick}
              dirty={dirty}
              label={t("previewTitle")}
              hint={t("previewHint")}
            />
          </div>
          <div className="xl:hidden">
            <button type="button" className="btn-secondary w-full" onClick={() => setShowPreview((v) => !v)} aria-expanded={showPreview}>
              <Smartphone className="size-4" /> {showPreview ? t("close") : t("previewTitle")}
            </button>
            {showPreview ? (
              <div className="mt-3">
                <PreviewCard
                  form={form}
                  device={device}
                  setDevice={setDevice}
                  tick={tick}
                  dirty={dirty}
                  label={t("previewTitle")}
                  hint={t("previewHint")}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function PreviewCard({
  form,
  device,
  setDevice,
  tick,
  dirty,
  label,
  hint,
}: {
  form: FormRecord;
  device: "phone" | "desktop";
  setDevice: (next: "phone" | "desktop") => void;
  tick: number;
  dirty: boolean;
  label: string;
  hint: string;
}) {
  const { t } = useI18n();
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{label}</span>
          <Link to={`/forms/${form.id}/preview`} className="btn-ghost btn-sm" aria-label={t("preview")} title={t("preview")}>
            <ExternalLink className="size-3.5" />
          </Link>
        </div>
        <div className="inline-flex rounded-full border border-border bg-bg p-0.5">
          <button
            type="button"
            className={`rounded-full px-2 py-0.5 ${device === "phone" ? "bg-heading text-white" : "text-muted"}`}
            onClick={() => setDevice("phone")}
            aria-label={t("previewMobile")}
          >
            <Smartphone className="size-3.5" />
          </button>
          <button
            type="button"
            className={`rounded-full px-2 py-0.5 ${device === "desktop" ? "bg-heading text-white" : "text-muted"}`}
            onClick={() => setDevice("desktop")}
            aria-label={t("previewDesktop")}
          >
            <Monitor className="size-3.5" />
          </button>
        </div>
      </div>
      {dirty ? <p className="bg-accent-soft px-3 py-1.5 text-[11px] font-medium text-accent">{t("saveFirst")}</p> : null}
      <div className={`bg-[#F4F5F1] p-3 ${device === "phone" ? "" : "sm:p-2"}`}>
        <div className={`mx-auto overflow-hidden rounded-[14px] border border-border bg-surface ${device === "phone" ? "max-w-[360px]" : "w-full"}`}>
          <iframe
            key={`${form.id}-${tick}-${device}`}
            title={label}
            srcDoc={buildPreviewDoc(form.publicId, "embedded")}
            className="block w-full border-0"
            style={{ height: 640 }}
          />
        </div>
      </div>
      <p className="border-t border-border px-3 py-2 text-[11px] text-muted">{hint}</p>
    </div>
  );
}
