import type { QuantileRange } from "@/types/api";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const integerFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/**
 * Formats integer INR amounts using Indian numbering grouping (e.g. ₹10,00,000).
 * Expects integer INR per shared backend conventions; rejects non-finite or non-integer inputs.
 */
export function formatInr(amount: number): string {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    return "—";
  }
  return inrFormatter.format(amount);
}

/**
 * Formats normalized rates in [0, 1] as percentages (e.g. 0.125 -> 12.5%).
 */
export function formatRate(rate: number, decimals = 1): string {
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    return "—";
  }
  const pct = (rate * 100).toFixed(decimals);
  return `${pct}%`;
}

/**
 * Formats ISO-8601 date/timestamp strings deterministically in UTC.
 */
export function formatIsoDate(isoString: string, locale = "en-IN"): string {
  if (!isoString || isoString.trim().length === 0) {
    return "—";
  }
  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) {
    return "—";
  }
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  }).format(new Date(timestamp));
}

/**
 * Formats a `low` / `p50` / `high` quantile interval verbatim without assuming `p50`
 * equals the arithmetic mean of `low` and `high`.
 */
export function formatQuantileRange(
  range: QuantileRange,
  valueFormatter: (value: number) => string = (value) =>
    Number.isFinite(value) ? integerFormatter.format(value) : "—",
): string {
  const { low, p50, high } = range;
  if (!Number.isFinite(low) || !Number.isFinite(p50) || !Number.isFinite(high)) {
    return "—";
  }
  return `p50 ${valueFormatter(p50)} (${valueFormatter(low)} – ${valueFormatter(high)})`;
}
