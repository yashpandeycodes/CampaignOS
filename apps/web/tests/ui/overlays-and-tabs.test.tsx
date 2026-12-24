import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ContextPanel, EvidenceDrawer } from "@/components/layout";
import { Button, Dialog, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button onClick={() => setOpen(true)}>Open Dialog</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Confirm Action"
        description="Review before proceeding."
        footer={<Button onClick={() => setOpen(false)}>Done</Button>}
      >
        <input aria-label="Dialog input" />
      </Dialog>
    </div>
  );
}

function DrawerHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button onClick={() => setOpen(true)}>Open Drawer</Button>
      <EvidenceDrawer
        open={open}
        onOpenChange={setOpen}
        title="Inspection Drawer"
        description="Supporting evidence container"
      >
        <p>Drawer body content</p>
      </EvidenceDrawer>
    </div>
  );
}

function ContextPanelHarness() {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div>
      {collapsed ? <Button onClick={() => setCollapsed(false)}>Expand Rail</Button> : null}
      <ContextPanel
        title="Context Rail"
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
      >
        <p>Rail details</p>
      </ContextPanel>
    </div>
  );
}

describe("Overlays, Focus Management, and Tabs", () => {
  it("opens Dialog, traps/moves focus, closes on Escape, and restores focus", async () => {
    render(<DialogHarness />);

    const trigger = screen.getByRole("button", { name: "Open Dialog" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Confirm Action" });
    expect(dialog).toBeInTheDocument();

    const closeBtn = screen.getByRole("button", { name: "Close dialog" });
    await waitFor(() => {
      expect(closeBtn).toHaveFocus();
    });

    const input = screen.getByLabelText("Dialog input");
    const doneBtn = screen.getByRole("button", { name: "Done" });
    doneBtn.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(closeBtn).toHaveFocus();

    closeBtn.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(doneBtn).toHaveFocus();
    expect(input).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("opens EvidenceDrawer and closes on Escape", async () => {
    render(<DrawerHarness />);

    const trigger = screen.getByRole("button", { name: "Open Drawer" });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole("dialog", { name: "Inspection Drawer" })).toBeInTheDocument();
    expect(screen.getByText("Drawer body content")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it("supports WAI-ARIA keyboard navigation on Tabs while skipping disabled tabs", () => {
    render(
      <Tabs defaultValue="first">
        <TabsList aria-label="Sample sections">
          <TabsTrigger value="first">First</TabsTrigger>
          <TabsTrigger value="second">Second</TabsTrigger>
          <TabsTrigger value="disabled" disabled>
            Disabled
          </TabsTrigger>
          <TabsTrigger value="third">Third</TabsTrigger>
        </TabsList>
        <TabsContent value="first">Panel One</TabsContent>
        <TabsContent value="second">Panel Two</TabsContent>
        <TabsContent value="disabled">Panel Disabled</TabsContent>
        <TabsContent value="third">Panel Three</TabsContent>
      </Tabs>,
    );

    const firstTab = screen.getByRole("tab", { name: "First" });
    const secondTab = screen.getByRole("tab", { name: "Second" });
    const thirdTab = screen.getByRole("tab", { name: "Third" });

    firstTab.focus();
    fireEvent.keyDown(firstTab, { key: "ArrowRight" });
    expect(secondTab).toHaveAttribute("aria-selected", "true");
    expect(secondTab).toHaveFocus();
    expect(screen.getByText("Panel Two")).toBeVisible();

    fireEvent.keyDown(secondTab, { key: "ArrowRight" });
    expect(thirdTab).toHaveAttribute("aria-selected", "true");
    expect(thirdTab).toHaveFocus();

    fireEvent.keyDown(thirdTab, { key: "Home" });
    expect(firstTab).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(firstTab, { key: "End" });
    expect(thirdTab).toHaveAttribute("aria-selected", "true");
  });

  it("collapses and restores ContextPanel", () => {
    render(<ContextPanelHarness />);
    expect(screen.getByLabelText("Context Rail")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Collapse Context Rail" }));
    expect(screen.queryByLabelText("Context Rail")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Expand Rail" }));
    expect(screen.getByLabelText("Context Rail")).toBeInTheDocument();
  });
});
