# CampaignOS Frontend — Phase Status (`apps/web/`)

## Current Status: Phase 5 Complete (Specialist Agent Evidence, Disagreements, Refinement & Approval Pending Phase 6+)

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
- **Status:** Implemented and updated with targeted scientific accuracy & UI corrections; verified via `contracts:verify`, `typecheck`, `lint`, `vitest` (`68/68`), `next build`, live backend HTTP checks (`plan_1eb4b543edb7`), and UX re-audit.
- **Delivered:**
  - `lib/prediction-adapter.ts`: contract-pure view-model layer (`classifyInterval`, `buildCampaignPredictionViewModel`) preserving `low`/`p50`/`high` verbatim without silent bound reordering, isolating shared chart scaling strictly to allocated-post prediction bounds, extracting `influencer_intel` evidence (`historical_recent_avg_views`, `historical_median_views`, `predicted_cpv_inr`, `sample_size_posts`, `performance_consistency`, `topic_overlap`), separating `N`-post forecasts from 1-post historical baselines, and distinguishing zero-history creators (`sample_size_posts === 0`) from measured zero baselines.
  - `lib/formatters.ts`: added `formatViewsCount`, `formatCompactViews`, `formatObjectiveLabel`, and `formatShortAlias`.
  - `components/workspace/campaign-performance-overview.tsx`: scenario `low` (`views`), `Central scenario (sum of p50)` (`views`), `high` (`views`), `Campaign predicted CPV` (`INR per predicted view`), model/data provenance badges, and uncalibrated campaign interval disclaimer (`is_calibrated_campaign_interval === false`).
  - `components/workspace/creator-prediction-comparison.tsx`: accessible horizontal dot-and-whisker comparison on one consistent zero-based scale (`0..scaleMaxHigh` views) across all plottable rows (without 1-post baseline markers on the chart), separately scoped `Historical avg (1 post, ref.)` (`No historical posts` when `sample_size_posts === 0`), `1st-post predicted CPV` (`INR per predicted view · 1st post only`), categorical `confidence_level` (`Low`/`Medium`/`High`), synchronized row selection, and horizontally aligned `Inspect details` button (`leadingIcon`).
  - `components/workspace/prediction-details-drawer.tsx`: right slide-over drawer (`Escape`, focus trap, focus restoration) presenting contract-backed forecast scope (`views`, `posts`), 1-post baseline/sample-size/consistency, 1st-post CPV (`INR per predicted view`), zero-history notice with preserved raw backend baseline values in `Provenance & technical details`, and metadata.
  - Integrated predictions into `CampaignWorkspace` and `CreatorAllocationTable`, plus Phase 4 visual housekeeping (`formatObjectiveLabel`, `formatShortAlias`, `total_spend_inr` finite guard, and removal of redundant future-phase copy in `SpecialistAgentsSummary`).
- **Known Contract & Verification Limitations:**
  - `CampaignPlanResponse` does not embed `MLPredictionResponse.predictions[]`; therefore per-post `item_id`, `lift_vs_baseline_pct`, `uncertainty_reason`, and `interval_coverage` remain unavailable in plan responses and are documented cleanly rather than calling the internal `/api/v1/ml/predict` debug route.
  - Live backend remains in `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, and `creator_data_source: "simulated"`; `MockLLMClient` explanation copy still reads `"deterministic mock heuristic"`.
  - Sandbox blocks localhost browser navigation (`http://localhost:3099/`); manual visual verification checklist is provided in the completion report.

### Next Phase (Pending Approval)
- **Phase 6:** Detailed specialist agent evidence breakdown, cross-agent disagreement resolution, conversational refinement, budget reduction (`₹10,00,000` -> `₹6,00,000`), plan comparison, and plan approval.
