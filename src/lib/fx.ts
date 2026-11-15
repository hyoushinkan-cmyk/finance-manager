import type { Currency } from "@/lib/mock-data";

const STORAGE_KEY_JPY_PER_CNY = "finance_app_jpy_per_cny";
const STORAGE_KEY_FX_DATE = "finance_app_fx_rate_date";

/** Default when no custom rate (SSR or missing localStorage) */
export const DEFAULT_JPY_PER_CNY = 21;

/** @deprecated Use getJpyPerCny() in client components for the effective rate */
export const JPY_PER_CNY = DEFAULT_JPY_PER_CNY;

export function getJpyPerCny(): number {
  if (typeof window === "undefined") return DEFAULT_JPY_PER_CNY;
  const raw = window.localStorage.getItem(STORAGE_KEY_JPY_PER_CNY);
  const n = raw != null ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_JPY_PER_CNY;
  return n;
}

export function setJpyPerCnyClient(rate: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY_JPY_PER_CNY, String(rate));
  window.dispatchEvent(new Event("finance-fx-changed"));
}

export function getJpyPerCnyRateDate(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_KEY_FX_DATE);
}

/** Fetch the latest daily market mid rate and cache it on this device. */
export async function refreshJpyPerCnyFromMarket(): Promise<{
  rate: number;
  date: string;
}> {
  const response = await fetch(
    "https://api.frankfurter.dev/v2/rate/JPY/CNY",
    { cache: "no-store" },
  );
  if (!response.ok) throw new Error(`FX request failed (${response.status})`);

  const row = (await response.json()) as {
    date?: string;
    base?: string;
    quote?: string;
    rate?: number;
  };
  const cnyPerJpy = Number(row.rate);
  if (!row?.date || !Number.isFinite(cnyPerJpy) || cnyPerJpy <= 0) {
    throw new Error("FX response did not contain a valid JPY/CNY rate");
  }

  const jpyPerCny = 1 / cnyPerJpy;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY_JPY_PER_CNY, String(jpyPerCny));
    window.localStorage.setItem(STORAGE_KEY_FX_DATE, row.date);
    window.dispatchEvent(new Event("finance-fx-changed"));
  }
  return { rate: jpyPerCny, date: row.date };
}

export function amountInJpy(amount: number, currency: Currency): number {
  if (currency === "JPY") return amount;
  const rate =
    typeof window !== "undefined" ? getJpyPerCny() : DEFAULT_JPY_PER_CNY;
  return amount * rate;
}
