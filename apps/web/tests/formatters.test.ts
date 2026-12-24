import { describe, expect, it } from "vitest";
import { formatInr, formatIsoDate, formatQuantileRange, formatRate } from "@/lib/formatters";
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

  it("formats normalized 0..1 rates as percentages", () => {
    expect(formatRate(0.125)).toBe("12.5%");
    expect(formatRate(0)).toBe("0.0%");
    expect(formatRate(1)).toBe("100.0%");
    expect(formatRate(1.2)).toBe("—");
    expect(formatRate(-0.1)).toBe("—");
  });

  it("formats ISO dates in UTC and rejects invalid values", () => {
    expect(formatIsoDate("2026-12-24T10:30:00Z")).toBe("24 Dec 2026");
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
  });

  it("merges Tailwind class names cleanly via cn", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});
