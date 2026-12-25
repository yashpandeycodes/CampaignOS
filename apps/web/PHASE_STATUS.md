# CampaignOS Frontend — Phase Status (`apps/web/`)

## Current Status: Phase 10 Partially Complete (Mock Lifecycle & Dynamic Provenance Verified; Real ML / Gemini Pending Local Env Setup)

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

### Phase 9 — ML Evaluation & Scientific Rigor Presentation (`apps/web/` Only)
- **Status:** Implemented and verified via `contracts:verify`, `evidence:verify`, `typecheck`, `lint`, `vitest`, `next build`, and independent UX Reviewer audit.
- **Delivered:**
  - `scripts/sync-ml-evidence.mjs` & `package.json` (`evidence:sync`, `evidence:verify`): reproducible allowlisted synchronization & SHA-256 verification of anonymized aggregate evaluation artifacts (`artifacts/ml/evaluation_metrics.json`, `artifacts/ml/backtest_report.json`, `artifacts/ml/model_metadata.json`, `data/processed/split_manifest.json` -> `data/ml-evidence/`) with zero raw datasets, `.cbm` binaries, or local host paths.
  - `types/evaluation.ts` & `lib/validation/evaluation-validator.ts`: Ajv Draft `2020-12` + semantic invariant validator enforcing SHA-256 fingerprint parity, model-version identity parity, non-synthetic reviewed splits (`5,516` unique posts: `3,437` train / `682` validation / `576` calibration / `821` test), strict chronological split non-overlap (`2018-04-22T23:59:59+00:00` derived cutoff), non-negative rates/errors, backtest accounting (`10` posts × `₹1,00,000` = `₹10,00,000`), and local path leakage guards.
  - `lib/evaluation-adapter.ts`: typed adapter mapping validated evaluation metrics (`[0,1]` decimal rates, floating-point views, 4-decimal simulated CPV), documented `CREATOR_ALIGNMENT.md` (`0 / 7` simulated catalog match across `1,969` historical channel IDs at `2018-04-22`), `"LLM baseline evaluation unavailable"` disclosure, absent follower-first backtest baseline disclosure, and active mock runtime vs offline trained-model distinction.
  - `components/evaluation/metric-comparison-bar.tsx`, `components/evaluation/model-evaluation-view.tsx`, `components/evaluation/index.ts`: 6-section decision-supporting evaluation view (`Model & Evaluation Context`, `Historical Baseline & LLM Comparison` with `Overall`/`Warm history`/`Cold start` tabs & `"↓ Lower is better"`, `Prediction Interval Calibration & Cold-Start` with `80%` nominal dashed target marker, `Temporal Validity & Identity Alignment`, `Proxy Budget Allocation Backtest` with explicit simulated flat-pricing disclaimer, and `Methodology Limitations & Provenance`).
  - `lib/hooks/use-campaign-intake.ts`, `components/workspace/decision-context-panel.tsx`, `components/campaign/campaign-intake.tsx`: added in-shell `"Model evaluation"` workspace view & `DecisionContextPanel` shortcut (`"View benchmark & calibration"`) preserving all active campaign state (no campaign, clarification, draft, revised/compare, and approved states) without data loss.
  - `tests/evaluation/model-evaluation.test.tsx`: 8 unit & integration tests verifying artifact invariants, error/null/cohort mismatch handling, scientific honesty disclosures, and state preservation across all navigation modes.
- **Known Limitations:**
  - Backend exposes no HTTP evaluation endpoint (`backend/app/services/evaluation.py` is Python-only); evaluation uses allowlisted static aggregate JSON synchronized from repository artifacts.
  - LLM-only forecasting baseline and follower-first backtest baseline are absent in authoritative artifacts and explicitly shown as unavailable.
  - Live backend remains on `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, `creator_data_source: "simulated"`; offline evaluation covers US Trending YouTube (`USvideos.csv`), with `0 / 7` simulated catalog ID overlap.
  - Built-in browser verification to localhost remains blocked by sandbox origin isolation.

### Phase 10 — Full ML, LLM & Backend Integration (`apps/web/` Only)
- **Status:** Partially complete. Mock ML + Mock LLM + Simulated Creators + OR-Tools runtime verified live end-to-end against `http://localhost:8000`; dynamic provenance, mixed-mode, fallback, WAPE > 100%, and error-recovery behaviors verified via `106` automated tests and UX Reviewer audit; live `Real ML` and `Gemini` runtime tests await Python `catboost`/`pyarrow` dependencies in `.venv` and server-side `CAMPAIGNOS_LLM_API_KEY`.
- **Delivered:**
  - `lib/provenance.ts`: centralized per-layer provenance derivation (`describePlanProvenance`, `isFallbackIdentifier`) separating `trained` ML vs `mock` vs `mock_fallback`, `live` LLM vs `mock` vs `mock_fallback`, and `simulated` vs `real_dataset` creators strictly from `CampaignPlanResponse.metadata`.
  - `lib/formatters.ts` & `components/evaluation/model-evaluation-view.tsx`: added `formatWapeRate` supporting valid non-negative WAPE ratios `> 100%` without capping while preserving `[0, 1]` bounds on empirical coverage; updated `ModelEvaluationView` runtime alerts to handle mixed `live ML + simulated creators` (`0/7` cold-start inference), `live ML + mock LLM`, `activePlanIsMlFallback`, saved historical mock plans under live runtime, and `CREATOR_ALIGNMENT.md` snapshot staleness caveats.
  - `components/workspace/campaign-workspace.tsx`, `plan-approval-dialog.tsx`, `decision-context-panel.tsx`, `decision-overview.tsx`, `campaign-performance-overview.tsx`, `prediction-details-drawer.tsx`: removed coarse hardcoded mock titles on mixed/live/fallback runs, added explicit `Trained`/`Live`/`Mock`/`Mock fallback`/`Simulated` badges, and preserved saved historical provenance when `/health` changes.
  - `lib/specialist-adapter.ts` & `lib/plan-comparison.ts`: preserved `"Trained model + simulated inputs"` on non-mock `trained_model` specialist outputs alongside simulated history, and tracked `llm_is_mock` & fallback transitions in version compatibility caveats.
  - `tests/integration/provenance-and-mixed-modes.test.tsx` & `tests/formatters.test.ts`: tested all mixed runtime modes, fallbacks, historical plan preservation, WAPE > 100%, and `503 UPSTREAM_UNAVAILABLE` error recovery.
- **Blocked Runtime Combinations (Requires User / Local Env Action):**
  - **Real ML (`CAMPAIGNOS_ML_MODE=real`):** Blocked because local `.venv` runs Python 3.15.0 without `catboost`, `pyarrow`, `scikit-learn`, or `scipy`.
  - **Live LLM (`CAMPAIGNOS_LLM_PROVIDER=gemini`):** Requires configuring `CAMPAIGNOS_LLM_API_KEY` locally in `.env` and restarting the backend.
  - **Unmerged Upstream:** `origin/feat/llm-baseline-and-report` (`e1a4e8c`) adds an untracked LLM baseline runner script only; no committed LLM-only evaluation JSON artifact exists yet.

### Next Phase (Pending Approval)
- **Phase 11:** Responsive Layout Polish, Final Hackathon UI Refinement & Live Real-ML/Gemini Verification (once `.venv` ML dependencies and local API credentials are configured).
