# CampaignOS Frontend — Phase Status (`apps/web/`)

## Current Status: Phase 4 Complete (ML Prediction Visualization & Uncertainty Presentation Pending Phase 5)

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
- **Status:** Implemented and verified via automated checks (`contracts:verify`, `typecheck`, `lint`, `vitest`, `next build`) and live backend HTTP checks.
- **Delivered:**
  - Replaced temporary `PlanReady` screen with the full modular `CampaignWorkspace` (`components/workspace/*`):
    - `DecisionOverview`: interpreted goal, objective/topic/avoid chips, `plan_id`, `parent_plan_id` (when present), `as_of_date`, `"Verify saved plan"` (`getPlan`), `why_this_plan`, and `what_could_prove_it_wrong`.
    - `BudgetSummary` & `BudgetAllocationBar`: 4-tile summary (`budget_inr`, `total_spend_inr`, `unallocated_budget_inr`, selected creator count) + pure-CSS horizontal stacked bar with interactive legend, unallocated diagonal-hatch segment, and safe handling for `budget_inr <= 0`, empty allocations, and 100% unallocated budgets.
    - `CreatorAllocationTable`: desktop comparison table (`scope="col"`) + mobile comparison cards, optional `listCreators()` enrichment (`platform`, `primary_topics`) preserving `display_alias` + `creator_id` privacy, `price_is_simulated` badge, empty state, and collapsible `skipped_candidates` disclosure.
    - `DecisionContextPanel`: collapsible `ContextPanel` displaying submitted brief, interpreted parameters, `optimizer_status`, `objective_used`, `tradeoffs`, model/data provenance, and draft limitations notice.
    - `SpecialistAgentsSummary`: unobtrusive 3-card foundation for Trend Scout, Influencer Intel, and Campaign Auditor preserving `is_mock` and backend summary counts without inventing scores or disagreements.
  - Added header `Brief | Current plan` navigation and `New campaign` action in `CampaignIntake` while preserving Phase 3B intake, clarification, and `getPlan` retrieval.
- **Verification Limitations:**
  - Live backend continues operating with `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, and `creator_data_source: "simulated"`.
  - Live browser pane navigation to `http://localhost:3099/` remains blocked inside the sandbox due to localhost isolation; manual verification instructions are provided in the completion report.

### Next Phase (Pending Approval)
- **Phase 5:** ML prediction visualization (`low` / `p50` / `high` interval ranges, baseline comparison, `confidence_level` & `uncertainty_reason`) and detailed specialist agent evidence / disagreement inspection.
