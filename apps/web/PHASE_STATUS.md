# CampaignOS Frontend — Phase Status (`apps/web/`)

## Current Status: Phase 6 Complete (Conversational Refinement, Budget Reduction & Approval Pending Phase 7)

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
- **Status:** Implemented and verified via `contracts:verify`, `typecheck`, `lint`, `vitest`, `next build`, live backend HTTP checks, and UX Reviewer audit.
- **Delivered:**
  - `lib/specialist-adapter.ts`: contract-pure specialist adapter (`buildSpecialistAssessmentViewModel`, `formatVerdictMeta`, `formatImpactMeta`, `formatEvidenceItem`, `formatAgentProvenanceSummary`) mapping `AgentRecommendation`, `EvidenceItem`, and `DisagreementRecord` without fabricating disagreements, approval, or time-series charts; preserves multiple recommendations per creator and distinguishes `is_mock: false` over `"simulated"` inputs as `"Deterministic rules · simulated inputs"`.
  - `components/workspace/agent-disagreements-section.tsx`: explicit 4-step conflict sequence (`Specialist positions -> Disagreement -> Resolution & Plan impact`) preserving original specialist recommendations, plus honest `"No agent disagreements were reported for this plan."` empty state.
  - `components/workspace/specialist-overview.tsx`: unified `"Specialist assessment"` overview cards for Trend Scout, Influencer Intel, and Campaign Auditor with returned counts, verdict distribution, confidence labels, honest provenance, and quick matrix filter toggles.
  - `components/workspace/creator-specialist-matrix.tsx`: creator-by-specialist matrix covering selected, skipped, and unlisted creators with filters (`allocation`, `agent`, `verdict`, `disagreementsOnly`), empty-filter reset, synchronized row selection, and responsive `xl` table / stacked card fallback.
  - `components/workspace/specialist-evidence-groups.tsx` & `components/workspace/specialist-evidence-drawer.tsx`: accessible `EvidenceDrawer` inspection grouped by Trend Scout (with insufficient time-series guard), Influencer Intel, and Campaign Auditor (strictly neutral review terminology), secondary technical disclosure, and single-active-drawer coordination with `PredictionDetailsDrawer` (resetting filters and drawers cleanly on `plan_id` changes).
- **Known Verification Limitations:**
  - Live backend (`http://localhost:8000`) operates with `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, and `creator_data_source: "simulated"`, returning `disagreements: []` on the default ₹10 lakh sunscreen brief because Trend Scout time-series buckets are absent (`insufficient_data`).
  - Live browser navigation remains blocked in the sandbox; manual responsive verification instructions are included in the completion report.

### Next Phase (Pending Approval)
- **Phase 7:** Conversational campaign refinement, budget reduction (`₹10,00,000` -> `₹6,00,000`), creator exclusion/pinning updates, plan revision comparison, and plan approval.
