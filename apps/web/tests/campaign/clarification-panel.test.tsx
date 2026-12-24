import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClarificationPanel } from "@/components/campaign";

describe("ClarificationPanel", () => {
  const baseBrief = "We have ₹5 lakh to reach young fitness enthusiasts.";
  const baseQuestion = "Do you prefer regional creators or pan-India creators?";

  it("renders the preserved brief distinctly from the backend-provided question", () => {
    render(
      <ClarificationPanel
        originalBrief={baseBrief}
        question={baseQuestion}
        helperText="Optional context for regional targeting."
        answer=""
        onAnswerChange={vi.fn()}
        onSubmitAnswer={vi.fn()}
        onEditBrief={vi.fn()}
        integrationAvailable
      />,
    );

    expect(screen.getByText("Your campaign brief")).toBeInTheDocument();
    expect(screen.getByText(baseBrief)).toBeInTheDocument();
    expect(screen.getByText("Clarification requested")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: baseQuestion })).toBeInTheDocument();
    expect(screen.getByText("Optional context for regional targeting.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("validates whitespace-only answers and disables submit when integration is unavailable", () => {
    const onSubmitAnswer = vi.fn();
    const { rerender } = render(
      <ClarificationPanel
        originalBrief={baseBrief}
        question={baseQuestion}
        answer="   "
        onAnswerChange={vi.fn()}
        onSubmitAnswer={onSubmitAnswer}
        onEditBrief={vi.fn()}
        integrationAvailable
      />,
    );

    expect(
      screen.getByText("Please provide an answer rather than spaces only."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Your answer")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    rerender(
      <ClarificationPanel
        originalBrief={baseBrief}
        question={baseQuestion}
        answer="Pan-India Hindi and English creators."
        onAnswerChange={vi.fn()}
        onSubmitAnswer={onSubmitAnswer}
        onEditBrief={vi.fn()}
        integrationAvailable={false}
      />,
    );

    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(
      screen.getByText(/Clarification submission is not connected yet/i),
    ).toBeInTheDocument();
  });

  it("allows returning to edit brief and preserves answer when an error is displayed", () => {
    const onEditBrief = vi.fn();
    const onSubmitAnswer = vi.fn();

    render(
      <ClarificationPanel
        originalBrief={baseBrief}
        question={baseQuestion}
        answer="Pan-India creators"
        onAnswerChange={vi.fn()}
        onSubmitAnswer={onSubmitAnswer}
        onEditBrief={onEditBrief}
        integrationAvailable
        errorMessage="Unable to process clarification right now."
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to process clarification right now.",
    );
    expect((screen.getByLabelText("Your answer") as HTMLTextAreaElement).value).toBe(
      "Pan-India creators",
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit brief" }));
    expect(onEditBrief).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onSubmitAnswer).toHaveBeenCalledTimes(1);
  });
});
