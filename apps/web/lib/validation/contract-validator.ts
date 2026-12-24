import Ajv2020, { type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import agentEvidenceSchema from "@/contracts/agent_evidence.schema.json";
import allocationSchema from "@/contracts/allocation.schema.json";
import campaignPlanSchema from "@/contracts/campaign_plan.schema.json";
import campaignRequestSchema from "@/contracts/campaign_request.schema.json";
import creatorSchema from "@/contracts/creator.schema.json";
import errorSchema from "@/contracts/error.schema.json";
import mlPredictionSchema from "@/contracts/ml_prediction.schema.json";
import {
  CREATOR_LIST_RESPONSE_SCHEMA,
  HEALTH_RESPONSE_SCHEMA,
} from "@/lib/validation/local-route-schemas";
import type {
  AllocationResult,
  CampaignPlanRequest,
  CampaignPlanResponse,
  CreatorListResponse,
  CreatorProfile,
  ErrorResponse,
  HealthResponse,
  MLPredictionRequest,
  MLPredictionResponse,
  PlanApproveRequest,
  PlanClarifyRequest,
  PlanRefineRequest,
  ViewsRange,
} from "@/types/contracts";

export interface ValidationOutcome<T> {
  ok: boolean;
  data?: T;
  errors: string[];
}

function createValidatorEngine(): Ajv2020 {
  const ajv = new Ajv2020({
    allErrors: true,
    allowUnionTypes: true,
    strict: false,
  });
  addFormats(ajv);

  // Register all 7 synced upstream schemas first so relative $refs resolve cleanly.
  ajv.addSchema(agentEvidenceSchema);
  ajv.addSchema(allocationSchema);
  ajv.addSchema(campaignPlanSchema);
  ajv.addSchema(campaignRequestSchema);
  ajv.addSchema(creatorSchema);
  ajv.addSchema(errorSchema);
  ajv.addSchema(mlPredictionSchema);

  // Register local companion schemas for routes missing standalone JSON schema files.
  ajv.addSchema(HEALTH_RESPONSE_SCHEMA);
  ajv.addSchema(CREATOR_LIST_RESPONSE_SCHEMA);

  return ajv;
}

const ajv = createValidatorEngine();

function getCompiledValidator(schemaRef: string): ValidateFunction {
  const validator = ajv.getSchema(schemaRef);
  if (!validator) {
    throw new Error(`Contract schema validator not registered: ${schemaRef}`);
  }
  return validator;
}

function formatAjvErrors(validator: ValidateFunction): string[] {
  return (validator.errors ?? []).map((err) => {
    const location = err.instancePath ? err.instancePath : "(root)";
    return `${location}: ${err.message ?? "invalid value"}`;
  });
}

function validateViewsRangeOrder(range: ViewsRange, label: string, errors: string[]): void {
  if (!(range.low <= range.p50 && range.p50 <= range.high)) {
    errors.push(`${label}: expected low <= p50 <= high`);
  }
}

function validateAllocationInvariants(allocation: AllocationResult, errors: string[]): void {
  validateViewsRangeOrder(
    allocation.scenario_views_estimate,
    "allocation.scenario_views_estimate",
    errors,
  );

  let summedCost = 0;
  allocation.allocations.forEach((item, idx) => {
    validateViewsRangeOrder(item.expected_views, `allocation.allocations[${idx}].expected_views`, errors);
    const expectedCost = item.posts_allocated * item.unit_price_inr;
    if (item.total_cost_inr !== expectedCost) {
      errors.push(
        `allocation.allocations[${idx}]: total_cost_inr (${item.total_cost_inr}) != posts_allocated * unit_price_inr (${expectedCost})`,
      );
    }
    summedCost += item.total_cost_inr;
  });

  if (allocation.total_spend_inr !== summedCost) {
    errors.push(
      `allocation.total_spend_inr (${allocation.total_spend_inr}) != sum of total_cost_inr (${summedCost})`,
    );
  }
  if (allocation.unallocated_budget_inr !== allocation.budget_inr - allocation.total_spend_inr) {
    errors.push("allocation.unallocated_budget_inr != budget_inr - total_spend_inr");
  }
}

function runSchemaValidation<T>(
  schemaRef: string,
  payload: unknown,
  invariantCheck?: (typed: T, errors: string[]) => void,
): ValidationOutcome<T> {
  const validator = getCompiledValidator(schemaRef);
  const valid = validator(payload);
  if (!valid) {
    return {
      ok: false,
      errors: formatAjvErrors(validator),
    };
  }

  const typed = payload as T;
  if (invariantCheck) {
    const invariantErrors: string[] = [];
    invariantCheck(typed, invariantErrors);
    if (invariantErrors.length > 0) {
      return {
        ok: false,
        errors: invariantErrors,
      };
    }
  }

  return {
    ok: true,
    data: typed,
    errors: [],
  };
}

export function validateHealthResponse(payload: unknown): ValidationOutcome<HealthResponse> {
  return runSchemaValidation<HealthResponse>(
    "https://campaignos.local/contracts/local/health_response.schema.json",
    payload,
  );
}

export function validateCreatorProfile(payload: unknown): ValidationOutcome<CreatorProfile> {
  return runSchemaValidation<CreatorProfile>(
    "https://campaignos.local/contracts/v1.0.0/creator.schema.json",
    payload,
  );
}

export function validateCreatorListResponse(
  payload: unknown,
): ValidationOutcome<CreatorListResponse> {
  return runSchemaValidation<CreatorListResponse>(
    "https://campaignos.local/contracts/local/creator_list_response.schema.json",
    payload,
    (data, errors) => {
      if (data.total_count !== data.creators.length) {
        errors.push(
          `total_count (${data.total_count}) does not match creators.length (${data.creators.length})`,
        );
      }
    },
  );
}

export function validateCampaignPlanRequest(
  payload: unknown,
): ValidationOutcome<CampaignPlanRequest> {
  return runSchemaValidation<CampaignPlanRequest>(
    "https://campaignos.local/contracts/v1.0.0/campaign_request.schema.json",
    payload,
  );
}

export function validatePlanClarifyRequest(
  payload: unknown,
): ValidationOutcome<PlanClarifyRequest> {
  return runSchemaValidation<PlanClarifyRequest>(
    "https://campaignos.local/contracts/v1.0.0/campaign_request.schema.json#/$defs/PlanClarifyRequest",
    payload,
  );
}

export function validatePlanRefineRequest(payload: unknown): ValidationOutcome<PlanRefineRequest> {
  return runSchemaValidation<PlanRefineRequest>(
    "https://campaignos.local/contracts/v1.0.0/campaign_request.schema.json#/$defs/PlanRefineRequest",
    payload,
  );
}

export function validatePlanApproveRequest(
  payload: unknown,
): ValidationOutcome<PlanApproveRequest> {
  return runSchemaValidation<PlanApproveRequest>(
    "https://campaignos.local/contracts/v1.0.0/campaign_request.schema.json#/$defs/PlanApproveRequest",
    payload,
  );
}

export function validateCampaignPlanResponse(
  payload: unknown,
): ValidationOutcome<CampaignPlanResponse> {
  return runSchemaValidation<CampaignPlanResponse>(
    "https://campaignos.local/contracts/v1.0.0/campaign_plan.schema.json",
    payload,
    (plan, errors) => {
      if (plan.allocation) {
        validateAllocationInvariants(plan.allocation, errors);
      }
    },
  );
}

export function validateMLPredictionRequest(
  payload: unknown,
): ValidationOutcome<MLPredictionRequest> {
  return runSchemaValidation<MLPredictionRequest>(
    "https://campaignos.local/contracts/v1.0.0/ml_prediction.schema.json#/$defs/MLPredictionRequest",
    payload,
  );
}

export function validateMLPredictionResponse(
  payload: unknown,
): ValidationOutcome<MLPredictionResponse> {
  return runSchemaValidation<MLPredictionResponse>(
    "https://campaignos.local/contracts/v1.0.0/ml_prediction.schema.json#/$defs/MLPredictionResponse",
    payload,
    (resp, errors) => {
      resp.predictions.forEach((pred, idx) => {
        if (
          !(
            pred.predicted_views_low <= pred.predicted_views_p50 &&
            pred.predicted_views_p50 <= pred.predicted_views_high
          )
        ) {
          errors.push(`predictions[${idx}]: expected predicted_views_low <= p50 <= high`);
        }
        if (pred.baseline_recent_avg_views === 0 && pred.lift_vs_baseline_pct !== null) {
          errors.push(
            `predictions[${idx}]: lift_vs_baseline_pct must be null when baseline_recent_avg_views == 0`,
          );
        }
      });
    },
  );
}

export function validateErrorResponse(payload: unknown): ValidationOutcome<ErrorResponse> {
  return runSchemaValidation<ErrorResponse>(
    "https://campaignos.local/contracts/v1.0.0/error.schema.json",
    payload,
  );
}
