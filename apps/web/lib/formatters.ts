import type { ConfidenceLevel, ViewsRange } from "@/types/contracts";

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
 * Null-safe rate formatter for optional/nullable [0, 1] probability, coverage, or engagement metrics.
 * Never coerces null or undefined to 0%.
 */
export function formatNullableRate(
  rate: number | null | undefined,
  decimals = 1,
  fallback = "Unavailable",
): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate) || rate < 0 || rate > 1) {
    return fallback;
  }
  return formatRate(rate, decimals);
}

/**
 * Formats decimal WAPE ratios (including values > 1.0, i.e., > 100%) without capping at 100%.
 * Never coerces null or negative values to 0%.
 */
export function formatWapeRate(
  wape: number | null | undefined,
  decimals = 2,
  fallback = "Unavailable",
): string {
  if (wape === null || wape === undefined || !Number.isFinite(wape) || wape < 0) {
    return fallback;
  }
  return `${(wape * 100).toFixed(decimals)}%`;
}

/**
 * Formats nullable cost-per-view in INR without coercing null to ₹0.
 */
export function formatNullableCpvInr(
  cpvInr: number | null | undefined,
  decimals = 2,
  fallback = "Unavailable",
): string {
  if (cpvInr === null || cpvInr === undefined || !Number.isFinite(cpvInr) || cpvInr < 0) {
    return fallback;
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(cpvInr);
}

/**
 * Formats percentage-point fields already scaled in [0, 100] (e.g. share_of_budget_pct).
 * Does NOT multiply by 100.
 */
export function formatPercent(
  pct: number | null | undefined,
  decimals = 1,
  fallback = "Unavailable",
): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct) || pct < 0 || pct > 100) {
    return fallback;
  }
  return `${pct.toFixed(decimals)}%`;
}

/**
 * Formats nullable baseline lift percentage points (e.g. +5.2%, -4.0%).
 * Preserves null when baseline_recent_avg_views == 0.
 */
export function formatLiftPct(
  liftPct: number | null | undefined,
  decimals = 1,
  fallback = "Unavailable",
): string {
  if (liftPct === null || liftPct === undefined || !Number.isFinite(liftPct)) {
    return fallback;
  }
  const sign = liftPct > 0 ? "+" : "";
  return `${sign}${liftPct.toFixed(decimals)}%`;
}

/**
 * Formats nullable integer counts (e.g. post-hoc follower_count). Never coerces null to 0.
 */
export function formatNullableCount(
  count: number | null | undefined,
  fallback = "Unavailable",
): string {
  if (
    count === null ||
    count === undefined ||
    !Number.isFinite(count) ||
    !Number.isInteger(count) ||
    count < 0
  ) {
    return fallback;
  }
  return integerFormatter.format(count);
}

/**
 * Formats categorical confidence_level verbatim. Never presents it as a probability percentage.
 */
export function formatConfidenceLevel(
  level: ConfidenceLevel | null | undefined,
  fallback = "Unavailable",
): string {
  if (level === "low") return "Low";
  if (level === "medium") return "Medium";
  if (level === "high") return "High";
  return fallback;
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
  range: ViewsRange,
  valueFormatter: (value: number) => string = (value) =>
    Number.isFinite(value) ? integerFormatter.format(value) : "—",
): string {
  const { low, p50, high } = range;
  if (!Number.isFinite(low) || !Number.isFinite(p50) || !Number.isFinite(high)) {
    return "—";
  }
  return `p50 ${valueFormatter(p50)} (${valueFormatter(low)} – ${valueFormatter(high)})`;
}

/**
 * Null-safe wrapper for `ViewsRange` aligned with contract schemas.
 */
export function formatViewsRange(
  range: ViewsRange | null | undefined,
  fallback = "Unavailable",
): string {
  if (!range) {
    return fallback;
  }
  const { low, p50, high } = range;
  if (!Number.isFinite(low) || !Number.isFinite(p50) || !Number.isFinite(high)) {
    return fallback;
  }
  return formatQuantileRange(range);
}

/**
 * Formats integer view counts without coercing null/undefined/NaN/negative values to 0.
 */
export function formatViewsCount(
  count: number | null | undefined,
  fallback = "Unavailable",
): string {
  if (count === null || count === undefined || !Number.isFinite(count) || count < 0) {
    return fallback;
  }
  return integerFormatter.format(Math.round(count));
}

/**
 * Compact axis tick formatter using Indian grouping (e.g. 50K, 1L) without rounding away 0.
 */
export function formatCompactViews(count: number | null | undefined, fallback = "—"): string {
  if (count === null || count === undefined || !Number.isFinite(count) || count < 0) {
    return fallback;
  }
  if (count === 0) {
    return "0";
  }
  if (count >= 100_000) {
    const lakhs = count / 100_000;
    return `${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
  }
  if (count >= 1_000) {
    const thousands = count / 1_000;
    return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`;
  }
  return integerFormatter.format(Math.round(count));
}

const OBJECTIVE_LABELS: Readonly<Record<string, string>> = {
  views: "Maximize reach (views)",
  engagement: "Maximize engagement",
  balanced: "Balanced reach & engagement",
  maximize_risk_adjusted_views: "Risk-adjusted reach (views)",
  maximize_engagement: "Maximize engagement",
  maximize_mock_views_per_rupee: "Reach per rupee (mock heuristic)",
};

/**
 * Maps technical objective enums to manager-readable labels while preserving unknown enums safely.
 */
export function formatObjectiveLabel(objective: string | null | undefined): string {
  if (!objective || objective.trim().length === 0) {
    return "Unavailable";
  }
  const normalized = objective.trim().toLowerCase();
  if (normalized in OBJECTIVE_LABELS) {
    return OBJECTIVE_LABELS[normalized]!;
  }
  return normalized.replace(/_/g, " ");
}

/**
 * Formats ISO-8601 datetime strings deterministically in UTC with time (e.g. for `approved_at`).
 * Returns "Unavailable" when null/empty/invalid; never fabricates timestamps.
 */
export function formatIsoDateTime(
  isoString: string | null | undefined,
  locale = "en-IN",
  fallback = "Unavailable",
): string {
  if (!isoString || isoString.trim().length === 0) {
    return fallback;
  }
  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) {
    return fallback;
  }
  const datePart = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  }).format(new Date(timestamp));
  const timePart = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(new Date(timestamp));
  return `${datePart}, ${timePart} UTC`;
}

/**
 * Formats signed integer INR differences (e.g. -₹4,00,000, +₹1,00,000, ₹0).
 */
export function formatSignedInrDelta(delta: number): string {
  if (!Number.isFinite(delta) || !Number.isInteger(delta)) {
    return "—";
  }
  if (delta === 0) {
    return formatInr(0);
  }
  const sign = delta > 0 ? "+" : "-";
  return `${sign}${inrFormatter.format(Math.abs(delta))}`;
}

/**
 * Formats signed integer view differences (e.g. -1,40,000 views, +25,000 views, 0 views).
 */
export function formatSignedViewsDelta(delta: number): string {
  if (!Number.isFinite(delta)) {
    return "Unavailable";
  }
  const rounded = Math.round(delta);
  if (rounded === 0) {
    return "0 views";
  }
  const sign = rounded > 0 ? "+" : "-";
  return `${sign}${integerFormatter.format(Math.abs(rounded))} views`;
}

/**
 * Formats nullable percentage-point deltas safely (never renders NaN or Infinity).
 */
export function formatSignedPercentDelta(
  pct: number | null | undefined,
  decimals = 1,
  fallback = "Unavailable",
): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return fallback;
  }
  if (pct === 0) {
    return "0.0%";
  }
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(decimals)}%`;
}

/**
 * Produces a concise creator alias for dense legend chips (e.g. "Creator A (Skincare...)" -> "Creator A")
 * while keeping the full display_alias available for tooltips and aria-labels.
 */
export function formatShortAlias(displayAlias: string): string {
  const trimmed = displayAlias.trim();
  if (!trimmed) {
    return "Creator";
  }
  const parenIndex = trimmed.indexOf(" (");
  if (parenIndex > 0) {
    return trimmed.slice(0, parenIndex);
  }
  return trimmed;
}
