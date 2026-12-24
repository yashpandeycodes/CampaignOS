/**
 * Contract-aligned TypeScript types for CampaignOS v1.0.0.
 *
 * Authoritative sources (read-only upstream):
 * - contracts/v1_README.md
 * - contracts/agent_evidence.schema.json
 * - contracts/allocation.schema.json
 * - contracts/campaign_plan.schema.json
 * - contracts/campaign_request.schema.json
 * - contracts/creator.schema.json
 * - contracts/error.schema.json
 * - contracts/ml_prediction.schema.json
 * - backend/app/schemas/plan.py (HealthResponse)
 * - backend/app/schemas/creator.py (CreatorListResponse)
 *
 * Synced schema copies live in apps/web/contracts/*.schema.json and are verified
 * via `npm run contracts:verify`. Do not invent fields or rename snake_case keys.
 */

export const CONTRACT_SCHEMA_VERSION = "1.0.0" as const;

export type SchemaVersion = typeof CONTRACT_SCHEMA_VERSION;

export type DataSource =
  | "real_dataset"
  | "trained_model"
  | "user_input"
  | "simulated"
  | "mock_stub";

export type AgentName = "trend_scout" | "influencer_intel" | "campaign_auditor";

export type Verdict = "back" | "caution" | "skip" | "needs_review";

export type Platform = "youtube" | "instagram" | "other";

export type ConfidenceLevel = "low" | "medium" | "high";

export type ObjectiveType = "views" | "engagement" | "balanced";

export type PlanStatus = "needs_clarification" | "draft" | "approved";

export type BackendErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "INFEASIBLE_BUDGET"
  | "INVALID_STATE"
  | "UPSTREAM_UNAVAILABLE"
  | "INTERNAL_ERROR";

// --- Health (backend/app/schemas/plan.py; missing standalone .schema.json in contracts/) ---

export interface HealthResponse {
  status: "ok";
  schema_version: SchemaVersion;
  ml_mode: "mock" | "live";
  llm_mode: "mock" | "live";
  optimizer_mode: "mock_heuristic" | "ortools";
  creator_data_source: "simulated" | "real_dataset";
}

// --- Creators (contracts/creator.schema.json & backend/app/schemas/creator.py) ---

export interface PostRecord {
  post_id: string;
  published_at: string;
  topic_tags: string[];
  format?: string | null;
  views: number;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  engagement_rate?: number | null;
  data_source: DataSource;
}

export interface HistorySummary {
  post_count: number;
  date_start: string;
  date_end: string;
  median_views: number;
  avg_views_recent_k: number;
  recent_k_used: number;
  median_engagement_rate: number;
}

export interface CreatorProfile {
  creator_id: string;
  display_alias: string;
  platform: Platform;
  primary_topics: string[];
  follower_count?: number | null;
  follower_count_is_post_hoc: boolean;
  price_per_post_inr: number;
  price_is_simulated: boolean;
  data_source: DataSource;
  history_summary: HistorySummary;
  recent_posts?: PostRecord[];
}

export interface CreatorListResponse {
  creators: CreatorProfile[];
  total_count: number;
  contains_simulated_data: boolean;
}

// --- Requests (contracts/campaign_request.schema.json) ---

export interface BrandContext {
  brand_name?: string | null;
  industry?: string | null;
  target_audience?: string | null;
  topics_prefer?: string[];
  topics_avoid?: string[];
}

export interface PlanConstraints {
  max_creators?: number | null;
  max_posts_per_creator?: number | null;
  min_confidence?: ConfidenceLevel | null;
  excluded_creator_ids?: string[];
  pinned_creator_ids?: string[];
  max_share_per_creator?: number | null;
}

export interface ClarificationAnswer {
  question_id: string;
  answer: string;
}

export interface RequestMetadata {
  session_id?: string | null;
  client_turn?: number | null;
}

export interface CampaignPlanRequest {
  schema_version?: SchemaVersion;
  campaign_id?: string | null;
  goal_text?: string | null;
  budget_inr?: number | null;
  as_of_date?: string | null;
  objective?: ObjectiveType | null;
  brand_context?: BrandContext | null;
  constraints?: PlanConstraints | null;
  clarification_answers?: ClarificationAnswer[];
  request_metadata?: RequestMetadata | null;
}

export interface PlanClarifyRequest {
  goal_text?: string | null;
  budget_inr?: number | null;
  answers?: ClarificationAnswer[];
}

export interface ParsedRefinementOverrides {
  budget_inr?: number | null;
  excluded_creator_ids?: string[];
  pinned_creator_ids?: string[];
  ask_about_creator_id?: string | null;
  max_posts_per_creator?: number | null;
  max_creators?: number | null;
}

export interface PlanRefineRequest {
  instruction_text: string;
  parsed_overrides?: ParsedRefinementOverrides | null;
}

export interface PlanApproveRequest {
  approved_by?: string | null;
  approval_note?: string | null;
}

// --- Allocation (contracts/allocation.schema.json) ---

export interface ViewsRange {
  low: number;
  p50: number;
  high: number;
}

export interface ScenarioViewsEstimate extends ViewsRange {
  is_calibrated_campaign_interval: false;
  note: string;
}

export interface AllocationItem {
  creator_id: string;
  display_alias: string;
  posts_allocated: number;
  unit_price_inr: number;
  total_cost_inr: number;
  price_is_simulated: boolean;
  expected_views: ViewsRange;
  expected_engagement_rate?: number | null;
  share_of_budget_pct: number;
  selection_reason: string;
}

export interface SkippedCandidate {
  creator_id: string;
  display_alias: string;
  reason: string;
}

export interface AllocationResult {
  optimizer_status: "optimal" | "feasible" | "infeasible" | "mock_heuristic";
  objective_used: string;
  budget_inr: number;
  total_spend_inr: number;
  unallocated_budget_inr: number;
  scenario_views_estimate: ScenarioViewsEstimate;
  expected_cpv_inr?: number | null;
  allocations: AllocationItem[];
  skipped_candidates: SkippedCandidate[];
  tradeoffs: string[];
}

// --- Agent Evidence & Disagreements (contracts/agent_evidence.schema.json) ---

export interface EvidenceItem {
  metric_name: string;
  value: number | string | boolean;
  unit?: string | null;
  source: DataSource;
  note?: string | null;
}

export interface AgentRecommendation {
  creator_id: string;
  agent: AgentName;
  verdict: Verdict;
  score?: number | null;
  confidence_level: ConfidenceLevel;
  summary: string;
  evidence: EvidenceItem[];
  is_mock: boolean;
}

export interface DisagreementRecord {
  creator_id: string;
  agents_involved: AgentName[];
  description: string;
  resolution: string;
  impact_on_plan: "reduced_allocation" | "excluded" | "kept_with_warning";
}

// --- Campaign Plan Response (contracts/campaign_plan.schema.json) ---

export interface InterpretedGoal {
  summary: string;
  inferred_topics: string[];
  target_audience: string | null;
  avoided_topics: string[];
  objective: ObjectiveType;
}

export interface ClarifyingQuestion {
  question_id: string;
  field_target: "goal_text" | "budget_inr" | "constraint" | "other";
  question: string;
  why_it_matters: string;
  options?: string[];
}

export interface PlanExplanation {
  headline: string;
  why_this_plan: string[];
  what_could_prove_it_wrong: string[];
  simulated_data_notice: string;
}

export interface PlanMetadata {
  ml_model_name: string;
  ml_model_version: string;
  ml_is_mock: boolean;
  llm_provider: string;
  llm_is_mock: boolean;
  data_contains_simulated_fields: boolean;
}

export interface CampaignPlanResponse {
  schema_version: SchemaVersion;
  plan_id: string;
  campaign_id: string;
  parent_plan_id?: string | null;
  status: PlanStatus;
  created_at: string;
  approved_at?: string | null;
  as_of_date: string;
  interpreted_goal?: InterpretedGoal | null;
  clarifying_questions: ClarifyingQuestion[];
  allocation?: AllocationResult | null;
  agent_recommendations: AgentRecommendation[];
  disagreements: DisagreementRecord[];
  plan_explanation?: PlanExplanation | null;
  metadata: PlanMetadata;
}

// --- ML Prediction (contracts/ml_prediction.schema.json) ---

export interface PredictionInputItem {
  item_id: string;
  creator_id: string;
  topic_tags?: string[];
  content_format?: string | null;
  post_index?: number | null;
}

export interface MLPredictionRequest {
  schema_version?: SchemaVersion;
  as_of_date: string;
  target_metric?: "views";
  interval_coverage?: number;
  items: PredictionInputItem[];
}

export interface CreatorPrediction {
  item_id: string;
  creator_id: string;
  predicted_views_low: number;
  predicted_views_p50: number;
  predicted_views_high: number;
  predicted_engagement_rate?: number | null;
  baseline_recent_avg_views: number;
  lift_vs_baseline_pct: number | null;
  confidence_level: ConfidenceLevel;
  sample_size_posts: number;
  uncertainty_reason?: string | null;
  key_drivers?: string[];
  data_source: "trained_model" | "mock_stub";
}

export interface MLPredictionResponse {
  schema_version: SchemaVersion;
  model_name: string;
  model_version: string;
  is_mock: boolean;
  interval_coverage: number;
  predictions: CreatorPrediction[];
}

// --- Errors (contracts/error.schema.json) ---

export type ErrorDetail = Record<string, unknown>;

export interface ErrorBody {
  code: BackendErrorCode;
  message: string;
  request_id: string;
  details: ErrorDetail[];
}

export interface ErrorResponse {
  error: ErrorBody;
}
