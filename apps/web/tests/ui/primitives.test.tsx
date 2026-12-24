import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Select,
  Textarea,
  Tooltip,
} from "@/components/ui";

describe("UI Primitives", () => {
  it("handles Button click, disabled, and loading states", () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Approve</Button>);

    const button = screen.getByRole("button", { name: "Approve" });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} disabled>
        Approve
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} loading>
        Approve
      </Button>,
    );
    const busyButton = screen.getByRole("button", { name: "Approve" });
    expect(busyButton).toBeDisabled();
    expect(busyButton).toHaveAttribute("aria-busy", "true");
  });

  it("renders IconButton with required accessible label", () => {
    const onClick = vi.fn();
    render(
      <IconButton
        aria-label="Inspect item"
        icon={<span aria-hidden="true">*</span>}
        onClick={onClick}
      />,
    );
    const iconBtn = screen.getByRole("button", { name: "Inspect item" });
    fireEvent.click(iconBtn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("connects labels and aria-invalid on Input, Textarea, and Select", () => {
    render(
      <div>
        <label htmlFor="campaign-input">Brief label</label>
        <Input id="campaign-input" invalid placeholder="Goal" />

        <label htmlFor="notes-area">Notes</label>
        <Textarea id="notes-area" invalid />

        <label htmlFor="scope-select">Scope</label>
        <Select
          id="scope-select"
          options={[
            { value: "a", label: "Option A" },
            { value: "b", label: "Option B" },
          ]}
        />
      </div>,
    );

    expect(screen.getByLabelText("Brief label")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Notes")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Scope")).toHaveValue("a");
  });

  it("renders Alert semantic roles and dismiss button", () => {
    const onDismiss = vi.fn();
    render(
      <div>
        <Alert variant="info" title="Notice" description="Neutral message" onDismiss={onDismiss} />
        <Alert variant="review" title="Needs check" description="Verify indicator" />
      </div>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Notice");
    expect(screen.getByRole("alert")).toHaveTextContent("Needs check");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss alert" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("renders EmptyState and ErrorState with retry handler", () => {
    const onRetry = vi.fn();
    render(
      <div>
        <EmptyState title="No items" description="Add a filter or start a task." />
        <ErrorState
          title="Load error"
          message="Request failed."
          onRetry={onRetry}
          details="code: HTTP_ERROR"
        />
      </div>,
    );

    expect(screen.getByText("No items")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Load error");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows Tooltip on focus and closes on Escape", () => {
    render(
      <Tooltip content="Helpful context">
        <button type="button">Help</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole("button", { name: "Help" });
    fireEvent.focus(trigger);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Helpful context");

    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("renders Badge variants cleanly", () => {
    render(
      <Badge variant="review" dot>
        Item to check
      </Badge>,
    );
    expect(screen.getByText("Item to check")).toBeInTheDocument();
  });
});
