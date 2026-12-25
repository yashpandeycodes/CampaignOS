# CampaignOS Frontend — Phase Status (`apps/web/`)

## Current Status: Phase 8 Complete (ML Evaluation Visualization Pending Phase 9)

### Phase 0A — Read-Only Repository Inspection
- **Status:** Done (approved).

### Phase 0B — Frontend Technical Foundation (`apps/web/` Only)
- **Status:** Done (approved).

### Phase 1 — Premium UI/UX Design System (`apps/web/` Only)
- **Status:** Done (approved).

### Phase 2 — Campaign Goal Intake & Clarification (`apps/web/` Only)
- **Status:** Done (approved).

### Phase 3A — Contract Synchronization & Typed API Integration (`apps/web/` Only)
- **Status:** Done (approved).

### Phase 3B — Live Campaign Intake & Clarification (`apps/web/` Only)
- **Status:** Done (approved & manually verified in browser).

### Phase 4 — Campaign Decision Workspace & Budget Allocation (`apps/web/` Only)
- **Status:** Done (approved & committed).

### Phase 5 — ML Prediction Visualization & Uncertainty Presentation (`apps/web/` Only)
- **Status:** Done (approved & committed).

### Phase 6 — Specialist Agent Evidence & Disagreement Resolution (`apps/web/` Only)
- **Status:** Done (approved & committed).

### Phase 7 — Conversational Campaign Refinement (`apps/web/` Only)
- **Status:** Implemented and verified via pre- and post-implementation live backend regression checks, `contracts:verify`, `typecheck`, `lint`, `vitest`, `next build`, and UX Reviewer audit.
- **Delivered:**
  - `lib/hooks/use-campaign-intake.ts`: wired `refinePlan`, in-session `revisions` history (`Original` ↔ `Current`) with `campaign_id`/`parent_plan_id` validation, mutually exclusive `stagedConstraints` (`Keep`/`Exclude`), inline `refinementClarification` (`clarifyPlan`), `refinementActivities` session log, duplicate-submit & stale-response guards, no-auto-retry, and approved-plan read-only lock.
  - `components/workspace/plan-revision-strip.tsx`: segmented revision switcher (`v1 · Original` → `v2 · Current`) with historical read-only guard and `"Return to latest"`.
  - `components/workspace/refinement-composer.tsx`: integrated `"Refine your campaign"` composer with editable quick suggestions, staged constraint tray, `Enter` newline / `Ctrl/Cmd + Enter` submit, whitespace validation, inline backend clarification prompt, error recovery preserving input/draft, collapsible session activity log, and approved lock.
  - `components/workspace/creator-allocation-table.tsx` & `components/workspace/creator-specialist-matrix.tsx`: added non-optimistic `"Keep in next plan"` and `"Exclude from next plan"` staging buttons on allocated, skipped, and evidence matrix creators (disabled when approved or viewing historical revisions).
  - `components/workspace/decision-context-panel.tsx`, `components/workspace/campaign-workspace.tsx`, `components/campaign/campaign-intake.tsx`: connected refinement lifecycle, `#refine-section` anchor, and session refinement activity summary.
- **Known Limitations (At Phase 7 Completion):**
  - Live backend remains on `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, `creator_data_source: "simulated"`.
  - Backend `q_unknown_creator` answer handling was subsequently resolved by Member 2 and verified in Phase 8 pre-implementation checks.
  - Live browser pane navigation remains blocked inside sandbox; manual verification instructions included.

### Phase 8 — Budget Reduction Comparison, Plan Version Inspection & Explicit Approval (`apps/web/` Only)
- **Status:** Implemented and verified via live backend regression/approval checks, `contracts:verify`, `typecheck`, `lint`, `vitest`, `next build`, and independent UX Reviewer audit (with all Must-fix and Should-fix audit items resolved).
- **Delivered:**
  - `lib/formatters.ts`: added `formatIsoDateTime`, `formatSignedInrDelta`, `formatSignedViewsDelta`, and `formatSignedPercentDelta` (preserving null/`0`-denominator `Unavailable` honesty).
  - `lib/creator-colors.ts` & `components/workspace/budget-allocation-bar.tsx`: deterministic `creator_id`-indexed palette (`getCreatorColorClass`) shared cleanly across single-plan and comparison views.
  - `lib/plan-comparison.ts`: contract-strict comparison engine (`getComparableRevisions`, `safePercentDelta`, `buildNumericDelta`, `buildPlanComparison`) comparing eligible `draft`/`approved` same-campaign revisions, tracking indirect clarification lineage (`intermediateParentMap`), classifying creator deltas strictly by `total_cost_inr`/`posts_allocated` (not budget share `%`), preserving `null` CPV when scenario views `p50 <= 0`, flagging provenance/cutoff drift, and tracking constraint/specialist/disagreement deltas.
  - `components/workspace/plan-comparison-view.tsx`: responsive decision-first version comparison (`<h1>` landmark in compare mode, version `<Select>`s + swap, trade-off summary, budget/spend/unallocated/posts/scenario `low`/`p50`/`high`/CPV deltas, dual stacked distribution bars with `Scaled by budget (₹)` vs `Normalized share (100%)` toggle, anonymized creator allocation delta table + `<xl` cards with `"Forecast"`/`"Evidence"` actions, uncalibrated interval notice, compatibility warnings, and `"Return to current plan"`).
  - `components/workspace/plan-approval-dialog.tsx`: explicit confirmation `Dialog` (`"Approve this campaign plan?"`, `Cancel` initially focused, `Confirm approval`, no unpersisted `approved_by`/`approval_note` fields, mock/simulated & specialist-review & unsubmitted-refinement disclosures, blind-retry lock + `"Check saved status"` recovery on uncertain transport errors).
  - `lib/hooks/use-campaign-intake.ts`, `components/workspace/plan-revision-strip.tsx`, `components/workspace/decision-overview.tsx`, `components/workspace/campaign-workspace.tsx`, `components/campaign/campaign-intake.tsx`: connected `"Compare versions"`, `"Approve plan"`, same-`plan_id` in-place approval via `{}` (`approvePlan`), uncertain-error `getPlan` status recovery (`isCheckingApprovalStatus`), `"Campaign plan approved"` read-only state (preserving mock provenance, version comparison, and inspection drawers), and cross-mutation guards.
  - `tests/workspace/comparison-and-approval.test.tsx` & `tests/formatters.test.ts`: comprehensive unit + integration tests for Phase 8 comparison, cancellation, double-submit protection, infeasible/null-allocation blocks, uncertain timeout recovery, and approved read-only locking.
- **Known Limitations:**
  - Live backend remains on `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, `creator_data_source: "simulated"`.
  - Built-in automated browser preview to `http://localhost:3099` / `http://localhost:8000` is blocked by sandbox origin rules; manual desktop/mobile browser walkthrough recommended before final demo.

### Next Phase (Pending Approval)
- **Phase 9:** ML evaluation results visualization & final hackathon end-to-end polish (subject to Member 1 / Member 2 exposed evaluation artifacts and API contracts).
