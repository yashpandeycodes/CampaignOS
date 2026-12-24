import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CampaignIntake, EXAMPLE_CAMPAIGN_PROMPTS } from "@/components/campaign";
import type { BriefSubmissionOutcome } from "@/components/campaign";
import type { ApiResult } from "@/types/api";

describe("CampaignIntake", () => {
  it("disables submission and shows a user-friendly notice when integration is unavailable", () => {
    const onSubmitBrief = vi.fn();
    render(<CampaignIntake integrationAvailable={false} onSubmitBrief={onSubmitBrief} />);

    const textarea = screen.getByLabelText("Campaign brief");
    fireEvent.change(textarea, { target: { value: "Launch skincare serum for college students." } });

    const submitButton = screen.getByRole("button", { name: "Generate plan" });
    expect(submitButton).toBeDisabled();
    expect(
      screen.getByText(/Live plan generation is not connected yet/i),
    ).toBeInTheDocument();
    expect(onSubmitBrief).not.toHaveBeenCalled();
  });

  it("validates whitespace-only input and keeps submit disabled", () => {
    const onSubmitBrief = vi.fn();
    render(<CampaignIntake integrationAvailable onSubmitBrief={onSubmitBrief} />);

    const textarea = screen.getByLabelText("Campaign brief");
    fireEvent.change(textarea, { target: { value: "    \n  " } });

    expect(
      screen.getByText("Please enter campaign details rather than spaces only."),
    ).toBeInTheDocument();
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Generate plan" })).toBeDisabled();

    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    expect(onSubmitBrief).not.toHaveBeenCalled();
  });

  it("populates the composer when clicking an example without auto-submitting and allows editing", () => {
    const onSubmitBrief = vi.fn();
    render(<CampaignIntake integrationAvailable onSubmitBrief={onSubmitBrief} />);

    const firstExample = EXAMPLE_CAMPAIGN_PROMPTS[0]!;
    const exampleButton = screen.getByRole("button", { name: new RegExp(firstExample.label, "i") });
    fireEvent.click(exampleButton);

    const textarea = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    expect(textarea.value).toBe(firstExample.prompt);
    expect(onSubmitBrief).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: `${firstExample.prompt} Focus on reels.` } });
    expect(textarea.value).toContain("Focus on reels.");
  });

  it("allows multiline Enter and submits on Ctrl+Enter while preventing duplicate submissions", async () => {
    let resolvePending: (value: BriefSubmissionOutcome) => void = () => {};
    const onSubmitBrief = vi.fn(
      () =>
        new Promise<BriefSubmissionOutcome>((resolve) => {
          resolvePending = resolve;
        }),
    );

    render(<CampaignIntake integrationAvailable onSubmitBrief={onSubmitBrief} />);

    const textarea = screen.getByLabelText("Campaign brief");
    fireEvent.change(textarea, { target: { value: "Skincare launch\nBudget ₹10 lakh" } });

    // Plain Enter does not submit
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSubmitBrief).not.toHaveBeenCalled();

    // Ctrl+Enter submits once; rapid second Ctrl+Enter or button click is ignored while in-flight
    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });

    const submitButton = screen.getByRole("button", { name: "Generate plan" });
    expect(submitButton).toBeDisabled();
    expect(submitButton).toHaveAttribute("aria-busy", "true");
    fireEvent.click(submitButton);

    expect(onSubmitBrief).toHaveBeenCalledTimes(1);
    expect(onSubmitBrief).toHaveBeenCalledWith("Skincare launch\nBudget ₹10 lakh");

    await act(async () => {
      resolvePending({ status: "accepted" });
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Generate plan" })).not.toBeDisabled();
    });
  });

  it("preserves user draft text when submission fails", async () => {
    const onSubmitBrief = vi.fn<() => Promise<ApiResult<BriefSubmissionOutcome>>>().mockResolvedValue({
      ok: false,
      error: {
        code: "NETWORK_ERROR",
        message: "Backend service is temporarily unreachable.",
        status: null,
      },
    });

    render(<CampaignIntake integrationAvailable onSubmitBrief={onSubmitBrief} />);

    const textarea = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    const draftText = "Launch affordable sunscreen for students with ₹10 lakh.";
    fireEvent.change(textarea, { target: { value: draftText } });

    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Backend service is temporarily unreachable.",
      );
    });
    expect(textarea.value).toBe(draftText);
  });

  it("transitions to ClarificationPanel when backend returns a clarification question and lets user edit brief", async () => {
    const onSubmitBrief = vi.fn().mockResolvedValue({
      status: "clarification_needed",
      clarification: {
        question: "Should we prioritize reach or engagement rate for this launch?",
        helperText: "This affects creator tier selection.",
      },
    });
    const onSubmitClarification = vi.fn().mockResolvedValue({ status: "accepted" });

    render(
      <CampaignIntake
        integrationAvailable
        onSubmitBrief={onSubmitBrief}
        onSubmitClarification={onSubmitClarification}
      />,
    );

    const briefText = "Launching sunscreen for college students with ₹10 lakh.";
    fireEvent.change(screen.getByLabelText("Campaign brief"), { target: { value: briefText } });
    fireEvent.click(screen.getByRole("button", { name: "Generate plan" }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: "Should we prioritize reach or engagement rate for this launch?",
        }),
      ).toBeInTheDocument();
    });

    expect(screen.getByText(briefText)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit brief" }));
    const restoredTextarea = screen.getByLabelText("Campaign brief") as HTMLTextAreaElement;
    expect(restoredTextarea.value).toBe(briefText);
  });

  it("opens and closes the How it works help dialog", () => {
    render(<CampaignIntake integrationAvailable={false} />);

    fireEvent.click(screen.getByRole("button", { name: "How it works" }));
    expect(screen.getByRole("dialog", { name: "How CampaignOS works" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
