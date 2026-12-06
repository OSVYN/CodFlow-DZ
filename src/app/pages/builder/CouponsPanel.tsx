import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Coupon } from "../../../shared/types";
import { formatMoney } from "../../../shared/money";
import { useI18n } from "../../App";
import { apiDelete, apiPatch, apiPost, ApiError } from "../../lib/api";
import { Dialog, Field, MoneyInput, SectionCard, Spinner, Toggle, Toast } from "../../components/ui";

export function CouponsPanel({
  formId,
  coupons,
  reload,
}: {
  formId: string;
  coupons: Coupon[];
  reload: () => Promise<void>;
}) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [type, setType] = useState<Coupon["type"]>("percent");
  const [value, setValue] = useState<number | null>(1000);
  const [minQty, setMinQty] = useState("");
  const [minSubtotal, setMinSubtotal] = useState<number | null>(null);
  const [usageLimit, setUsageLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiPost(`/api/forms/${formId}/coupons`, {
        code,
        type,
        value: type === "free_delivery" ? 0 : value ?? 0,
        minQty: minQty ? Number(minQty) : null,
        minSubtotal,
        startsAt: null,
        endsAt: null,
        active: true,
        usageLimit: usageLimit ? Number(usageLimit) : null,
      });
      setOpen(false);
      setCode("");
      setValue(1000);
      await reload();
      setToast(t("saved"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (coupon: Coupon) => {
    try {
      await apiPatch(`/api/forms/${formId}/coupons/${coupon.id}`, {
        code: coupon.code,
        type: coupon.type,
        value: coupon.value,
        minQty: coupon.minQty,
        minSubtotal: coupon.minSubtotal,
        startsAt: coupon.startsAt,
        endsAt: coupon.endsAt,
        active: !coupon.active,
        usageLimit: coupon.usageLimit,
      });
      await reload();
    } catch (err) {
      setToast(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const remove = async (coupon: Coupon) => {
    try {
      await apiDelete(`/api/forms/${formId}/coupons/${coupon.id}`);
      await reload();
    } catch (err) {
      setToast(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const typeLabel = (kind: Coupon["type"]) =>
    kind === "percent" ? t("typePercent") : kind === "fixed" ? t("typeFixed") : t("typeFreeDelivery");

  return (
    <>
      <SectionCard
        title={t("couponsTitle")}
        description={t("couponsSub")}
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}>
            <Plus className="size-4" /> {t("createCoupon")}
          </button>
        }
      >
        {coupons.length === 0 ? (
          <p className="rounded-[9px] border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
            {t("noCoupons")}
          </p>
        ) : (
          <div className="overflow-auto rounded-[9px] border border-border">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-surface-2 text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 text-start font-semibold">{t("couponCode")}</th>
                  <th className="px-3 py-2 text-start font-semibold">{t("couponType")}</th>
                  <th className="px-3 py-2 text-start font-semibold">{t("value")}</th>
                  <th className="px-3 py-2 text-start font-semibold">{t("used")}</th>
                  <th className="px-3 py-2 text-end font-semibold">{t("active")}</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => (
                  <tr key={coupon.id} className="border-t border-border">
                    <td className="px-3 py-2 font-mono text-[12px]" dir="ltr">
                      {coupon.code}
                    </td>
                    <td className="px-3 py-2">{typeLabel(coupon.type)}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {coupon.type === "percent"
                        ? `${coupon.value / 100}%`
                        : coupon.type === "fixed"
                          ? formatMoney(coupon.value, "DZD", lang)
                          : "—"}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {coupon.usedCount}
                      {coupon.usageLimit ? ` / ${coupon.usageLimit}` : ""}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <Toggle checked={coupon.active} label={t("active")} onChange={() => void toggle(coupon)} />
                        <button
                          type="button"
                          className="btn-ghost btn-sm text-danger"
                          aria-label={t("delete")}
                          onClick={() => void remove(coupon)}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("createCoupon")}
        closeLabel={t("close")}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              {t("cancel")}
            </button>
            <button type="button" className="btn-primary" onClick={() => void create()} disabled={busy || code.trim().length < 2}>
              {busy ? <Spinner /> : <Plus className="size-4" />} {t("createCoupon")}
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("couponCode")} htmlFor="coupon-code">
            <input
              id="coupon-code"
              className="input font-mono uppercase"
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
              placeholder="RAMADAN10"
            />
          </Field>
          <Field label={t("couponType")} htmlFor="coupon-type">
            <select id="coupon-type" className="input" value={type} onChange={(e) => setType(e.target.value as Coupon["type"])}>
              <option value="percent">{t("typePercent")}</option>
              <option value="fixed">{t("typeFixed")}</option>
              <option value="free_delivery">{t("typeFreeDelivery")}</option>
            </select>
          </Field>
          {type === "free_delivery" ? null : (
            <Field label={t("value")} htmlFor="coupon-value">
              {type === "percent" ? (
                <input
                  id="coupon-value"
                  type="number"
                  min={0}
                  max={100}
                  className="input tabular-nums"
                  value={(value ?? 0) / 100}
                  onChange={(e) => setValue(Math.round(Math.min(100, Math.max(0, Number(e.target.value) || 0)) * 100))}
                />
              ) : (
                <MoneyInput id="coupon-value" value={value} onChange={setValue} />
              )}
            </Field>
          )}
          <Field label={t("minQty")} htmlFor="coupon-minqty" hint={t("optional")}>
            <input
              id="coupon-minqty"
              type="number"
              min={1}
              className="input tabular-nums"
              value={minQty}
              onChange={(e) => setMinQty(e.target.value)}
            />
          </Field>
          <Field label={t("minSubtotal")} htmlFor="coupon-minsub" hint={t("optional")}>
            <MoneyInput id="coupon-minsub" value={minSubtotal} onChange={setMinSubtotal} />
          </Field>
          <Field label={t("usageLimit")} htmlFor="coupon-limit" hint={t("optional")}>
            <input
              id="coupon-limit"
              type="number"
              min={1}
              className="input tabular-nums"
              value={usageLimit}
              onChange={(e) => setUsageLimit(e.target.value)}
            />
          </Field>
        </div>
        {error ? <p className="mt-3 rounded-[9px] bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
      </Dialog>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
