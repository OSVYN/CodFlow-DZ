import { useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Plus, Trash2, Upload, Wand2 } from "lucide-react";
import { COMMUNES_BY_WILAYA } from "../../../shared/data/communes";
import { WILAYAS } from "../../../shared/data/wilayas";
import { FIELD_KEYS, type FieldKey, type FormConfig, type Lang, type Localized, type Offer } from "../../../shared/types";
import { newOffer } from "../../../shared/defaults";
import { formatMoney, parseAmount, formatNumber } from "../../../shared/money";
import { useI18n } from "../../App";
import type { MessageKey } from "../../lib/i18n";
import { Field, MoneyInput, SectionCard, Toggle, Toast } from "../../components/ui";

export type PanelProps = {
  config: FormConfig;
  update: (mutate: (draft: FormConfig) => void) => void;
};

const LANGS: Lang[] = ["ar", "fr", "en"];

export function LocalizedEditor({
  label,
  value,
  onChange,
  textarea = false,
  rows = 2,
}: {
  label: string;
  value: Localized;
  onChange: (next: Localized) => void;
  textarea?: boolean;
  rows?: number;
}) {
  const [lang, setLang] = useState<Lang>("ar");
  const id = useId();
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="label mb-0" htmlFor={`${id}-${lang}`}>
          {label}
        </label>
        <div className="inline-flex rounded-full border border-border p-0.5">
          {LANGS.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                lang === code ? "bg-heading text-white" : "text-muted"
              }`}
              aria-pressed={lang === code}
            >
              {code}
            </button>
          ))}
        </div>
      </div>
      {textarea ? (
        <textarea
          id={`${id}-${lang}`}
          className="input"
          dir={lang === "ar" ? "rtl" : "ltr"}
          rows={rows}
          value={value[lang]}
          onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
        />
      ) : (
        <input
          id={`${id}-${lang}`}
          className="input"
          dir={lang === "ar" ? "rtl" : "ltr"}
          value={value[lang]}
          onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
        />
      )}
    </div>
  );
}

const fieldNameKeys: Record<FieldKey, MessageKey> = {
  full_name: "fieldFullName",
  phone: "fieldPhone",
  phone_alt: "fieldPhoneAlt",
  wilaya: "fieldWilaya",
  commune: "fieldCommune",
  address: "fieldAddress",
  delivery_method: "fieldDeliveryMethod",
  quantity: "fieldQuantity",
  variant: "fieldVariant",
  product: "fieldProduct",
  notes: "fieldNotes",
  email: "fieldEmail",
};

export function FieldsPanel({ config, update }: PanelProps) {
  const { t } = useI18n();
  return (
    <SectionCard title={t("fieldsTitle")} description={t("fieldsSub")}>
      <div className="divide-y divide-border">
        {FIELD_KEYS.map((key) => {
          const field = config.fields[key];
          return (
            <details key={key} className="group py-2.5">
              <summary className="flex cursor-pointer list-none items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{t(fieldNameKeys[key])}</span>
                  <span className="block truncate text-xs text-muted" dir="auto">
                    {field.label[config.settings.language] || field.label.en}
                  </span>
                </span>
                <span className={`chip ${field.enabled ? "chip-ok" : ""}`}>{field.enabled ? t("fieldEnabled") : t("off")}</span>
                <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3 rounded-[9px] border border-border px-3 py-2">
                  <span className="text-sm">{t("fieldEnabled")}</span>
                  <Toggle
                    checked={field.enabled}
                    label={t("fieldEnabled")}
                    onChange={(next) =>
                      update((draft) => {
                        draft.fields[key].enabled = next;
                        if (!next) draft.fields[key].required = false;
                      })
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-[9px] border border-border px-3 py-2">
                  <span className="text-sm">{t("fieldRequired")}</span>
                  <Toggle
                    checked={field.required}
                    label={t("fieldRequired")}
                    disabled={!field.enabled}
                    onChange={(next) =>
                      update((draft) => {
                        draft.fields[key].required = next;
                      })
                    }
                  />
                </div>
                {LANGS.map((lang) => (
                  <div key={lang}>
                    <label className="label" htmlFor={`${key}-${lang}`}>
                      {t(lang === "ar" ? "labelAr" : lang === "fr" ? "labelFr" : "labelEn")}
                    </label>
                    <input
                      id={`${key}-${lang}`}
                      className="input"
                      dir={lang === "ar" ? "rtl" : "ltr"}
                      value={field.label[lang]}
                      onChange={(e) =>
                        update((draft) => {
                          draft.fields[key].label[lang] = e.target.value;
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </SectionCard>
  );
}

type RateRow = { home: number | null; desk: number | null; disabled: boolean };

function csvEscape(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
export function DeliveryPanel({ config, update }: PanelProps) {
  const { t, lang } = useI18n();
  const [search, setSearch] = useState("");
  const [bulkHome, setBulkHome] = useState<number | null>(null);
  const [bulkDesk, setBulkDesk] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const currency = config.delivery.currency;

  const rate = (code: number): RateRow => {
    const raw = config.delivery.perWilaya[String(code)] ?? {};
    return {
      home: raw.home === undefined ? config.delivery.defaultHome : raw.home,
      desk: raw.desk === undefined ? config.delivery.defaultDesk : raw.desk,
      disabled: raw.disabled === true,
    };
  };

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return WILAYAS;
    return WILAYAS.filter(
      (w) =>
        String(w.code).includes(needle) ||
        w.fr.toLowerCase().includes(needle) ||
        w.en.toLowerCase().includes(needle) ||
        w.ar.includes(needle),
    );
  }, [search]);

  const setRate = (code: number, patch: Partial<RateRow>) => {
    update((draft) => {
      const key = String(code);
      const current = draft.delivery.perWilaya[key] ?? {};
      draft.delivery.perWilaya[key] = { ...current, ...patch };
    });
  };

  const download = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const csv = (rows: (w: (typeof WILAYAS)[number]) => RateRow) =>
    [
      "wilaya,name,home,desk,disabled",
      ...WILAYAS.map((w) => {
        const r = rows(w);
        return [w.code, w.fr, r.home === null ? "" : formatNumber(r.home), r.desk === null ? "" : formatNumber(r.desk), r.disabled ? 1 : 0]
          .map(csvEscape)
          .join(",");
      }),
    ].join("\n");

  const importCsv = async (file: File) => {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    const columns = (lines.shift() ?? "").toLowerCase().split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (!columns.includes("wilaya")) {
      setToast(t("importError"));
      return;
    }
    const at = (name: string) => columns.indexOf(name);
    const iCode = at("wilaya");
    const iHome = at("home");
    const iDesk = at("desk");
    const iDisabled = at("disabled");
    const next: Record<string, RateRow> = {};
    let count = 0;
    for (const line of lines) {
      const cells = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const code = Number(cells[iCode]);
      if (!Number.isInteger(code) || code < 1 || code > 69) continue;
      const home = iHome >= 0 && cells[iHome] ? parseAmount(cells[iHome]) : null;
      const desk = iDesk >= 0 && cells[iDesk] ? parseAmount(cells[iDesk]) : null;
      const flag = iDisabled >= 0 ? (cells[iDisabled] ?? "") : "";
      next[String(code)] = { home, desk, disabled: flag === "1" || flag.toLowerCase() === "true" };
      count += 1;
    }
    if (!count) {
      setToast(t("importError"));
      return;
    }
    update((draft) => {
      draft.delivery.perWilaya = { ...draft.delivery.perWilaya, ...next };
    });
    setToast(`${t("importDone")}: ${count}`);
  };

  return (
    <div className="space-y-4">
      <SectionCard title={t("deliveryTitle")} description={t("deliverySub")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-[9px] border border-border px-3 py-2">
            <span className="text-sm font-medium">{t("homeDelivery")}</span>
            <Toggle
              checked={config.delivery.methodHome}
              label={t("homeDelivery")}
              onChange={(next) => update((d) => void (d.delivery.methodHome = next))}
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-[9px] border border-border px-3 py-2">
            <span className="text-sm font-medium">{t("deskDelivery")}</span>
            <Toggle
              checked={config.delivery.methodDesk}
              label={t("deskDelivery")}
              onChange={(next) => update((d) => void (d.delivery.methodDesk = next))}
            />
          </div>
          <Field label={t("defaultHome")} htmlFor="default-home">
            <MoneyInput
              id="default-home"
              currency={currency}
              value={config.delivery.defaultHome}
              onChange={(cents) => update((d) => void (d.delivery.defaultHome = cents ?? 0))}
            />
          </Field>
          <Field label={t("defaultDesk")} htmlFor="default-desk">
            <MoneyInput
              id="default-desk"
              currency={currency}
              value={config.delivery.defaultDesk}
              onChange={(cents) => update((d) => void (d.delivery.defaultDesk = cents ?? 0))}
            />
          </Field>
          <Field label={t("freeOver")} hint={t("freeOverHint")} htmlFor="free-over">
            <MoneyInput
              id="free-over"
              currency={currency}
              value={config.delivery.freeOver}
              onChange={(cents) => update((d) => void (d.delivery.freeOver = cents))}
            />
          </Field>
          <Field label={t("currency")} htmlFor="currency">
            <input
              id="currency"
              className="input uppercase"
              maxLength={3}
              value={config.delivery.currency}
              onChange={(e) => update((d) => void (d.delivery.currency = e.target.value.toUpperCase()))}
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-4">
          <Field label={t("bulkHome")} className="w-40" htmlFor="bulk-home">
            <MoneyInput id="bulk-home" currency={currency} value={bulkHome} onChange={setBulkHome} />
          </Field>
          <Field label={t("bulkDesk")} className="w-40" htmlFor="bulk-desk">
            <MoneyInput id="bulk-desk" currency={currency} value={bulkDesk} onChange={setBulkDesk} />
          </Field>
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              update((d) => {
                for (const w of WILAYAS) {
                  const key = String(w.code);
                  d.delivery.perWilaya[key] = {
                    ...d.delivery.perWilaya[key],
                    ...(bulkHome !== null ? { home: bulkHome } : {}),
                    ...(bulkDesk !== null ? { desk: bulkDesk } : {}),
                  };
                }
              })
            }
          >
            <Wand2 className="size-4" /> {t("applyAll")}
          </button>
        </div>
      </SectionCard>

      <SectionCard
        title={t("allWilayas")}
        description={t("fieldsSummary", {
          count: WILAYAS.length,
          fee: formatMoney(config.delivery.defaultHome, currency, lang),
          method: t("defaultHome").toLowerCase(),
        })}
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => download(csv(() => ({ home: null, desk: null, disabled: false })), "codflow-rates-template.csv")}>
              <Download className="size-3.5" /> {t("csvTemplate")}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => download(csv((w) => rate(w.code)), "codflow-rates.csv")}>
              <Download className="size-3.5" /> {t("exportCsv")}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
              <Upload className="size-3.5" /> {t("importCsv")}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importCsv(file);
                e.target.value = "";
              }}
            />
          </div>
        }
      >
        <input
          className="input mb-3 max-w-xs"
          placeholder={t("searchWilaya")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t("searchWilaya")}
        />
        <div className="max-h-[420px] overflow-auto rounded-[9px] border border-border">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t("wilaya")}</th>
                <th className="px-3 py-2 text-start font-semibold">{t("homeFee")}</th>
                <th className="px-3 py-2 text-start font-semibold">{t("deskFee")}</th>
                <th className="px-3 py-2 text-end font-semibold">{t("disabled")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((w) => {
                const r = rate(w.code);
                return (
                  <tr key={w.code} className="border-t border-border">
                    <td className="px-3 py-1.5">
                      <span className="font-mono text-[11px] text-muted">{String(w.code).padStart(2, "0")}</span>{" "}
                      <span className="font-medium">{w.fr}</span>
                      <span className="ms-1 text-xs text-muted" dir="rtl">
                        {w.ar}
                      </span>
                    </td>
                    <td className="px-3 py-1.5">
                      <MoneyInput
                        currency={currency}
                        value={r.home}
                        disabled={r.disabled || !config.delivery.methodHome}
                        className="w-32"
                        onChange={(cents) => setRate(w.code, { home: cents })}
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <MoneyInput
                        currency={currency}
                        value={r.desk}
                        disabled={r.disabled || !config.delivery.methodDesk}
                        className="w-32"
                        onChange={(cents) => setRate(w.code, { desk: cents })}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-end">
                      <Toggle checked={r.disabled} label={`${w.fr} disabled`} onChange={(next) => setRate(w.code, { disabled: next })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <CommuneOverrides config={config} update={update} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function CommuneOverrides({ config, update }: PanelProps) {
  const { t, lang } = useI18n();
  const [wilaya, setWilaya] = useState(16);
  const [commune, setCommune] = useState("");
  const [home, setHome] = useState<number | null>(null);
  const [desk, setDesk] = useState<number | null>(null);
  const communes = COMMUNES_BY_WILAYA.get(wilaya) ?? [];
  const entries = Object.entries(config.delivery.communeOverrides);

  const add = () => {
    if (!commune) return;
    update((d) => {
      d.delivery.communeOverrides[`${wilaya}::${commune}`] = {
        ...(home !== null ? { home } : {}),
        ...(desk !== null ? { desk } : {}),
      };
    });
    setCommune("");
    setHome(null);
    setDesk(null);
  };

  return (
    <SectionCard title="Commune overrides" description="A commune fee wins over the wilaya rate for that village or city.">
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto_auto_auto]">
        <Field label={t("wilaya")} htmlFor="override-wilaya">
          <select
            id="override-wilaya"
            className="input"
            value={wilaya}
            onChange={(e) => {
              setWilaya(Number(e.target.value));
              setCommune("");
            }}
          >
            {WILAYAS.map((w) => (
              <option key={w.code} value={w.code}>
                {w.code} — {w.fr}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("chooseCommune")} htmlFor="override-commune">
          <select id="override-commune" className="input" value={commune} onChange={(e) => setCommune(e.target.value)}>
            <option value="">—</option>
            {communes.map((c) => (
              <option key={c.fr} value={c.fr}>
                {c.fr}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("homeFee")} className="w-32" htmlFor="override-home">
          <MoneyInput id="override-home" currency={config.delivery.currency} value={home} onChange={setHome} />
        </Field>
        <Field label={t("deskFee")} className="w-32" htmlFor="override-desk">
          <MoneyInput id="override-desk" currency={config.delivery.currency} value={desk} onChange={setDesk} />
        </Field>
        <button type="button" className="btn-secondary" onClick={add} disabled={!commune}>
          <Plus className="size-4" /> {t("add")}
        </button>
      </div>

      {entries.length ? (
        <ul className="mt-4 divide-y divide-border rounded-[9px] border border-border">
          {entries.map(([key, value]) => {
            const [code, name] = key.split("::");
            return (
              <li key={key} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="font-mono text-[11px] text-muted">{code}</span>
                <span className="font-medium">{name}</span>
                <span className="ms-auto text-xs text-muted tabular-nums">
                  {value.home != null ? `${t("homeFee")}: ${formatMoney(value.home, config.delivery.currency, lang)}` : ""}
                  {value.home != null && value.desk != null ? " · " : ""}
                  {value.desk != null ? `${t("deskFee")}: ${formatMoney(value.desk, config.delivery.currency, lang)}` : ""}
                </span>
                <button
                  type="button"
                  className="btn-ghost btn-sm text-danger"
                  aria-label={t("remove")}
                  onClick={() =>
                    update((d) => {
                      delete d.delivery.communeOverrides[key];
                    })
                  }
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-muted">{t("noOffers")}</p>
      )}
    </SectionCard>
  );
}

export function OffersPanel({ config, update }: PanelProps) {
  const { t } = useI18n();
  const currency = config.delivery.currency;

  return (
    <SectionCard
      title={t("offersTitle")}
      description={t("offersSub")}
      actions={
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() =>
            update((d) => {
              const offer = newOffer(d.offers.length);
              offer.active = true;
              offer.bundlePrice = 0;
              d.offers.push(offer);
            })
          }
        >
          <Plus className="size-4" /> {t("addOffer")}
        </button>
      }
    >
      {config.offers.length === 0 ? (
        <p className="rounded-[9px] border border-dashed border-border px-4 py-8 text-center text-sm text-muted">{t("noOffers")}</p>
      ) : (
        <div className="space-y-3">
          {config.offers.map((offer, index) => (
            <div key={offer.id} className="rounded-[10px] border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="input flex-1 sm:max-w-xs"
                  value={offer.name}
                  aria-label={t("offerName")}
                  onChange={(e) =>
                    update((d) => {
                      d.offers[index].name = e.target.value;
                    })
                  }
                />
                <span className="chip">{offer.active ? t("active") : t("off")}</span>
                <Toggle
                  checked={offer.active}
                  label={t("active")}
                  onChange={(next) =>
                    update((d) => {
                      d.offers[index].active = next;
                    })
                  }
                />
                <button
                  type="button"
                  className="btn-ghost btn-sm ms-auto text-danger"
                  aria-label={t("remove")}
                  onClick={() =>
                    update((d) => {
                      d.offers.splice(index, 1);
                    })
                  }
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Field label={t("offerType")} htmlFor={`type-${offer.id}`}>
                  <select
                    id={`type-${offer.id}`}
                    className="input"
                    value={offer.type}
                    onChange={(e) =>
                      update((d) => {
                        d.offers[index].type = e.target.value as Offer["type"];
                      })
                    }
                  >
                    <option value="bundle">{t("typeBundle")}</option>
                    <option value="quantity_tier">{t("typeTier")}</option>
                    <option value="fixed">{t("typeFixed")}</option>
                    <option value="percent">{t("typePercent")}</option>
                    <option value="bxgy">{t("typeBxgy")}</option>
                  </select>
                </Field>
                <Field label={t("minQty")} htmlFor={`minq-${offer.id}`}>
                  <input
                    id={`minq-${offer.id}`}
                    type="number"
                    min={1}
                    className="input tabular-nums"
                    value={offer.minQty}
                    onChange={(e) =>
                      update((d) => {
                        d.offers[index].minQty = Math.max(1, Number(e.target.value) || 1);
                      })
                    }
                  />
                </Field>
                <Field label={t("maxQty")} htmlFor={`maxq-${offer.id}`} hint={t("optional")}>
                  <input
                    id={`maxq-${offer.id}`}
                    type="number"
                    min={1}
                    className="input tabular-nums"
                    value={offer.maxQty ?? ""}
                    onChange={(e) =>
                      update((d) => {
                        d.offers[index].maxQty = e.target.value ? Math.max(1, Number(e.target.value)) : null;
                      })
                    }
                  />
                </Field>

                {offer.type === "bundle" ? (
                  <>
                    <Field label={t("bundleQty")} htmlFor={`bq-${offer.id}`}>
                      <input
                        id={`bq-${offer.id}`}
                        type="number"
                        min={2}
                        className="input tabular-nums"
                        value={offer.bundleQty ?? 2}
                        onChange={(e) =>
                          update((d) => {
                            d.offers[index].bundleQty = Math.max(2, Number(e.target.value) || 2);
                          })
                        }
                      />
                    </Field>
                    <Field label={t("bundlePrice")} htmlFor={`bp-${offer.id}`}>
                      <MoneyInput
                        id={`bp-${offer.id}`}
                        currency={currency}
                        value={offer.bundlePrice}
                        onChange={(cents) =>
                          update((d) => {
                            d.offers[index].bundlePrice = cents;
                          })
                        }
                      />
                    </Field>
                  </>
                ) : null}

                {offer.type === "fixed" ? (
                  <Field label={t("amount")} htmlFor={`val-${offer.id}`}>
                    <MoneyInput
                      id={`val-${offer.id}`}
                      currency={currency}
                      value={offer.value}
                      onChange={(cents) =>
                        update((d) => {
                          d.offers[index].value = cents ?? 0;
                        })
                      }
                    />
                  </Field>
                ) : null}

                {offer.type === "percent" ? (
                  <Field label={t("percent")} htmlFor={`pct-${offer.id}`}>
                    <input
                      id={`pct-${offer.id}`}
                      type="number"
                      min={0}
                      max={100}
                      className="input tabular-nums"
                      value={offer.value / 100}
                      onChange={(e) =>
                        update((d) => {
                          d.offers[index].value = Math.round(Math.min(100, Math.max(0, Number(e.target.value) || 0)) * 100);
                        })
                      }
                    />
                  </Field>
                ) : null}

                {offer.type === "bxgy" ? (
                  <>
                    <Field label={t("buyX")} htmlFor={`bx-${offer.id}`}>
                      <input
                        id={`bx-${offer.id}`}
                        type="number"
                        min={1}
                        className="input tabular-nums"
                        value={offer.buyX ?? 2}
                        onChange={(e) =>
                          update((d) => {
                            d.offers[index].buyX = Math.max(1, Number(e.target.value) || 1);
                          })
                        }
                      />
                    </Field>
                    <Field label={t("getY")} htmlFor={`gy-${offer.id}`}>
                      <input
                        id={`gy-${offer.id}`}
                        type="number"
                        min={1}
                        className="input tabular-nums"
                        value={offer.getY ?? 1}
                        onChange={(e) =>
                          update((d) => {
                            d.offers[index].getY = Math.max(1, Number(e.target.value) || 1);
                          })
                        }
                      />
                    </Field>
                  </>
                ) : null}

                {offer.type === "quantity_tier" ? (
                  <div className="sm:col-span-3">
                    <span className="label">{t("tiers")}</span>
                    <div className="space-y-2">
                      {offer.tiers.map((tier, tierIndex) => (
                        <div key={tierIndex} className="flex items-end gap-2">
                          <Field label={t("minQty")} className="w-24" htmlFor={`tq-${offer.id}-${tierIndex}`}>
                            <input
                              id={`tq-${offer.id}-${tierIndex}`}
                              type="number"
                              min={1}
                              className="input tabular-nums"
                              value={tier.minQty}
                              onChange={(e) =>
                                update((d) => {
                                  d.offers[index].tiers[tierIndex].minQty = Math.max(1, Number(e.target.value) || 1);
                                })
                              }
                            />
                          </Field>
                          <Field label={t("unitPrice")} className="w-40" htmlFor={`tp-${offer.id}-${tierIndex}`}>
                            <MoneyInput
                              id={`tp-${offer.id}-${tierIndex}`}
                              currency={currency}
                              value={tier.unitPrice}
                              onChange={(cents) =>
                                update((d) => {
                                  d.offers[index].tiers[tierIndex].unitPrice = cents ?? 0;
                                })
                              }
                            />
                          </Field>
                          <button
                            type="button"
                            className="btn-ghost btn-sm text-danger"
                            aria-label={t("remove")}
                            onClick={() =>
                              update((d) => {
                                d.offers[index].tiers.splice(tierIndex, 1);
                              })
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() =>
                          update((d) => {
                            d.offers[index].tiers.push({ minQty: (d.offers[index].tiers.at(-1)?.minQty ?? 1) + 1, unitPrice: 0 });
                          })
                        }
                      >
                        <Plus className="size-3.5" /> {t("add")}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-border pt-3 text-sm">
                <label className="flex items-center gap-2">
                  <span className="text-muted">{t("combineCoupon")}</span>
                  <Toggle
                    checked={offer.combineWithCoupon}
                    label={t("combineCoupon")}
                    onChange={(next) =>
                      update((d) => {
                        d.offers[index].combineWithCoupon = next;
                      })
                    }
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span className="text-muted">{t("startsAt")}</span>
                  <input
                    type="date"
                    className="input h-8 w-40 text-xs"
                    value={offer.startsAt?.slice(0, 10) ?? ""}
                    onChange={(e) =>
                      update((d) => {
                        d.offers[index].startsAt = e.target.value ? new Date(`${e.target.value}T00:00:00Z`).toISOString() : null;
                      })
                    }
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span className="text-muted">{t("endsAt")}</span>
                  <input
                    type="date"
                    className="input h-8 w-40 text-xs"
                    value={offer.endsAt?.slice(0, 10) ?? ""}
                    onChange={(e) =>
                      update((d) => {
                        d.offers[index].endsAt = e.target.value ? new Date(`${e.target.value}T23:59:59Z`).toISOString() : null;
                      })
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

export function DesignPanel({ config, update }: PanelProps) {
  const { t } = useI18n();
  return (
    <SectionCard title={t("designTitle")} description={t("designSub")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("accent")} htmlFor="accent">
          <div className="flex gap-2">
            <input
              id="accent"
              type="color"
              className="h-10 w-14 cursor-pointer rounded-[9px] border border-border bg-surface p-1"
              value={config.design.accent}
              onChange={(e) => update((d) => void (d.design.accent = e.target.value))}
            />
            <input
              className="input font-mono"
              value={config.design.accent}
              onChange={(e) => update((d) => void (d.design.accent = e.target.value))}
              aria-label={t("accent")}
            />
          </div>
        </Field>
        <Field label={`${t("radius")} · ${config.design.radius}px`} htmlFor="radius">
          <input
            id="radius"
            type="range"
            min={0}
            max={22}
            value={config.design.radius}
            className="w-full accent-[var(--color-accent)]"
            onChange={(e) => update((d) => void (d.design.radius = Number(e.target.value)))}
          />
        </Field>
        <Field label={t("font")} htmlFor="font">
          <select
            id="font"
            className="input"
            value={config.design.font}
            onChange={(e) => update((d) => void (d.design.font = e.target.value as typeof d.design.font))}
          >
            <option value="sans">{t("fontSans")}</option>
            <option value="serif">{t("fontSerif")}</option>
            <option value="mono">{t("fontMono")}</option>
          </select>
        </Field>
        <Field label={t("layout")} htmlFor="layout">
          <select
            id="layout"
            className="input"
            value={config.design.layout}
            onChange={(e) => update((d) => void (d.design.layout = e.target.value as typeof d.design.layout))}
          >
            <option value="card">{t("layoutCard")}</option>
            <option value="plain">{t("layoutPlain")}</option>
          </select>
        </Field>
        <div className="flex items-center justify-between gap-3 rounded-[9px] border border-border px-3 py-2 sm:col-span-2">
          <span className="text-sm font-medium">{t("showBadges")}</span>
          <Toggle
            checked={config.design.showBadges}
            label={t("showBadges")}
            onChange={(next) => update((d) => void (d.design.showBadges = next))}
          />
        </div>
      </div>

      <div className="mt-4 space-y-3 border-t border-border pt-4">
        <LocalizedEditor label={t("headerTitle")} value={config.design.headerTitle} onChange={(v) => update((d) => void (d.design.headerTitle = v))} />
        <LocalizedEditor label={t("subtitle")} value={config.design.subtitle} onChange={(v) => update((d) => void (d.design.subtitle = v))} />
        <LocalizedEditor label={t("submitLabel")} value={config.design.submitLabel} onChange={(v) => update((d) => void (d.design.submitLabel = v))} />
        <LocalizedEditor
          label={t("successTitle")}
          value={config.design.successTitle}
          onChange={(v) => update((d) => void (d.design.successTitle = v))}
        />
        <LocalizedEditor
          label={t("successMessage")}
          value={config.design.successMessage}
          onChange={(v) => update((d) => void (d.design.successMessage = v))}
          textarea
        />
      </div>
    </SectionCard>
  );
}
