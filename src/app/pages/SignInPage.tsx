import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, BadgeCheck, CreditCard, Truck } from "lucide-react";
import { useSession } from "../lib/session";
import { useI18n } from "../App";
import type { MessageKey } from "../lib/i18n";
import { Spinner } from "../components/ui";

export default function SignInPage() {
  const { user, loading, signIn, signUp } = useSession();
  const { t, rtl } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/forms";
  const [mode, setMode] = useState<"signin" | "signup">(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={next} replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "signin") await signIn(email, password);
      else await signUp(email, password);
      navigate(next, { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : t("errorGeneric");
      setError(mode === "signin" ? `${t("signInError")} ${message}` : message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[1.05fr_1fr]">
      <section
        aria-label={t("heroEyebrow")}
        className="relative overflow-hidden bg-heading px-6 py-10 text-white sm:px-10 lg:flex lg:flex-col lg:justify-between lg:py-14"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 0%, rgba(194,65,12,.9), transparent 45%), radial-gradient(circle at 90% 80%, rgba(194,65,12,.5), transparent 40%)",
          }}
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-[10px] bg-accent">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z" strokeLinejoin="round" />
                <path d="M12 12v8" />
                <path d="m8 10.2 8 4.5" />
              </svg>
            </span>
            <div>
              <p className="text-sm font-bold tracking-tight">{t("appName")}</p>
              <p className="text-xs text-on-dark-dim">{t("tagline")}</p>
            </div>
          </div>

          <p className="mt-12 text-xs font-bold uppercase tracking-[0.18em] text-[#F3A57C]">{t("heroEyebrow")}</p>
          <h1 className="mt-3 max-w-md text-[clamp(1.9rem,4vw,2.7rem)] font-bold leading-[1.08] tracking-[-0.03em] text-white">
            {t("heroHeadline")}
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-on-dark-dim">{t("heroBody")}</p>

          <ul className="mt-8 space-y-3 text-sm text-on-dark">
            {[
              ["heroPoint1", BadgeCheck],
              ["heroPoint2", Truck],
              ["heroPoint3", CreditCard],
            ].map(([label, Icon]) => {
              const IconCmp = Icon as typeof BadgeCheck;
              return (
                <li key={label as string} className="flex items-center gap-3">
                  <span className="grid size-8 place-items-center rounded-lg border border-white/15 bg-white/5">
                    <IconCmp className="size-4 text-[#F3A57C]" />
                  </span>
                  {t(label as MessageKey)}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative mt-10 grid max-w-md grid-cols-3 gap-3 border-t border-white/10 pt-6 text-center lg:mt-0">
          {[
            ["69", t("statWilayas")],
            ["1,541", t("statCommunes")],
            [t("statCodValue"), t("statCodLabel")],
          ].map(([value, label]) => (
            <div key={label} dir="ltr">
              <p className="text-2xl font-bold tabular-nums text-white">{value}</p>
              <p className="text-xs uppercase tracking-wide text-on-dark-dim">{label}</p>
            </div>
          ))}
        </div>
      </section>

      <section role="main" className="flex items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm rise">
          <h2 className="text-[22px] font-bold">{mode === "signin" ? t("signInTitle") : t("signUpTitle")}</h2>
          <p className="mt-1 text-sm text-muted">{mode === "signin" ? t("signInSub") : t("signUpSub")}</p>

          <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
            <div>
              <label className="label" htmlFor="email">
                {t("email")}
              </label>
              <input
                id="email"
                className="input"
                type="email"
                autoComplete="email"
                dir="ltr"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@store.dz"
              />
            </div>
            <div>
              <label className="label" htmlFor="password">
                {t("password")}
              </label>
              <input
                id="password"
                className="input"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                dir="ltr"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {mode === "signup" ? <p className="hint">{t("passwordHint")}</p> : null}
            </div>

            {error ? (
              <p className="rounded-[9px] bg-danger-soft px-3 py-2 text-sm font-medium text-danger" role="alert">
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn-primary w-full" disabled={busy || !email || password.length < 8}>
              {busy ? <Spinner /> : null}
              {mode === "signin" ? t("signIn") : t("signUp")}
              {!busy ? <ArrowRight className={`size-4 ${rtl ? "rotate-180" : ""}`} /> : null}
            </button>
          </form>

          <div className="mt-5 border-t border-border pt-4 text-sm text-muted">
            {mode === "signin" ? t("needAccount") : t("haveAccount")}{" "}
            <button
              type="button"
              className="font-semibold text-accent underline-offset-2 hover:underline"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError(null);
              }}
            >
              {mode === "signin" ? t("authSwitchSignUp") : t("authSwitchSignIn")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
