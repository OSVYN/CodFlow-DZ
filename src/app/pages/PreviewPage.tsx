import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, Monitor, Smartphone } from "lucide-react";
import { apiGet, ApiError } from "../lib/api";
import { useI18n } from "../App";
import { Spinner } from "../components/ui";
import { buildPreviewDoc } from "../lib/preview";
import type { FormRecord } from "../../shared/types";

export default function PreviewPage() {
  const { id } = useParams();
  const { t } = useI18n();
  const [form, setForm] = useState<FormRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<"desktop" | "phone">("phone");
  const [height, setHeight] = useState(620);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    document.title = "CodFlow DZ preview";
  }, []);

  useEffect(() => {
    if (!id) return;
    apiGet<{ form: FormRecord }>(`/api/forms/${id}`)
      .then((res) => setForm(res.form))
      .catch((err) => setError(err instanceof ApiError && err.status === 401 ? "Sign in to preview this form." : t("errorGeneric")));
  }, [id, t]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; height?: number };
      if (data?.type === "codflow:height" && typeof data.height === "number") {
        setHeight(Math.max(420, Math.min(1000, data.height + 32)));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Link to={id ? `/forms/${id}` : "/forms"} className="btn-ghost btn-sm">
            <ArrowLeft className="size-4" /> {t("backToForms")}
          </Link>
          <span className="text-sm font-semibold">{form?.name ?? t("previewTitle")}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-border bg-surface p-0.5">
            <button
              type="button"
              className={`btn-sm rounded-full px-2.5 ${device === "phone" ? "bg-heading text-white" : "text-muted"}`}
              onClick={() => setDevice("phone")}
              aria-label={t("previewMobile")}
            >
              <Smartphone className="size-4" />
            </button>
            <button
              type="button"
              className={`btn-sm rounded-full px-2.5 ${device === "desktop" ? "bg-heading text-white" : "text-muted"}`}
              onClick={() => setDevice("desktop")}
              aria-label={t("previewDesktop")}
            >
              <Monitor className="size-4" />
            </button>
          </div>
          <Link to={id ? `/forms/${id}/export` : "/forms"} className="btn-secondary btn-sm">
            <ExternalLink className="size-3.5" /> {t("export")}
          </Link>
        </div>
      </header>

      <div className="mx-auto w-full px-4 py-8">
        {error ? <p className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p> : null}
        {!form && !error ? (
          <div className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> {t("loading")}
          </div>
        ) : null}
        {form ? (
          <div className={`mx-auto ${device === "phone" ? "w-full max-w-[390px]" : "w-full max-w-3xl"}`}>
            <div className="overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--shadow-card)]">
              <iframe
                ref={frame}
                title="CodFlow form preview"
                srcDoc={buildPreviewDoc(form.publicId, form.displayMode)}
                className="block w-full border-0 bg-[#F4F5F1]"
                style={{ height }}
              />
            </div>
            <p className="mt-3 text-center text-xs text-muted">{t("previewHint")}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
