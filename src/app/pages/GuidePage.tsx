import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Wrench } from "lucide-react";
import { useI18n } from "../App";
import type { MessageKey } from "../lib/i18n";
import { CopyButton, SectionCard } from "../components/ui";

const SNIPPET = `{%- comment -%} CodFlow DZ form {%- endcomment -%}
{{ 'codflow-form.css' | asset_url | stylesheet_tag }}
{% render 'codflow-form' %}
{{ 'codflow-form.js' | asset_url | script_tag }}`;

export default function GuidePage() {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>("missing");

  const tests: Array<[MessageKey, string, MessageKey]> = [
    ["guideTrouble1Title", "missing", "guideTrouble1Body"],
    ["guideTrouble2Title", "order", "guideTrouble2Body"],
    ["guideTrouble3Title", "price", "guideTrouble3Body"],
    ["guideTrouble4Title", "coupon", "guideTrouble4Body"],
    ["guideTrouble5Title", "session", "guideTrouble5Body"],
  ];

  const steps: MessageKey[] = [
    "guideStep1",
    "guideStep2",
    "guideStep3",
    "guideStep4",
    "guideStep5",
    "guideStep6",
  ];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em]">{t("guideTitle")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">{t("guideSub")}</p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <SectionCard title={t("installSteps")}>
          <ol className="space-y-3 text-sm">
            {steps.map((stepKey, index) => (
              <li key={stepKey} className="flex gap-3">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-bold text-accent">
                  {index + 1}
                </span>
                <span>{t(stepKey)}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
            <Link to="/forms" className="btn-primary">
              {t("navForms")}
            </Link>
            <Link to="/connect" className="btn-secondary">
              {t("goConnect")}
            </Link>
          </div>
        </SectionCard>

        <SectionCard title={t("guideSnippetTitle")} description={t("guideSnippetDesc")}>
          <pre className="overflow-auto rounded-[9px] bg-heading p-3 font-mono text-[11.5px] leading-relaxed text-[#e6ebe6]" dir="ltr">
            {SNIPPET}
          </pre>
          <div className="mt-3">
            <CopyButton value={SNIPPET} label={t("copySnippet")} copiedLabel={t("copied")} />
          </div>
        </SectionCard>
      </div>

      <SectionCard title={t("guideChecklistTitle")}>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {(["guideCheck1", "guideCheck2", "guideCheck3", "guideCheck4", "guideCheck5"] as MessageKey[]).map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" />
              {t(item)}
            </li>
          ))}
        </ul>
      </SectionCard>

      <SectionCard title={t("guideTroubleTitle")} description={t("guideTroubleDesc")}>
        <div className="divide-y divide-border">
          {tests.map(([title, key, body]) => (
            <div key={key} className="py-3 first:pt-0 last:pb-0">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 text-start text-sm font-semibold"
                onClick={() => setOpen(open === key ? null : key)}
                aria-expanded={open === key}
              >
                <span className="flex items-center gap-2">
                  {key === "missing" ? <AlertTriangle className="size-4 text-warn" /> : <Wrench className="size-4 text-muted" />}
                  {t(title)}
                </span>
                <span className="text-muted">{open === key ? "−" : "+"}</span>
              </button>
              {open === key ? <p className="mt-2 text-sm text-muted">{t(body)}</p> : null}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
