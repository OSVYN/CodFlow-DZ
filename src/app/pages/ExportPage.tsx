import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, Download, FileCode2 } from "lucide-react";
import { apiGet, ApiError } from "../lib/api";
import { useI18n } from "../App";
import type { MessageKey } from "../lib/i18n";
import { CopyButton, SectionCard, Spinner } from "../components/ui";
import type { FormRecord } from "../../shared/types";

type ExportData = {
  publicId: string;
  origin: string;
  liquid: string;
  snippet: string;
  guide: string;
  exportVersion: number;
};

export default function ExportPage() {
  const { id } = useParams();
  const { t } = useI18n();
  const [form, setForm] = useState<FormRecord | null>(null);
  const [data, setData] = useState<ExportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    Promise.all([apiGet<{ form: FormRecord }>(`/api/forms/${id}`), apiGet<ExportData>(`/api/forms/${id}/export`)])
      .then(([formRes, exportRes]) => {
        setForm(formRes.form);
        setData(exportRes);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : t("errorGeneric")));
  }, [id, t]);

  if (error) {
    return <p className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>;
  }
  if (!form || !data) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted">
        <Spinner /> {t("loading")}
      </div>
    );
  }

  const steps: MessageKey[] = [
    "exportStep1",
    "exportStep2",
    "exportStep3",
    "exportStep4",
    "exportStep5",
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm">
        <Link to={`/forms/${form.id}`} className="btn-ghost btn-sm">
          <ArrowLeft className="size-4" /> {t("backToForms")}
        </Link>
      </div>

      <header>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em]">{t("exportTitle")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">{t("exportSub")}</p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <SectionCard
          title={form.name}
          description={`${t("formKey")} · ${data.publicId}`}
          actions={
            <a className="btn-primary" href={`/api/forms/${form.id}/export/zip/file`} download>
              <Download className="size-4" /> {t("downloadZip")}
            </a>
          }
        >
          <ol className="space-y-2.5">
            {steps.map((step, index) => (
              <li key={step} className="flex gap-3 text-sm">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-bold text-accent">
                  {index + 1}
                </span>
                <span>{t(step)}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
            <CopyButton value={data.liquid} label={t("copyLiquid")} copiedLabel={t("copiedLiquid")} />
            <CopyButton value={data.snippet} label={t("copySnippet")} copiedLabel={t("copied")} />
            <CopyButton value={data.publicId} label={t("copy")} copiedLabel={t("copied")} />
          </div>
          <p className="mt-3 text-xs text-muted">
            {t("appOrigin")}: <span className="font-mono">{data.origin}</span>
          </p>
        </SectionCard>

        <SectionCard
          title={`sections/codflow-form.liquid`}
          description={t("liquidExportVersion", { version: data.exportVersion })}
        >
          <pre
            tabIndex={0}
            role="region"
            aria-label="sections/codflow-form.liquid"
            className="max-h-[420px] overflow-auto rounded-[9px] bg-heading p-3 font-mono text-[11.5px] leading-relaxed text-[#e6ebe6]"
            dir="ltr"
          >
            {data.liquid}
          </pre>
        </SectionCard>
      </div>

      <details
        className="card p-4 sm:p-5"
        onToggle={(event) => setGuideOpen(event.currentTarget.open)}
      >
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <FileCode2 className="size-4 text-muted" /> INSTALLATION.md
        </summary>
        {guideOpen ? (
          <pre className="mt-3 max-h-[360px] overflow-auto whitespace-pre-wrap rounded-[9px] bg-bg p-3 font-mono text-[11.5px] leading-relaxed text-ink" dir="ltr">
            {data.guide}
          </pre>
        ) : null}
      </details>

      <p className="flex items-start gap-2 text-sm text-muted">
        <Check className="mt-0.5 size-4 shrink-0 text-ok" />
        {form.status === "active" ? t("liveNow") : t("activateHint")}
      </p>
    </div>
  );
}
