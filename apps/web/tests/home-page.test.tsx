import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";

describe("HomePage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders the CampaignOS natural-language goal intake workspace", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    render(<HomePage />);

    expect(
      screen.getByRole("heading", { name: "What are we planning today?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Describe your campaign goal\. We'll help you decide where your creator budget should go\./i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Campaign brief")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate plan" })).toBeDisabled();
    expect(screen.getByText("API not configured")).toBeInTheDocument();
    expect(screen.getByText("Product launch")).toBeInTheDocument();
    expect(screen.getByText("Audience growth")).toBeInTheDocument();
    expect(screen.getByText("Budget efficiency")).toBeInTheDocument();
    expect(screen.getByText("Trend Scout")).toBeInTheDocument();
    expect(screen.getByText("Influencer Intel")).toBeInTheDocument();
    expect(screen.getByText("Campaign Auditor")).toBeInTheDocument();
  });

  it("does not expose temporary developer setup content on the homepage", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    render(<HomePage />);

    expect(screen.queryByText(/Phase 1 · Design System Ready/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Not configured \(awaiting Member 2\)/i)).not.toBeInTheDocument();
  });
});
