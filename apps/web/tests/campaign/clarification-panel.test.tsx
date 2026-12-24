import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClarificationPanel } from "@/components/campaign";
import type { ClarifyingQuestion } from "@/types/contracts";

describe("ClarificationPanel", () => {
  const baseBrief = "Launching a sunscreen for college students.";
  const questions: ClarifyingQuestion[] = [
    {
      question_id: "q_budget",
      field_target: "budget_inr",
      question: "What is your total campaign budget in INR?",
      why_it_matters: "Budget is required to compute a valid spending plan.",
      options: ["₹5 lakh", "₹10 lakh"],
    },
    {
      question_id: "q_constraint",
      field_target: "constraint",
      question: "Any creator tiers or formats to avoid?",
      why_it_matters: "Constraints narrow down candidate selection.",
      options: [],
    },
  ];

  it("renders preserved brief, multiple questions, rationale, and optional quick options", () => {
    const onAnswerChange = vi.fn();
    render(
      <ClarificationPanel
        planId="plan_clarify_1"
        originalBrief={baseBrief}
        questions={questions}
        answers={{}}
        onAnswerChange={onAnswerChange}
        onSubmitAnswers={vi.fn()}
        onEditBrief={vi.fn()}
        integrationAvailable
      />,
    );

    expect(screen.getByText("Your campaign brief")).toBeInTheDocument();
    expect(screen.getByText(baseBrief)).toBeInTheDocument();
    expect(screen.getByText("2 questions")).toBeInTheDocument();
    expect(screen.getByText("plan_clarify_1")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "What is your total campaign budget in INR?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Any creator tiers or formats to avoid?" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "₹10 lakh" }));
    expect(onAnswerChange).toHaveBeenCalledWith("q_budget", "₹10 lakh");
  });

  it("validates whitespace-only answers and disables submit when integration is unavailable", () => {
    const onSubmitAnswers = vi.fn();
    const { rerender } = render(
      <ClarificationPanel
        planId="plan_clarify_1"
        originalBrief={baseBrief}
        questions={[questions[0]!]}
        answers={{ q_budget: "   " }}
        onAnswerChange={vi.fn()}
        onSubmitAnswers={onSubmitAnswers}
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
        planId="plan_clarify_1"
        originalBrief={baseBrief}
        questions={[questions[0]!]}
        answers={{ q_budget: "10 lakh" }}
        onAnswerChange={vi.fn()}
        onSubmitAnswers={onSubmitAnswers}
        onEditBrief={vi.fn()}
        integrationAvailable={false}
        statusNotice={{
          variant: "destructive",
          message: "Backend offline.",
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(screen.getByText("Backend offline.")).toBeInTheDocument();
  });

  it("preserves answers on error and supports returning to edit brief", () => {
    const onEditBrief = vi.fn();
    const onSubmitAnswers = vi.fn();

    render(
      <ClarificationPanel
        planId="plan_clarify_1"
        originalBrief={baseBrief}
        questions={[questions[0]!]}
        answers={{ q_budget: "10 lakh" }}
        onAnswerChange={vi.fn()}
        onSubmitAnswers={onSubmitAnswers}
        onEditBrief={onEditBrief}
        integrationAvailable
        errorMessage="Request validation failed."
        errorRequestId="req_err_123"
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Request validation failed.");
    expect(screen.getByText("Request ID: req_err_123")).toBeInTheDocument();
    expect((screen.getByLabelText("Your answer") as HTMLTextAreaElement).value).toBe("10 lakh");

    fireEvent.click(screen.getByRole("button", { name: "Edit brief" }));
    expect(onEditBrief).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onSubmitAnswers).toHaveBeenCalledTimes(1);
  });
});
