const LOCALES: Record<string, string> = { ar: "ar-DZ", fr: "fr-DZ", en: "en-DZ" };

export function formatMoney(cents: number, currency = "DZD", lang = "en"): string {
  const zeroDecimal = currency === "DZD" || currency === "JPY" || currency === "KRW" || currency === "CLP";
  const value = zeroDecimal ? Math.round(cents / 100) : cents / 100;
  try {
    return new Intl.NumberFormat(LOCALES[lang] ?? "en-DZ", {
      style: "currency",
      currency,
      maximumFractionDigits: zeroDecimal ? 0 : 2,
      minimumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

export function formatNumber(cents: number, lang = "en"): string {
  const value = cents / 100;
  return new Intl.NumberFormat(LOCALES[lang] ?? "en", {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

/** Parses a merchant-entered amount ("600", "600.50", "1 200,00") into cents. */
export function parseAmount(input: string): number | null {
  const cleaned = input
    .replace(/[\s\u00a0\u202f]/g, "")
    .replace(",", ".")
    .replace(/[^0-9.]/g, "");
  if (cleaned === "" || cleaned === ".") return null;
  const parts = cleaned.split(".");
  if (parts.length > 2) return null;
  const whole = Number(parts[0] || "0");
  const frac = Number((parts[1] ?? "").padEnd(2, "0").slice(0, 2) || "0");
  if (!Number.isFinite(whole) || !Number.isFinite(frac)) return null;
  return Math.round(whole * 100 + frac);
}
