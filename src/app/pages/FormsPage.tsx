import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { apiDelete, apiGet, apiPost, apiPut, ApiError } from "../lib/api";
import { useSession } from "../lib/session";
import { useI18n } from "../App";
import { Dialog, Field, Spinner, Toast } from "../components/ui";
import { TEMPLATES } from "../../shared/defaults";
import type { FormRecord, Lang } from "../../shared/types";
import { formatDate } from "../lib/format";

type FormSummary = {
  id: string;
  publicId: string;
  name: string;
  status: "active" | "inactive";
  templateId: string;
  language: Lang;
  displayMode: string;
  updatedAt: string;
};

export default function FormsPage() {
  const { t, lang } = useI18n();
  const { shop } = useSession();
  const navigate = useNavigate();
  const [forms, setForms] = useState<FormSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<FormSummary | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState("minimal");
  const [language, setLanguage] = useState<Lang>("ar");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const data = await apiGet<{ forms: FormSummary[] }>("/api/forms");
      setForms(data.forms);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
      setForms([]);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiPost<{ form: FormRecord }>("/api/forms", {
        name: name.trim() || `${templateId} form`,
        templateId,
        language,
      });
      navigate(`/forms/${data.form.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async (form: FormSummary) => {
    try {
      await apiPut(`/api/forms/${form.id}`, { status: form.status === "active" ? "inactive" : "active" });
      setToast(form.status === "active" ? t("draftNow") : t("liveNow"));
      await load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await apiDelete(`/api/forms/${deleting.id}`);
      setDeleting(null);
      await load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const duplicate = async (form: FormSummary) => {
    try {
      await apiPost(`/api/forms/${form.id}/duplicate`);
      await load();
      setToast(t("copied"));
    } catch (err) {
      setToast(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em]">{t("formsTitle")}</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">{t("formsSub")}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
          <Plus className="size-4" /> {t("newForm")}
        </button>
      </header>

      {!shop ? (
        <section className="card overflow-hidden">
          <div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <h2 className="section-title">{t("setupTitle")}</h2>
              <p className="mt-0.5 text-sm text-muted">{t("setupSub")}</p>
            </div>
            <Link to="/connect" className="btn-secondary">
              {t("goConnect")}
            </Link>
          </div>
          <ol className="grid gap-px bg-border sm:grid-cols-3">
            {[t("step1"), t("step2"), t("step3")].map((step, index) => (
              <li key={step} className="flex items-start gap-3 bg-surface px-5 py-4">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] font-bold text-accent">
                  {index + 1}
                </span>
                <span className="text-sm text-ink">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {error ? (
        <p className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {forms === null ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-44 animate-pulse bg-surface-2/60" />
          ))}
        </div>
      ) : forms.length === 0 ? (
        <section className="card px-6 py-14 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-accent-soft text-accent">
            <Plus className="size-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold">{t("emptyForms")}</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{t("emptyFormsSub")}</p>
          <button type="button" className="btn-primary mt-5" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> {t("newForm")}
          </button>
        </section>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {forms.map((form) => (
            <li key={form.id} className="card flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/forms/${form.id}`} className="min-w-0">
                  <h2 className="truncate text-[15px] font-bold hover:text-accent">{form.name}</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    {TEMPLATES.find((x) => x.id === form.templateId)?.name ?? form.templateId} · {form.language.toUpperCase()}
                  </p>
                </Link>
                <span className={`chip shrink-0 ${form.status === "active" ? "chip-ok" : ""}`}>
                  <span className={`size-1.5 rounded-full ${form.status === "active" ? "bg-ok" : "bg-border-strong"}`} />
                  {form.status === "active" ? t("statusActive") : t("statusInactive")}
                </span>
              </div>

              <div className="mt-3 rounded-[8px] bg-bg px-2.5 py-1.5 font-mono text-[11px] text-muted" dir="ltr">
                {form.publicId}
              </div>
              <p className="mt-2 text-[11px] text-muted">
                {t("updated")} {formatDate(form.updatedAt, lang)}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                <Link to={`/forms/${form.id}`} className="btn-secondary btn-sm">
                  {t("open")}
                </Link>
                <button type="button" className="btn-ghost btn-sm" onClick={() => void toggleStatus(form)}>
                  {form.status === "active" ? t("deactivate") : t("activate")}
                </button>
                <div className="ms-auto flex items-center gap-0.5">
                  <Link to={`/forms/${form.id}/preview`} className="btn-ghost btn-sm" aria-label={t("preview")} title={t("preview")}>
                    <ExternalLink className="size-3.5" />
                  </Link>
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => void duplicate(form)}
                    aria-label={t("duplicate")}
                    title={t("duplicate")}
                  >
                    <Copy className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm text-danger"
                    onClick={() => setDeleting(form)}
                    aria-label={t("delete")}
                    title={t("delete")}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title={t("newForm")}
        closeLabel={t("close")}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setCreating(false)}>
              {t("cancel")}
            </button>
            <button type="button" className="btn-primary" onClick={() => void create()} disabled={busy}>
              {busy ? <Spinner /> : <Plus className="size-4" />}
              {t("create")}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label={t("formName")} htmlFor="form-name">
            <input
              id="form-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("formNamePlaceholder")}
            />
          </Field>
          <div>
            <span className="label">{t("template")}</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => setTemplateId(template.id)}
                  className={`rounded-[10px] border p-3 text-start transition-colors ${
                    templateId === template.id
                      ? "border-accent bg-accent-soft"
                      : "border-border bg-surface hover:border-border-strong"
                  }`}
                >
                  <span className="block text-sm font-semibold">{template.name}</span>
                  <span className="mt-0.5 block text-xs text-muted">{template.tagline}</span>
                </button>
              ))}
            </div>
          </div>
          <Field label={t("language")} htmlFor="form-lang">
            <select id="form-lang" className="input" value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
              <option value="ar">العربية</option>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </Field>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t("deleteForm")}
        closeLabel={t("close")}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleting(null)}>
              {t("cancel")}
            </button>
            <button type="button" className="btn-danger" onClick={() => void remove()}>
              <Trash2 className="size-4" /> {t("delete")}
            </button>
          </>
        }
      >
        <p className="text-sm text-ink">{t("confirmDelete")}</p>
        <p className="mt-2 font-semibold">{deleting?.name}</p>
      </Dialog>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
