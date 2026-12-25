# CampaignOS Frontend — Phase Status (`apps/web/`)

## Current Status: Final Integration Patch — LLM Baseline Evidence Synchronization Complete (Ready for Final Merge Review)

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

### Phase 10B — Post-Merge Integration Corrections (`apps/web/` Only)
- **Status:** Implemented and verified against live `Real ML (catboost_quantile_log1p v1.0.0) + Mock LLM + OR-Tools + Simulated Creators` on `http://localhost:8000` (`contracts:verify`, `evidence:verify`, `typecheck`, `lint`, `vitest`, `next build`, and UX Reviewer audit).
- **Delivered:**
  - **Task 1 (Empty-allocation approval safeguard):** Enforced `allocations.length > 0 && total_spend_inr > 0` in `CampaignWorkspace` (`canApprovePlan`), `PlanApprovalDialog` (`isDraftEligible`), and `useCampaignIntake` (`approveCurrentPlan`). Added explicit empty-allocation alerts preserving `optimizer_status` (`optimal`), auto-expanded skipped reasons on empty allocations (`CreatorAllocationTable`), suppressed empty `CampaignPerformanceOverview` CPV/metrics, and kept refinement unlocked (`Cut budget to INR 100` → `Cut budget to 6 lakh`).
  - **Task 2 (Missing engagement predictions & objective clarity):** Updated `specialist-adapter.ts` (`predicted_engagement_rate` and `"null"` sentinel handling), `prediction-adapter.ts` (`goal_objective`, `objective_used`, `all_engagement_predictions_missing`), `DecisionOverview` (separate `Goal objective` + `Optimizer` badges and limitation notice), and `PredictionDetailsDrawer` (`Unavailable` for `null`, `0.0%` preserved for numeric `0`).
  - **Task 3 (Real cold-start creator provenance):** Separated simulated `CreatorProfile.history_summary` (`catalog_sample_size_posts`, `catalog_recent_avg_views`) from ML inference history (`sample_size_posts`) in `prediction-adapter.ts` and `PredictionDetailsDrawer`; added honest cold-start disclosures in `CampaignPerformanceOverview` and `CreatorPredictionComparison` for `0/7` catalog ID match; aligned `low` confidence review badge styling in `CreatorSpecialistMatrix`.
  - **Task 4 & 5 (Mixed-runtime attribution & LLM fallback recovery):** Refined `describePlanProvenance` mixed-fallback titles, attributed `DecisionOverview` headlines/`"Why this plan"` and `PlanComparisonView` rationale cards cleanly to `llm_provider`/`llmBadgeLabel` vs `ml_model_name`/`mlBadgeLabel` without modifying backend text, recorded `llmProvider`/`llmIsMock` fallback badges in `RefinementActivityItem`/`RefinementComposer`, and verified merged `GroundedLLMClient` `_base_provider_name`/`_base_is_mock` recovery behavior.
  - **Task 6 & 7 (Evaluation artifacts & Gemini readiness):** Re-verified `evidence:verify` (4/4 artifacts), WAPE `> 100%` support, absent LLM baseline / follower-first backtest disclosures, and documented Gemini env readiness (`CAMPAIGNOS_LLM_PROVIDER=gemini`, `CAMPAIGNOS_LLM_MODEL=gemini-3.1-flash-lite`, `CAMPAIGNOS_LLM_ALLOW_MOCK_FALLBACK=false`).
  - **Tests:** Added `tests/integration/post-merge-fixes.test.tsx` (5 tests covering Tasks 1–5) bringing total suite to `111` tests across `20` files.
- **Pending Verification (User Action Needed for API Key):**
  - **Live Gemini (`Mock ML + Live Gemini` and `Real ML + Live Gemini`):** Requires user setting local `CAMPAIGNOS_LLM_API_KEY` in `.env` and restarting the backend.

### Phase 10C — Live Gemini Integration & Frontend Timeout Corrections (`apps/web/` Only)
- **Status:** Frontend implementation & automated verification complete (`7f94c01` merged `5bc391d`). Live Gemini lifecycle execution remains pending user restart with local `CAMPAIGNOS_LLM_API_KEY`.
- **Delivered:**
  - `lib/services/timeout-policy.ts` + `lib/services/{health,creator,plan}-service.ts`: centralized finite operation timeouts (`health: 5_000ms`, `readOnly: 15_000ms`, `approvePlan: 15_000ms`, `createPlan: 95_000ms`, `clarifyPlan: 135_000ms`, `refinePlan: 135_000ms`) aligned to `gemini_client.py` (`20s × 2 + 0.5s = 40.5s` per call) and `planner.py` (`create_plan` 2 LLM calls; `clarify_plan`/`refine_plan` up to 3 LLM calls) with zero frontend auto-retries.
  - `lib/api-client.ts`: added non-positive / non-finite `timeoutMs` fallback guards preserving `15_000ms` default.
  - `lib/hooks/use-campaign-intake.ts`: enhanced `formatApiErrorForUser` to safely surface allowlisted `UPSTREAM_UNAVAILABLE` (`invalid_fields`, `error_type`, `provider`, `model`) and `VALIDATION_ERROR` (`field`) diagnostics while stripping URLs/stack traces/keys and distinguishing client timeouts from server errors; added `cancelPlanRequest` and `cancelRefinementRequest` preserving inputs, staged constraints, and prior drafts with server-continuation honesty; fixed `ABORTED` handling across plan, clarification, refinement, and saved-plan verification.
  - `components/campaign/{brief-composer,clarification-panel,campaign-intake}.tsx` & `components/workspace/{campaign-workspace,refinement-composer}.tsx`: added `aria-busy`, honest slow-request latency notices without fake progress percentages, accessible `"Cancel request"` controls with focus restoration, and `requestId` rendering on inline refinement-clarification errors.
  - `tests/integration/timeouts-and-gemini-errors.test.tsx`: added deterministic fake-timer & UI recovery tests covering timeout policy, slow 45s–95s completions, timeout recovery, cancellation + stale-response rejection, duplicate-submit prevention, and sanitized error diagnostics.
- **Pending Verification:**
  - Manual live Gemini lifecycle walkthrough (`Real ML + Live Gemini`, with `CAMPAIGNOS_LLM_ALLOW_MOCK_FALLBACK=false`) once the user starts both servers.

### Phase 11 — Responsive Design, Premium UI/UX Polish, Accessibility & Hackathon Demo Readiness (`apps/web/` Only)
- **Status:** Frontend implementation, automated verification (`contracts:verify`, `evidence:verify`, `typecheck`, `lint`, `vitest`, `next build`), and independent final UX Reviewer audit complete (with all Must-fix & Should-fix items resolved). Real-browser multi-viewport testing (`320px`–`1920px`) remains pending user manual run (no headless Chromium/Playwright binary available in sandbox).
- **Delivered:**
  - **Responsive Breakpoints (`320px`–`1920px`):** Widened `AppShell`/`WorkspaceHeader` to `max-w-[1440px]`; made `WorkspaceHeader` static on `<md` with wrapping overflow-safe `max-w-full min-w-0` actions and scrollable view tabs; compacted mobile `BackendStatus` (`sm:hidden` `"Connected"` while retaining full `"Connected · ..."` + schema/engine provenance in the DOM for screen readers); updated KPI/prediction/allocation/specialist/comparison/evaluation grids (`1 col` @ `320px` → `2 col` @ `390px`/tablet → `3–4 col` @ `xl+`) and `<xl` stacked card layouts (`CreatorAllocationTable`, `CreatorSpecialistMatrix`, `PlanComparisonView`).
  - **Creator Palette & Non-Color Differentiation:** Expanded `CREATOR_PALETTE_CLASSES` in `lib/creator-colors.ts` from 6 to 8 distinct hues resolving the `cr_001`/`cr_007` collision and added `getCreatorPatternStyle` pattern overlays applied across `BudgetAllocationBar`, `CreatorPredictionComparison`, `CreatorAllocationTable`, and `PlanComparisonView`.
  - **Scientific Contrast & Chart Repairs:** Fixed `bg-control-border` → `bg-border-control` and strengthened whisker contrast on `CreatorPredictionComparison`; strengthened non-text contrast in `MetricComparisonGroup`, `CoverageCalibrationChart`, and `ModelEvaluationView` chronological split bars (adding an inline partition legend and concise `"Key evaluation takeaways"` summary).
  - **Information Architecture & Decision Flow:** Reordered `CampaignWorkspace` so `RefinementComposer` sits cleanly below `BudgetSummary`, `CampaignPerformanceOverview`, `CreatorPredictionComparison`, `CreatorAllocationTable`, `AgentDisagreementsSection`, `SpecialistOverview`, and `CreatorSpecialistMatrix`, added `#decision-context` mobile anchor + `lg:sticky` jump nav, deduplicated redundant snake_case echoes in `DecisionContextPanel`, and clarified `"Central scenario (sum of p50)"` subcopy without altering contracts or scientific disclosures.
  - **WCAG 2.2 AA & Overlay Hardening:** Added global `prefers-reduced-motion` safeguards in `app/globals.css`; upgraded inline chips/links/disclosures to `>= 24px` (`min-h-6`/`min-h-7`/`min-h-8`); added `<caption className="sr-only">` across all data tables; fixed `EmptyState`/`ErrorState` heading hierarchy (`headingAs`); converted `Drawer` from `<aside role="dialog">` to `<div role="dialog">`; added `inert`/sibling isolation, detached-trigger `#main-content` focus fallback, and Escape-over-Tooltip isolation in `use-overlay-behavior.ts` + `tooltip.tsx`.
  - **Tests:** Added `tests/workspace/responsive-and-accessibility.test.tsx` (7 tests) verifying 8-hue zero-collision creator mapping, heading hierarchy, screen-reader header status, Tooltip Escape isolation, Drawer dialog + detached-trigger focus fallback, whisker `bg-border-control` rendering, and workspace section ordering.
- **Pending Verification (User Action Needed):**
  - Real-browser visual responsive check across `320px`, `375px`, `390px`, `430px`, `768px`, `1024px`, `1280px`, `1440px`, and `1920px` viewports alongside live backend/Gemini walkthrough.

### Final Integration Patch — LLM Baseline Evidence Synchronization (`apps/web/` Only)
- **Status:** Complete and verified (`contracts:verify`, `evidence:verify`, `typecheck`, `lint`, `vitest`, `next build`), synchronized with latest `origin/main` merge (`4f1aeda` / HEAD `a683a48`).
- **Delivered:**
  - `scripts/sync-ml-evidence.mjs` & `data/ml-evidence/llm_baseline_results.json`: extended allowlisted evidence sync and `--check` (including JSON validity + extra-file checks) from 4 to **5 artifacts** by incorporating `reports/llm_baseline_results.json` unchanged.
  - `types/evaluation.ts`, `lib/validation/evaluation-validator.ts`, & `lib/evaluation-adapter.ts`: added schema and semantic validation for `llm_baseline_results.json` (`dataset_fingerprint` parity with `evaluation_metrics.json`, `split === "test"`, `total_test_rows === 821`, `requested_rows <= total_test_rows`, `evaluated_rows + failed_rows === requested_rows` -> `82 + 18 === 100`, matching `n_rows === 82` across all three same-subset metrics, `creator_names_sent === false`, cutoff-safe feature parity with `model_metadata.json`, non-negative finite errors, exact WAPE ratios `0.704055` / `0.723821` / `0.709743` converted cleanly to percentages, and local path leakage guards).
  - `components/evaluation/model-evaluation-view.tsx`: replaced the outdated `"LLM baseline evaluation unavailable"` block with a dedicated standalone `"LLM-only forecasting benchmark"` panel separated strictly from the `n = 821` CatBoost panel. Surfaces scope (`gemini-3.1-flash-lite`, `deterministic_evenly_spaced`), completion rate (`82 / 100 = 82%`, explicitly distinguished from accuracy), `18` failed/excluded row caveat & selection bias notice, `creator_names_sent: false` privacy & 6 pre-publication feature chips, verbatim artifact disclaimer, paired `n = 82` comparison against same-subset recent mean/median only (never ranking against `n = 821` CatBoost), dynamic methodology limitation text, provenance audit entry, and graceful `missing`/`invalid` fallback states.
  - `tests/evaluation/model-evaluation.test.tsx`: added/updated tests verifying 5-artifact validation, invalid count/cohort/metric/privacy rejection, exact WAPE percentages (`70.4055%`, `72.3821%`, `70.9743%`), same-subset comparisons without CatBoost-vs-Gemini cross-ranking, partial-sample caveats, missing/malformed handling, and upstream parity.
- **Remaining Upstream & Manual Verification Notes:**
  - `reports/DEMO_AND_PRIVACY_CHECKLIST.md` (`reports/`, Member 4 ownership) still has `[ ] Baseline 2 (LLM guessing from same features)` unchecked despite `reports/llm_baseline_results.json` and `reports/FINAL_REPORT.md` containing the benchmark; `scripts/run_llm_baseline.py` also reflects an older output shape than the richer committed `reports/llm_baseline_results.json` (left untouched due to strict `apps/web/` ownership).
  - Real-browser visual inspection remains pending user manual verification outside sandbox.
