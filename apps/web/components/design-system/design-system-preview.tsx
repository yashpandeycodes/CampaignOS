"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Eye,
  Filter,
  HelpCircle,
  Info,
  Layers,
  PanelRightOpen,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  AppShell,
  ContextPanel,
  DecisionRegion,
  EvidenceDrawer,
  WorkspaceHeader,
} from "@/components/layout";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  Divider,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Panel,
  PanelContent,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
  Select,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Tooltip,
} from "@/components/ui";

const COLOR_TOKENS = [
  { name: "Canvas", varName: "--bg-canvas", hex: "#F6F7F9" },
  { name: "Surface", varName: "--bg-surface", hex: "#FFFFFF" },
  { name: "Subtle Surface", varName: "--bg-subtle", hex: "#F8F9FB" },
  { name: "Primary Ink", varName: "--text-primary", hex: "#172033" },
  { name: "Primary Accent", varName: "--accent-primary", hex: "#635BDB" },
  { name: "Accent Hover", varName: "--accent-primary-hover", hex: "#4E46C6" },
  { name: "Positive Accent", varName: "--positive-accent", hex: "#16866A" },
  { name: "Positive Text", varName: "--positive-text", hex: "#0F6E56" },
  { name: "Review Accent", varName: "--review-accent", hex: "#B7791F" },
  { name: "Review Text", varName: "--review-text", hex: "#8A560E" },
  { name: "Info Text", varName: "--info-text", hex: "#1D4ED8" },
  { name: "Destructive Text", varName: "--destructive-text", hex: "#B91C1C" },
] as const;

export function DesignSystemPreview() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [contextCollapsed, setContextCollapsed] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [alertVisible, setAlertVisible] = useState(true);
  const [inputValue, setInputValue] = useState("");
  const [selectValue, setSelectValue] = useState("option-a");
  const [retryCount, setRetryCount] = useState(0);

  return (
    <AppShell
      header={
        <WorkspaceHeader
          title="CampaignOS Design System"
          subtitle="Development-only visual specimen · Not connected to backend contracts"
          brandMark={
            <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] bg-accent text-accent-foreground">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
          }
          actions={
            <>
              <Badge variant="review" dot>
                Dev-Only Preview
              </Badge>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setContextCollapsed((prev) => !prev)}
              >
                {contextCollapsed ? "Show Context Rail" : "Collapse Context Rail"}
              </Button>
              <Button
                size="sm"
                variant="primary"
                leadingIcon={<PanelRightOpen className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setDrawerOpen(true)}
              >
                Inspect Drawer
              </Button>
            </>
          }
        />
      }
      contextPanel={
        <ContextPanel
          title="Context Rail Specimen"
          subtitle="Optional collapsible secondary region"
          collapsed={contextCollapsed}
          onCollapsedChange={setContextCollapsed}
        >
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-secondary-text">
              Secondary context rails stack below the main decision canvas on mobile/tablet
              viewports and dock alongside it on wide viewports.
            </p>
            <Divider label="Overlay Triggers" />
            <div className="flex flex-col gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDialogOpen(true)}>
                Open Modal Dialog
              </Button>
              <Button variant="outline" size="sm" onClick={() => setDrawerOpen(true)}>
                Open Evidence Drawer
              </Button>
            </div>
          </div>
        </ContextPanel>
      }
      drawer={
        <EvidenceDrawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          title="Evidence Drawer Specimen"
          description="Generic slide-over container for inspection details and verification notes."
          badge={
            <Badge variant="info" dot>
              Specimen Container
            </Badge>
          }
          footer={
            <>
              <Button variant="outline" size="sm" onClick={() => setDrawerOpen(false)}>
                Close
              </Button>
              <Button variant="primary" size="sm" onClick={() => setDrawerOpen(false)}>
                Confirm Action
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <Alert
              variant="review"
              title="Needs verification (specimen)"
              description="Neutral review styling uses amber/brown contrast without red accusatory framing."
            />
            <Panel variant="subtle" padding="sm">
              <p className="text-xs font-medium text-muted-text">Technical identifier slot</p>
              <p className="mt-1 font-mono text-xs text-foreground">specimen_item_001</p>
            </Panel>
          </div>
        </EvidenceDrawer>
      }
    >
      <DecisionRegion
        title="Editorial-Minimalist Design Tokens & Primitives"
        description="Interactive preview verifying semantic color contrast, typography hierarchy, form accessibility, overlays, and responsive behavior using neutral specimen labels only."
      >
        <Alert
          variant="info"
          title="Development-only route (/design-system)"
          description="This preview uses generic structural specimens only. No campaign plans, creator identities, ML evaluations, or backend contracts are simulated here."
        />

        {/* Color Tokens */}
        <Panel>
          <PanelHeader>
            <PanelTitle as="h2">1. Semantic Color Tokens</PanelTitle>
            <PanelDescription>
              Light-mode editorial palette calibrated for WCAG AA contrast across #F6F7F9 canvas
              and #FFFFFF surfaces.
            </PanelDescription>
          </PanelHeader>
          <PanelContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {COLOR_TOKENS.map((token) => (
                <div
                  key={token.varName}
                  className="overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface"
                >
                  <div
                    className="flex h-14 items-end px-3 py-2"
                    style={{ backgroundColor: token.hex }}
                  >
                    <span className="rounded bg-surface/92 px-1.5 py-0.5 font-mono text-xs font-medium text-foreground">
                      {token.hex}
                    </span>
                  </div>
                  <div className="px-3 py-2">
                    <p className="text-xs font-medium text-foreground">{token.name}</p>
                    <p className="font-mono text-[11px] text-muted-text">{token.varName}</p>
                  </div>
                </div>
              ))}
            </div>
          </PanelContent>
        </Panel>

        {/* Typography Scale */}
        <Panel>
          <PanelHeader>
            <PanelTitle as="h2">2. Typography & Tabular Numerals</PanelTitle>
            <PanelDescription>
              Local-first font stacks preferring Manrope, Inter, and Geist Mono when installed on
              the host OS, falling back to system UI and monospace fonts without network downloads.
            </PanelDescription>
          </PanelHeader>
          <PanelContent className="space-y-4">
            <div className="grid gap-3 rounded-[var(--radius-md)] border border-border bg-subtle p-4">
              <div>
                <span className="text-xs font-medium text-muted-text">Display (24px / Manrope)</span>
                <p className="font-heading text-2xl font-semibold tracking-tight text-foreground">
                  Decision Workspace Heading Specimen
                </p>
              </div>
              <Divider />
              <div>
                <span className="text-xs font-medium text-muted-text">Section Heading (16px / Manrope)</span>
                <p className="font-heading text-base font-semibold text-foreground">
                  Structured Panel Header Specimen
                </p>
              </div>
              <Divider />
              <div>
                <span className="text-xs font-medium text-muted-text">Body & Supporting (14px / Inter)</span>
                <p className="text-sm leading-relaxed text-secondary-text">
                  Clear explanatory prose prioritizes readability, explicit trade-offs, and honest
                  uncertainty over dense metric clutter.
                </p>
              </div>
              <Divider />
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-medium text-muted-text">Technical ID (Mono)</span>
                  <p className="font-mono text-xs text-foreground">entity_id_placeholder_001</p>
                </div>
                <div>
                  <span className="text-xs font-medium text-muted-text">
                    Tabular Numeral Alignment
                  </span>
                  <p className="tabular-nums text-sm font-medium text-foreground">
                    00,00,000 · 00.0%
                  </p>
                </div>
              </div>
            </div>
          </PanelContent>
        </Panel>

        {/* Buttons, Badges, Inputs */}
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel>
            <PanelHeader>
              <PanelTitle as="h2">3. Buttons, IconButtons & Tooltips</PanelTitle>
              <PanelDescription>
                Consistent height scale, focus rings, disabled styling, and busy feedback.
              </PanelDescription>
            </PanelHeader>
            <PanelContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary">Primary Action</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="destructive">Destructive</Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="primary">
                  Small
                </Button>
                <Button size="md" variant="outline" disabled>
                  Disabled
                </Button>
                <Button
                  size="md"
                  variant="secondary"
                  loading={loadingDemo}
                  onClick={() => setLoadingDemo((prev) => !prev)}
                >
                  {loadingDemo ? "Loading State" : "Toggle Loading"}
                </Button>
                <Tooltip content="Accessible tooltip opens on hover or keyboard focus.">
                  <IconButton
                    variant="outline"
                    aria-label="Inspect tooltip specimen"
                    icon={<HelpCircle className="h-4 w-4" aria-hidden="true" />}
                  />
                </Tooltip>
                <IconButton
                  variant="ghost"
                  aria-label="Filter specimen controls"
                  icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
                />
              </div>
            </PanelContent>
          </Panel>

          <Panel>
            <PanelHeader>
              <PanelTitle as="h2">4. Form Controls & Semantic Badges</PanelTitle>
              <PanelDescription>
                High-contrast control borders with explicit invalid and disabled states.
              </PanelDescription>
            </PanelHeader>
            <PanelContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ds-search" className="mb-1 block text-xs font-medium text-foreground">
                    Text Input
                  </label>
                  <Input
                    id="ds-search"
                    value={inputValue}
                    onChange={(event) => setInputValue(event.target.value)}
                    placeholder="Enter specimen value..."
                    leadingIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                  />
                </div>
                <div>
                  <label htmlFor="ds-select" className="mb-1 block text-xs font-medium text-foreground">
                    Select Control
                  </label>
                  <Select
                    id="ds-select"
                    value={selectValue}
                    onChange={(event) => setSelectValue(event.target.value)}
                    options={[
                      { value: "option-a", label: "Specimen Option A" },
                      { value: "option-b", label: "Specimen Option B" },
                      { value: "option-c", label: "Disabled Option", disabled: true },
                    ]}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ds-invalid" className="mb-1 block text-xs font-medium text-foreground">
                    Validation Error State
                  </label>
                  <Input id="ds-invalid" invalid defaultValue="Invalid specimen input" />
                </div>
                <div>
                  <label htmlFor="ds-disabled" className="mb-1 block text-xs font-medium text-foreground">
                    Disabled Input
                  </label>
                  <Input id="ds-disabled" disabled value="Read-only disabled state" />
                </div>
              </div>

              <div>
                <label htmlFor="ds-textarea" className="mb-1 block text-xs font-medium text-foreground">
                  Textarea Input
                </label>
                <Textarea
                  id="ds-textarea"
                  rows={2}
                  placeholder="Structured multi-line input specimen..."
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Badge variant="neutral" dot>
                  Neutral
                </Badge>
                <Badge variant="accent" dot>
                  Selected
                </Badge>
                <Badge
                  variant="positive"
                  icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Verified
                </Badge>
                <Badge variant="review" dot>
                  Needs verification
                </Badge>
                <Badge variant="info" icon={<Info className="h-3.5 w-3.5" aria-hidden="true" />}>
                  Informational
                </Badge>
                <Badge variant="destructive">System error</Badge>
              </div>
            </PanelContent>
          </Panel>
        </div>

        {/* Tabs, Alerts & States */}
        <Panel>
          <PanelHeader>
            <PanelTitle as="h2">5. Tabs, Alerts, Loading, Empty & Error States</PanelTitle>
            <PanelDescription>
              Keyboard-navigable tabs (ArrowLeft / ArrowRight / Home / End) and resilient system
              states.
            </PanelDescription>
          </PanelHeader>
          <PanelContent>
            <Tabs defaultValue="states">
              <TabsList aria-label="Design system state examples">
                <TabsTrigger value="states">Alerts & States</TabsTrigger>
                <TabsTrigger value="skeletons">Loading Skeletons</TabsTrigger>
                <TabsTrigger value="overlays">Overlays</TabsTrigger>
                <TabsTrigger value="disabled" disabled>
                  Disabled Tab
                </TabsTrigger>
              </TabsList>

              <TabsContent value="states" className="space-y-4">
                {alertVisible ? (
                  <Alert
                    variant="positive"
                    title="Positive status banner"
                    description="Uses darkened #0F6E56 text for accessible contrast and supports keyboard-accessible dismissal."
                    onDismiss={() => setAlertVisible(false)}
                  />
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setAlertVisible(true)}>
                    Restore Dismissed Alert
                  </Button>
                )}

                <Alert
                  variant="review"
                  title="Item to check (non-accusatory)"
                  description="Review alerts highlight uncertainty or variance neutrally without red fraud styling."
                />

                <div className="grid gap-4 lg:grid-cols-2">
                  <EmptyState
                    icon={<Filter className="h-5 w-5" aria-hidden="true" />}
                    title="Empty state specimen"
                    description="Displays clear next actions when no workspace records are loaded."
                    action={
                      <Button size="sm" variant="outline">
                        Reset Specimen Filter
                      </Button>
                    }
                  />
                  <ErrorState
                    title="System error specimen"
                    message={`Displays recoverable backend or transport errors cleanly (retry clicks: ${retryCount}).`}
                    retryLabel="Retry Specimen"
                    onRetry={() => setRetryCount((count) => count + 1)}
                    details="code: CONFIG_MISSING | status: null"
                  />
                </div>
              </TabsContent>

              <TabsContent value="skeletons" className="space-y-4">
                <div className="grid gap-4 rounded-[var(--radius-md)] border border-border bg-subtle p-4 sm:grid-cols-3">
                  <div className="space-y-2 sm:col-span-2">
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                  </div>
                  <div className="flex items-center gap-3">
                    <Skeleton shape="circle" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="overlays" className="space-y-3">
                <p className="text-sm text-secondary-text">
                  Both Dialog and Drawer share a focus-trapping, Escape-dismissible overlay hook
                  that restores focus to the triggering control on close.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    leadingIcon={<Eye className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setDialogOpen(true)}
                  >
                    Launch Dialog
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    leadingIcon={<PanelRightOpen className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setDrawerOpen(true)}
                  >
                    Launch Drawer
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </PanelContent>
          <PanelFooter>
            <Tabs defaultValue="pill-a" variant="pill" className="w-auto">
              <TabsList aria-label="Pill tabs specimen">
                <TabsTrigger value="pill-a">Pill Specimen A</TabsTrigger>
                <TabsTrigger value="pill-b">Pill Specimen B</TabsTrigger>
              </TabsList>
            </Tabs>
          </PanelFooter>
        </Panel>
      </DecisionRegion>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Modal Dialog Specimen"
        description="Supports Escape dismissal, backdrop click, Tab focus trapping, and focus restoration."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={() => setDialogOpen(false)}>
              Acknowledge
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-secondary-text">
          Use modal dialogs sparingly for high-impact confirmation gates or focused clarifications
          that require manager acknowledgement before updating workspace state.
        </p>
      </Dialog>
    </AppShell>
  );
}
