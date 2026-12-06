import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, ExternalLink, PlugZap, ShieldCheck, TriangleAlert } from "lucide-react";
import { apiPost, ApiError } from "../lib/api";
import { useSession } from "../lib/session";
import { useI18n } from "../App";
import type { MessageKey } from "../lib/i18n";
import { Field, SectionCard, Spinner } from "../components/ui";
import { normalizeShopDomain } from "../../shared/shop";

export default function ConnectPage() {
  const { t } = useI18n();
  const { shops, refresh } = useSession();
  const [params] = useSearchParams();
  const [domain, setDomain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const connected = params.get("connected");
  const queryError = params.get("error");
  const errorText: Record<string, MessageKey> = {
    invalid_shop: "errInvalidShop",
    state_mismatch: "errStateMismatch",
    hmac_failed: "errHmacFailed",
    missing_code: "errMissingCode",
    shop_in_use: "errShopInUse",
    oauth_failed: "errOauthFailed",
  };

  const start = () => {
    const normalised = normalizeShopDomain(domain);
    if (!normalised) {
      setError(t(errorText.invalid_shop));
      return;
    }
    setError(null);
    window.location.href = `/auth/shopify/start?shop=${encodeURIComponent(normalised)}`;
  };

  const disconnect = async (shopId: string) => {
    if (!window.confirm(t("confirmDisconnect"))) return;
    setBusy(true);
    try {
      await apiPost("/api/shopify/disconnect", { shopId });
      await refresh();
      setToast(t("notConnected"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em]">{t("connectTitle")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">{t("connectSub")}</p>
      </header>

      {connected ? (
        <p className="flex items-center gap-2 rounded-[10px] bg-ok-soft px-4 py-3 text-sm font-medium text-ok" role="status">
          <CheckCircle2 className="size-4" /> {t("connected")}: {connected}
        </p>
      ) : null}
      {queryError ? (
        <p className="flex items-center gap-2 rounded-[10px] bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">
          <TriangleAlert className="size-4" /> {queryError ? t(errorText[queryError] ?? "errorGeneric") : null}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <SectionCard
          title={shops.length ? t("connectedShop") : t("connectStoreButton")}
          description={shops.length ? undefined : t("connectHint")}
        >
          <div className="space-y-4">
            {shops.map((store) => (
              <div key={store.id} className="rounded-[10px] border border-border bg-bg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-bold" dir="ltr">
                      {store.shopName ?? store.shopDomain}
                    </p>
                    <p className="font-mono text-xs text-muted" dir="ltr">
                      {store.shopDomain}
                    </p>
                  </div>
                  <span className="chip chip-ok">
                    <CheckCircle2 className="size-3.5" /> {t("connected")}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-muted">{t("currency")}</dt>
                    <dd className="font-semibold">{store.currencyCode ?? "DZD"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("scopes")}</dt>
                    <dd className="truncate font-mono" dir="ltr">
                      {store.scope ?? "read_products,write_orders"}
                    </dd>
                  </div>
                </dl>
                {store.tokenExpired ? <p className="mt-2 text-xs text-muted">{t("storeNeedsRefresh")}</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    className="btn-secondary btn-sm"
                    href={`https://${store.shopDomain}/admin`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="size-4" /> Shopify admin
                  </a>
                  <button
                    type="button"
                    className="btn-danger btn-sm ms-auto"
                    onClick={() => void disconnect(store.id)}
                    disabled={busy}
                  >
                    {busy ? <Spinner /> : null} {t("disconnect")}
                  </button>
                </div>
              </div>
            ))}

            {shops.length ? (
              <Link to="/forms" className="btn-primary">
                {t("navForms")}
              </Link>
            ) : null}

            <Field
              label={shops.length ? t("connectStoreButton") : t("shopDomain")}
              htmlFor="shop-domain"
              hint={shops.length ? t("connectHint") : undefined}
              error={error ?? undefined}
            >
              <div className="flex gap-2">
                <input
                  id="shop-domain"
                  className="input"
                  dir="ltr"
                  placeholder="your-store.myshopify.com"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") start();
                  }}
                />
                <button type="button" className="btn-primary shrink-0" onClick={start} disabled={busy || domain.trim().length < 2}>
                  <PlugZap className="size-4" /> {t("connectStoreButton")}
                </button>
              </div>
            </Field>
            <p className="rounded-[9px] bg-bg px-3 py-2.5 text-xs text-muted">
              {t("shopDomainHint")} <span className="font-mono">read_products, write_orders</span>.
            </p>
          </div>
        </SectionCard>

        <SectionCard title={t("connectPointsTitle")}>
          <ul className="space-y-3 text-sm">
            {(["connectPoint1", "connectPoint2", "connectPoint3"] as const).map((n) => (
              <li key={n} className="flex gap-3">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
                <div>
                  <p className="font-semibold">{t(`${n}Title` as MessageKey)}</p>
                  <p className="text-muted">{t(`${n}Body` as MessageKey)}</p>
                </div>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      {toast ? (
        <p className="rounded-[10px] bg-surface-2 px-4 py-2 text-sm" role="status">
          {toast}
        </p>
      ) : null}
    </div>
  );
}
