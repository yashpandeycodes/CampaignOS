"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Download, History, LogIn, LogOut, Trash2, UserRound, X } from "lucide-react";
import {
  workspaceApi,
  type WorkspaceActivityItem,
  type WorkspaceCampaignSummary,
  type WorkspaceRunDetail,
  type WorkspaceRunSummary,
  type WorkspaceUser,
  type WorkspaceVersionDiff,
} from "@/lib/services/workspace-api";
import { formatInr, formatIsoDateTime } from "@/lib/formatters";
import { cn, FOCUS_RING_CLASS } from "@/lib/utils";

import type { CampaignPlanResponse } from "@/types/contracts";

type DrawerTab = "campaigns" | "history" | "activity";

function isCompletePlanSnapshot(snapshot: Record<string, unknown>): snapshot is Record<string, unknown> & CampaignPlanResponse {
  return (
    typeof snapshot.plan_id === "string" &&
    typeof snapshot.campaign_id === "string" &&
    typeof snapshot.status === "string" &&
    snapshot.metadata !== null &&
    typeof snapshot.metadata === "object"
  );
}

function extractOriginalBrief(run: WorkspaceRunDetail): string {
  const input = run.original_input_snapshot;
  for (const key of ["goal_text", "instruction_text", "instruction", "query"]) {
    const val = input[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  const interp = run.complete_result_snapshot.interpreted_goal as Record<string, unknown> | undefined;
  if (interp && typeof interp.summary === "string" && interp.summary.trim()) {
    return interp.summary.trim();
  }
  return "";
}

function extractHeadline(snapshot: Record<string, unknown>): string | null {
  const exp = snapshot.plan_explanation as Record<string, unknown> | undefined;
  if (exp && typeof exp.headline === "string" && exp.headline.trim()) {
    return exp.headline.trim();
  }
  if (typeof snapshot.headline_summary === "string" && snapshot.headline_summary.trim()) {
    return snapshot.headline_summary.trim();
  }
  const interp = snapshot.interpreted_goal as Record<string, unknown> | undefined;
  if (interp && typeof interp.summary === "string" && interp.summary.trim()) {
    return interp.summary.trim();
  }
  return null;
}

export function AccountWorkspaceBar() {
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("campaigns");
  const [campaigns, setCampaigns] = useState<WorkspaceCampaignSummary[]>([]);
  const [historyItems, setHistoryItems] = useState<WorkspaceRunSummary[]>([]);
  const [activityItems, setActivityItems] = useState<WorkspaceActivityItem[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<WorkspaceCampaignSummary | null>(null);
  const [versions, setVersions] = useState<WorkspaceRunSummary[]>([]);
  const [openedRun, setOpenedRun] = useState<WorkspaceRunDetail | null>(null);
  const [diffResult, setDiffResult] = useState<WorkspaceVersionDiff | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);

  useEffect(() => {
    let active = true;
    workspaceApi.me().then((res) => {
      if (active && res.ok) {
        setUser(res.data.user);
        window.dispatchEvent(
          new CustomEvent("campaignos:auth-changed", { detail: { authenticated: true } }),
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setDrawerError(null);
    setDrawerLoading(true);
    try {
      const [campRes, histRes, actRes] = await Promise.all([
        workspaceApi.listCampaigns(25, 0),
        workspaceApi.listHistory(25, 0),
        workspaceApi.listActivity(25, 0),
      ]);
      if (campRes.ok) setCampaigns(campRes.data.items);
      if (histRes.ok) setHistoryItems(histRes.data.items);
      if (actRes.ok) setActivityItems(actRes.data.items);
      const firstError = !campRes.ok
        ? campRes.error.message
        : !histRes.ok
          ? histRes.error.message
          : !actRes.ok
            ? actRes.error.message
            : null;
      if (firstError) setDrawerError(firstError);
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  const handleOpenDrawer = () => {
    setDrawerOpen(true);
    setSelectedCampaign(null);
    setOpenedRun(null);
    setDiffResult(null);
    void loadWorkspaceData();
  };

  const handleAuthSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    const res =
      authMode === "register"
        ? await workspaceApi.register({
            email: email.trim(),
            password,
            display_name: displayName.trim() || undefined,
          })
        : await workspaceApi.login({ email: email.trim(), password });
    setAuthBusy(false);

    if (!res.ok) {
      setAuthError(res.error.message);
      return;
    }
    setUser(res.data.user);
    window.dispatchEvent(
      new CustomEvent("campaignos:auth-changed", { detail: { authenticated: true } }),
    );
    setPassword("");
    setAuthModalOpen(false);
  };

  const handleLogout = async () => {
    await workspaceApi.logout();
    setUser(null);
    setDrawerOpen(false);
    setCampaigns([]);
    setHistoryItems([]);
    setActivityItems([]);
    setOpenedRun(null);
    setDiffResult(null);
    window.dispatchEvent(
      new CustomEvent("campaignos:auth-changed", { detail: { authenticated: false } }),
    );
    window.dispatchEvent(new CustomEvent("campaignos:logout"));
  };

  const handleSelectCampaign = async (camp: WorkspaceCampaignSummary) => {
    setSelectedCampaign(camp);
    setOpenedRun(null);
    setDiffResult(null);
    const res = await workspaceApi.listVersions(camp.id);
    if (res.ok) {
      setVersions(res.data);
    } else {
      setDrawerError(res.error.message);
    }
  };

  const handleOpenVersion = async (campaignId: string, versionNumber: number) => {
    setDiffResult(null);
    const res = await workspaceApi.getVersion(campaignId, versionNumber);
    if (res.ok) {
      setOpenedRun(res.data);
    } else {
      setDrawerError(res.error.message);
    }
  };

  const handleCompareLatest = async (campaignId: string, vList: WorkspaceRunSummary[]) => {
    if (vList.length < 2) return;
    const toV = vList[0]?.version_number ?? 2;
    const fromV = vList[1]?.version_number ?? 1;
    const res = await workspaceApi.compareVersions(campaignId, fromV, toV);
    if (res.ok) {
      setDiffResult(res.data);
      setOpenedRun(null);
    } else {
      setDrawerError(res.error.message);
    }
  };

  const handleDeleteCampaign = async (campaignId: string) => {
    const res = await workspaceApi.deleteCampaign(campaignId);
    if (res.ok) {
      if (selectedCampaign?.id === campaignId) {
        setSelectedCampaign(null);
        setVersions([]);
        setOpenedRun(null);
        setDiffResult(null);
      }
      await loadWorkspaceData();
    } else {
      setDrawerError(res.error.message);
    }
  };

  const handleExport = async () => {
    const res = await workspaceApi.exportData();
    if (!res.ok) {
      setDrawerError(res.error.message);
      return;
    }
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "campaignos-workspace-export.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      {user ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleOpenDrawer}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-accent-border/60 bg-accent-tint px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-hover",
              FOCUS_RING_CLASS,
            )}
            title={`Signed in as ${user.email}`}
          >
            <History className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span className="hidden sm:inline">History</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAuthError(null);
            setAuthMode("login");
            setAuthModalOpen(true);
          }}
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-border bg-subtle px-2.5 text-xs font-medium text-foreground transition-colors hover:border-accent-border hover:bg-hover",
            FOCUS_RING_CLASS,
          )}
        >
          <LogIn className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          <span>Sign in</span>
        </button>
      )}

      {/* Auth Modal (Register / Login) — Portaled to document.body to escape header backdrop-blur containing block */}
      {authModalOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={authMode === "login" ? "Sign in to CampaignOS" : "Create CampaignOS account"}
              className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
            >
          <div className="w-full max-w-md rounded-[var(--radius-lg)] border border-accent-border/50 bg-surface p-6 shadow-[var(--shadow-modal)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  {authMode === "login" ? "Sign in to your workspace" : "Create your business workspace"}
                </h2>
                <p className="mt-1 text-xs text-muted-text">
                  Save campaigns, revisit past forecasts without re-running AI, and compare versions. Guest demo stays available without signing in.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close sign in dialog"
                onClick={() => setAuthModalOpen(false)}
                className="rounded p-1 text-muted-text hover:bg-hover hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3">
              {authMode === "register" ? (
                <div>
                  <label htmlFor="ws-name" className="block text-xs font-medium text-secondary-text">
                    Name or brand (optional)
                  </label>
                  <input
                    id="ws-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Summer Apparel Co."
                    className="mt-1 w-full rounded-[var(--radius-md)] border border-border-control bg-input-bg px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
                  />
                </div>
              ) : null}

              <div>
                <label htmlFor="ws-email" className="block text-xs font-medium text-secondary-text">
                  Email address
                </label>
                <input
                  id="ws-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@brand.com"
                  className="mt-1 w-full rounded-[var(--radius-md)] border border-border-control bg-input-bg px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="ws-password" className="block text-xs font-medium text-secondary-text">
                  Password
                </label>
                <input
                  id="ws-password"
                  type="password"
                  required
                  minLength={authMode === "register" ? 8 : 1}
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === "register" ? "At least 8 characters" : "Your password"}
                  className="mt-1 w-full rounded-[var(--radius-md)] border border-border-control bg-input-bg px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </div>

              {authError ? (
                <p role="alert" className="text-xs font-medium text-destructive-text">
                  {authError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={authBusy}
                className="cos-gold-btn w-full cursor-pointer rounded-[var(--radius-md)] px-4 py-2 text-sm disabled:opacity-60"
              >
                {authBusy
                  ? "Please wait…"
                  : authMode === "login"
                    ? "Sign in"
                    : "Create account"}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthMode(authMode === "login" ? "register" : "login");
                }}
                className="cursor-pointer font-medium text-accent hover:underline"
              >
                {authMode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="cursor-pointer text-muted-text hover:text-foreground"
              >
                Continue as Guest
              </button>
            </div>
          </div>
        </div>,
            document.body,
          )
        : null}

      {/* Personal Workspace History Drawer — Portaled to document.body */}
      {drawerOpen && user && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Personal workspace history"
              className="fixed inset-0 z-[120] flex justify-end bg-black/55 backdrop-blur-xs"
            >
          <div className="flex h-full w-full max-w-lg flex-col border-l border-border bg-surface shadow-[var(--shadow-drawer)]">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent-border bg-accent-tint text-accent">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-heading text-sm font-semibold text-foreground">
                    {user.display_name}
                  </p>
                  <p className="truncate text-xs text-muted-text">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close workspace history"
                onClick={() => setDrawerOpen(false)}
                className="rounded p-1 text-muted-text hover:bg-hover hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-1 border-b border-border px-4 py-2 text-xs">
              {(["campaigns", "history", "activity"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setDrawerTab(tab);
                    setOpenedRun(null);
                    setDiffResult(null);
                  }}
                  className={cn(
                    "cursor-pointer rounded-[var(--radius-sm)] px-3 py-1.5 font-medium capitalize",
                    drawerTab === tab
                      ? "bg-accent-tint text-accent border border-accent-border/60"
                      : "text-secondary-text hover:bg-hover hover:text-foreground",
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 text-xs">
              {drawerError ? (
                <p className="mb-3 rounded border border-destructive-border bg-destructive-tint p-2 text-destructive-text">
                  {drawerError}
                </p>
              ) : null}

              {drawerLoading && !openedRun && !diffResult ? (
                <div role="status" aria-live="polite" className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-muted-text">
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-accent border-t-transparent"
                    />
                    <span>Loading saved workspace…</span>
                  </div>
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-14 animate-pulse rounded-[var(--radius-md)] border border-border bg-subtle"
                    />
                  ))}
                </div>
              ) : openedRun ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setOpenedRun(null)}
                    className="cursor-pointer font-medium text-accent hover:underline"
                  >
                    ← Back to list
                  </button>
                  <div className="rounded-[var(--radius-md)] border border-accent-border/50 bg-subtle p-3.5 space-y-2.5">
                    <div>
                      <p className="font-heading text-sm font-semibold text-foreground">
                        Saved Snapshot {openedRun.version_number ? `· v${openedRun.version_number}` : ""}
                      </p>
                      <p className="text-muted-text">
                        Restored from storage (no AI/ML re-run) · {formatIsoDateTime(openedRun.created_at)}
                      </p>
                    </div>
                    <p className="text-secondary-text">
                      <strong>Original input:</strong>{" "}
                      {extractOriginalBrief(openedRun) || "Not recorded"}
                    </p>
                    <p className="text-secondary-text">
                      <strong>Summary:</strong>{" "}
                      {extractHeadline(openedRun.complete_result_snapshot) ?? "Incomplete historical snapshot"}
                    </p>
                    {openedRun.budget_inr ? (
                      <p className="text-secondary-text tabular-nums">
                        <strong>Budget:</strong> {formatInr(openedRun.budget_inr)}
                      </p>
                    ) : null}

                    {isCompletePlanSnapshot(openedRun.complete_result_snapshot) ? (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                        <button
                          type="button"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent("campaignos:restore-plan", {
                                detail: {
                                  plan: openedRun.complete_result_snapshot as unknown as CampaignPlanResponse,
                                  originalBrief: extractOriginalBrief(openedRun),
                                },
                              }),
                            );
                            setDrawerOpen(false);
                          }}
                          className="cos-gold-btn cursor-pointer rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold"
                        >
                          Open full plan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent("campaignos:continue-campaign", {
                                detail: {
                                  plan: openedRun.complete_result_snapshot as unknown as CampaignPlanResponse,
                                  originalBrief: extractOriginalBrief(openedRun),
                                },
                              }),
                            );
                            setDrawerOpen(false);
                          }}
                          className="cursor-pointer rounded-[var(--radius-sm)] border border-accent-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-hover"
                        >
                          Continue / Optimize
                        </button>
                      </div>
                    ) : (
                      <p className="rounded border border-review-border bg-review-tint p-2 text-review-text">
                        This older snapshot is missing the full structured result and cannot be restored in full.
                      </p>
                    )}
                  </div>
                </div>
              ) : diffResult ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setDiffResult(null)}
                    className="cursor-pointer font-medium text-accent hover:underline"
                  >
                    ← Back to versions
                  </button>
                  <div className="rounded-[var(--radius-md)] border border-accent-border/50 bg-subtle p-3.5 space-y-2">
                    <p className="font-heading text-sm font-semibold text-foreground">
                      Comparing v{diffResult.from_version} → v{diffResult.to_version}
                    </p>
                    <p className="text-secondary-text tabular-nums">
                      Budget change:{" "}
                      {diffResult.budget_delta_inr !== null && diffResult.budget_delta_inr !== undefined
                        ? formatInr(diffResult.budget_delta_inr)
                        : "N/A"}
                    </p>
                    <p className="text-secondary-text tabular-nums">
                      Spend change:{" "}
                      {diffResult.spend_delta_inr !== null && diffResult.spend_delta_inr !== undefined
                        ? formatInr(diffResult.spend_delta_inr)
                        : "N/A"}
                    </p>
                    <p className="text-secondary-text">
                      Added creators: {diffResult.added_creators.join(", ") || "None"}
                    </p>
                    <p className="text-secondary-text">
                      Removed creators: {diffResult.removed_creators.join(", ") || "None"}
                    </p>
                  </div>
                </div>
              ) : drawerTab === "campaigns" ? (
                selectedCampaign ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCampaign(null)}
                        className="cursor-pointer font-medium text-accent hover:underline"
                      >
                        ← All campaigns
                      </button>
                      {versions.length >= 2 ? (
                        <button
                          type="button"
                          onClick={() => void handleCompareLatest(selectedCampaign.id, versions)}
                          className="cursor-pointer rounded border border-accent-border bg-accent-tint px-2.5 py-1 font-medium text-foreground"
                        >
                          Compare latest 2
                        </button>
                      ) : null}
                    </div>
                    <p className="font-heading text-sm font-semibold text-foreground">
                      {selectedCampaign.title}
                    </p>
                    <div className="space-y-2">
                      {versions.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-subtle p-3"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">
                              v{v.version_number} · {v.execution_status}
                            </p>
                            <p className="truncate text-muted-text">
                              {formatIsoDateTime(v.created_at)}
                              {v.budget_inr ? ` · ${formatInr(v.budget_inr)}` : ""}
                            </p>
                          </div>
                          {v.version_number ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenVersion(selectedCampaign.id, v.version_number!)}
                              className="cursor-pointer rounded border border-border bg-surface px-2.5 py-1 font-medium text-foreground hover:border-accent-border"
                            >
                              Open
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : campaigns.length === 0 ? (
                  <p className="text-muted-text">
                    No saved campaigns yet. Generate a plan while signed in to save it automatically.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {campaigns.map((camp) => (
                      <div
                        key={camp.id}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-subtle p-3"
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectCampaign(camp)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <p className="truncate font-semibold text-foreground">{camp.title}</p>
                          <p className="text-muted-text">
                            {camp.latest_version_number} version(s) · {camp.status}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${camp.title}`}
                          onClick={() => void handleDeleteCampaign(camp.id)}
                          className="cursor-pointer rounded p-1.5 text-muted-text hover:bg-hover hover:text-destructive-text"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : drawerTab === "history" ? (
                historyItems.length === 0 ? (
                  <p className="text-muted-text">No saved runs yet.</p>
                ) : (
                  <div className="space-y-2">
                    {historyItems.map((run) => (
                      <div
                        key={run.id}
                        className="rounded-[var(--radius-md)] border border-border bg-subtle p-3"
                      >
                        <p className="font-semibold text-foreground">
                          {run.run_type} {run.version_number ? `· v${run.version_number}` : ""}
                        </p>
                        <p className="truncate text-secondary-text">{run.input_preview ?? "Saved run"}</p>
                        <p className="text-muted-text">{formatIsoDateTime(run.created_at)}</p>
                      </div>
                    ))}
                  </div>
                )
              ) : activityItems.length === 0 ? (
                <p className="text-muted-text">No activity yet.</p>
              ) : (
                <div className="space-y-2">
                  {activityItems.map((act) => (
                    <div
                      key={act.id}
                      className="rounded-[var(--radius-md)] border border-border bg-subtle p-2.5"
                    >
                      <p className="font-medium text-foreground">{act.action.replace(/_/g, " ")}</p>
                      <p className="text-muted-text">{formatIsoDateTime(act.created_at)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-border bg-subtle px-2.5 py-1.5 font-medium text-foreground hover:bg-hover"
              >
                <Download className="h-3.5 w-3.5 text-accent" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-border bg-subtle px-2.5 py-1.5 font-medium text-foreground hover:bg-hover hover:text-destructive-text"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  );
}
