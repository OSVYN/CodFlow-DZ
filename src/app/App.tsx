import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { BookOpen, LayoutGrid, LogOut, Menu, Store, X } from "lucide-react";
import { SessionProvider, useSession } from "./lib/session";
import { isRtl, MESSAGES, readUiLang, writeUiLang, type Lang, type MessageKey } from "./lib/i18n";
import { Spinner } from "./components/ui";
import SignInPage from "./pages/SignInPage";
import FormsPage from "./pages/FormsPage";
import BuilderPage from "./pages/BuilderPage";
import ExportPage from "./pages/ExportPage";
import PreviewPage from "./pages/PreviewPage";
import ConnectPage from "./pages/ConnectPage";
import GuidePage from "./pages/GuidePage";

type I18n = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  rtl: boolean;
};
const I18nContext = createContext<I18n | null>(null);

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n outside provider");
  return ctx;
}

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="grid size-8 place-items-center rounded-[9px] bg-accent text-white">
        <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z" strokeLinejoin="round" />
          <path d="M12 12v8" />
          <path d="m8 10.2 8 4.5" />
        </svg>
      </span>
      {compact ? null : (
        <span className="leading-tight">
          <span className="block text-[15px] font-bold tracking-tight text-heading">CodFlow DZ</span>
          <span className="block text-[11px] font-medium text-muted">COD form generator</span>
        </span>
      )}
    </span>
  );
}

function LangSwitch({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return (
    <div className="inline-flex rounded-full border border-border bg-surface p-0.5" role="group" aria-label={MESSAGES[lang].ariaLanguage}>
      {(["ar", "fr", "en"] as Lang[]).map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={`min-w-9 rounded-full px-2 py-1 text-[11px] font-bold uppercase transition-colors ${
            lang === code ? "bg-heading text-white" : "text-muted hover:text-ink"
          }`}
        >
          {code}
        </button>
      ))}
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const { user, shop, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const nav = [
    { to: "/forms", label: t("navForms"), icon: LayoutGrid },
    { to: "/connect", label: t("navConnect"), icon: Store },
    { to: "/guide", label: t("navGuide"), icon: BookOpen },
  ];

  return (
    <div className="min-h-dvh bg-bg">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-60 flex-col border-e border-border bg-surface px-4 py-5 lg:flex">
        <NavLink to="/forms" className="mb-7 block">
          <Logo />
        </NavLink>
        <nav aria-label={t("ariaPrimaryNav")} className="flex flex-col gap-1">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-ink"
                }`
              }
            >
              <item.icon className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="rounded-[9px] border border-border bg-bg px-3 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t("connectedShop")}</p>
            <p className="truncate text-[13px] font-medium">{shop ? shop.shopDomain : t("notConnected")}</p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <LangSwitch lang={lang} setLang={setLang} />
            <button type="button" className="btn-ghost btn-sm" onClick={() => void signOut()} aria-label={t("signOut")}>
              <LogOut className="size-4" />
            </button>
          </div>
          <p className="truncate text-[11px] text-muted">{user?.email}</p>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-bg/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <NavLink to="/forms">
          <Logo />
        </NavLink>
        <div className="flex items-center gap-2">
          <LangSwitch lang={lang} setLang={setLang} />
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={t("ariaMenu")}
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </header>
      {open ? (
        <div className="border-b border-border bg-surface px-4 py-3 lg:hidden">
          <nav aria-label={t("ariaMobileNav")} className="flex flex-col gap-1">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-[9px] px-3 py-2.5 text-sm font-medium ${
                    isActive ? "bg-accent-soft text-accent" : "text-ink"
                  }`
                }
              >
                <item.icon className="size-4" />
                {item.label}
              </NavLink>
            ))}
            <button type="button" className="btn-ghost mt-1 justify-start" onClick={() => void signOut()}>
              <LogOut className="size-4" /> {t("signOut")}
            </button>
            <p className="px-3 pt-1 text-[11px] text-muted">{user?.email}</p>
          </nav>
        </div>
      ) : null}

      <main className="lg:ps-60">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:py-8">{children}</div>
      </main>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, user } = useSession();
  const location = useLocation();
  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner className="size-6 text-accent" />
      </div>
    );
  }
  if (!user) return <Navigate to={`/signin?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <Shell>{children}</Shell>;
}

export default function App() {
  const [lang, setLangState] = useState<Lang>(readUiLang);
  const setLang = (next: Lang) => {
    setLangState(next);
    writeUiLang(next);
  };
  const t = (key: MessageKey, vars?: Record<string, string | number>) => {
    const message = MESSAGES[lang][key];
    if (!vars) return message;
    return message.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
  };
  const rtl = isRtl(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? "rtl" : "ltr";
  }, [lang, rtl]);

  const value = useMemo(() => ({ lang, setLang, t, rtl }), [lang, rtl]);

  return (
    <I18nContext.Provider value={value}>
      <SessionProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/signin" element={<SignInPage />} />
            <Route path="/forms" element={<RequireAuth><FormsPage /></RequireAuth>} />
            <Route path="/forms/:id" element={<RequireAuth><BuilderPage /></RequireAuth>} />
            <Route path="/forms/:id/export" element={<RequireAuth><ExportPage /></RequireAuth>} />
            <Route path="/forms/:id/preview" element={<PreviewPage />} />
            <Route path="/connect" element={<RequireAuth><ConnectPage /></RequireAuth>} />
            <Route path="/guide" element={<RequireAuth><GuidePage /></RequireAuth>} />
            <Route path="/" element={<Navigate to="/forms" replace />} />
            <Route path="*" element={<Navigate to="/forms" replace />} />
          </Routes>
        </BrowserRouter>
      </SessionProvider>
    </I18nContext.Provider>
  );
}
