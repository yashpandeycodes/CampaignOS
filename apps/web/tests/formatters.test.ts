import { describe, expect, it } from "vitest";
import {
  formatCompactViews,
  formatConfidenceLevel,
  formatInr,
  formatIsoDate,
  formatIsoDateTime,
  formatLiftPct,
  formatNullableCount,
  formatNullableCpvInr,
  formatNullableRate,
  formatObjectiveLabel,
  formatPercent,
  formatQuantileRange,
  formatRate,
  formatShortAlias,
  formatSignedInrDelta,
  formatSignedPercentDelta,
  formatSignedViewsDelta,
  formatViewsCount,
  formatViewsRange,
  formatWapeRate,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";

describe("formatters", () => {
  it("formats integer INR amounts with Indian digit grouping", () => {
    expect(formatInr(1_000_000)).toBe("₹10,00,000");
    expect(formatInr(600_000)).toBe("₹6,00,000");
    expect(formatInr(0)).toBe("₹0");
  });

  it("rejects non-integer or non-finite INR inputs", () => {
    expect(formatInr(100.5)).toBe("—");
    expect(formatInr(Number.NaN)).toBe("—");
    expect(formatInr(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("formats normalized 0..1 rates as percentages without coercing null to zero", () => {
    expect(formatRate(0.125)).toBe("12.5%");
    expect(formatRate(0)).toBe("0.0%");
    expect(formatRate(1)).toBe("100.0%");
    expect(formatRate(1.2)).toBe("—");
    expect(formatRate(-0.1)).toBe("—");

    expect(formatNullableRate(null)).toBe("Unavailable");
    expect(formatNullableRate(undefined)).toBe("Unavailable");
    expect(formatNullableRate(0)).toBe("0.0%");
    expect(formatNullableRate(0.051)).toBe("5.1%");
  });

  it("formats nullable CPV, budget share percent, lift pct, counts, and categorical confidence", () => {
    expect(formatNullableCpvInr(3.02)).toBe("₹3.02");
    expect(formatNullableCpvInr(null)).toBe("Unavailable");

    expect(formatPercent(30.0)).toBe("30.0%");
    expect(formatPercent(null)).toBe("Unavailable");

    expect(formatLiftPct(5.15)).toBe("+5.2%");
    expect(formatLiftPct(-4)).toBe("-4.0%");
    expect(formatLiftPct(0)).toBe("0.0%");
    expect(formatLiftPct(null)).toBe("Unavailable");

    expect(formatNullableCount(125_000)).toBe("1,25,000");
    expect(formatNullableCount(null)).toBe("Unavailable");

    expect(formatConfidenceLevel("low")).toBe("Low");
    expect(formatConfidenceLevel("medium")).toBe("Medium");
    expect(formatConfidenceLevel("high")).toBe("High");
    expect(formatConfidenceLevel(null)).toBe("Unavailable");
  });

  it("formats ISO dates in UTC and rejects invalid values", () => {
    expect(formatIsoDate("2026-12-24T10:30:00Z")).toBe("24 Dec 2026");
    expect(formatIsoDate("2026-06-01")).toBe("01 Jun 2026");
    expect(formatIsoDate("")).toBe("—");
    expect(formatIsoDate("not-a-date")).toBe("—");
  });

  it("formats low/p50/high quantile ranges without assuming arithmetic mean", () => {
    const formatted = formatQuantileRange({
      low: 5_000,
      p50: 9_000,
      high: 25_000,
    });
    expect(formatted).toBe("p50 9,000 (5,000 – 25,000)");
    expect(formatted).not.toContain("15,000");
    expect(formatQuantileRange({ low: 1, p50: Number.NaN, high: 3 })).toBe("—");
    expect(formatViewsRange(null)).toBe("Unavailable");
    expect(formatViewsRange({ low: 70_000, p50: 99_500, high: 135_000 })).toBe(
      "p50 99,500 (70,000 – 1,35,000)",
    );
  });

  it("merges Tailwind class names cleanly via cn", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("formats view counts, compact axis ticks, objective labels, and short aliases", () => {
    expect(formatViewsCount(99_500)).toBe("99,500");
    expect(formatViewsCount(0)).toBe("0");
    expect(formatViewsCount(null)).toBe("Unavailable");
    expect(formatViewsCount(-10)).toBe("Unavailable");

    expect(formatCompactViews(0)).toBe("0");
    expect(formatCompactViews(50_000)).toBe("50K");
    expect(formatCompactViews(150_000)).toBe("1.5L");
    expect(formatCompactViews(Number.NaN)).toBe("—");

    expect(formatObjectiveLabel("views")).toBe("Maximize reach (views)");
    expect(formatObjectiveLabel("maximize_risk_adjusted_views")).toBe(
      "Risk-adjusted reach (views)",
    );
    expect(formatObjectiveLabel("custom_metric_score")).toBe("custom metric score");
    expect(formatObjectiveLabel(null)).toBe("Unavailable");

    expect(formatShortAlias("Creator A (Skincare Tutorials)")).toBe("Creator A");
    expect(formatShortAlias("Creator B")).toBe("Creator B");
  });

  it("formats ISO timestamps and signed delta helpers safely", () => {
    expect(formatIsoDateTime("2026-12-25T11:28:01Z")).toBe("25 Dec 2026, 11:28 UTC");
    expect(formatIsoDateTime("")).toBe("Unavailable");
    expect(formatIsoDateTime("not-a-timestamp")).toBe("Unavailable");

    expect(formatSignedInrDelta(-400_000)).toBe("-₹4,00,000");
    expect(formatSignedInrDelta(150_000)).toBe("+₹1,50,000");
    expect(formatSignedInrDelta(0)).toBe("₹0");
    expect(formatSignedInrDelta(Number.NaN)).toBe("—");

    expect(formatSignedViewsDelta(-25_000)).toBe("-25,000 views");
    expect(formatSignedViewsDelta(12_500)).toBe("+12,500 views");
    expect(formatSignedViewsDelta(0)).toBe("0 views");
    expect(formatSignedViewsDelta(Number.NaN)).toBe("Unavailable");

    expect(formatSignedPercentDelta(-40)).toBe("-40.0%");
    expect(formatSignedPercentDelta(12.34)).toBe("+12.3%");
    expect(formatSignedPercentDelta(0)).toBe("0.0%");
    expect(formatSignedPercentDelta(null)).toBe("Unavailable");
    expect(formatSignedPercentDelta(Number.NaN)).toBe("Unavailable");

    expect(formatWapeRate(0.728379)).toBe("72.84%");
    expect(formatWapeRate(1.25)).toBe("125.00%");
    expect(formatWapeRate(0)).toBe("0.00%");
    expect(formatWapeRate(null)).toBe("Unavailable");
    expect(formatWapeRate(-0.05)).toBe("Unavailable");
  });
});
