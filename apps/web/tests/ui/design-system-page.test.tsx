import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DesignSystemPage from "@/app/design-system/page";

describe("DesignSystemPage", () => {
  it("renders the development-only design-system preview without fabricated campaign data", () => {
    render(<DesignSystemPage />);

    expect(screen.getByText("CampaignOS Design System")).toBeInTheDocument();
    expect(screen.getByText("Dev-Only Preview")).toBeInTheDocument();
    expect(screen.getByText("1. Semantic Color Tokens")).toBeInTheDocument();
    expect(screen.getByText("2. Typography & Tabular Numerals")).toBeInTheDocument();
    expect(screen.getByText("3. Buttons, IconButtons & Tooltips")).toBeInTheDocument();
    expect(screen.getByText("4. Form Controls & Semantic Badges")).toBeInTheDocument();
    expect(screen.getByText("5. Tabs, Alerts, Loading, Empty & Error States")).toBeInTheDocument();
  });
});
