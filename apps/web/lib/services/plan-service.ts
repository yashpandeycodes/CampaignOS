import type { ApiClient } from "@/lib/api-client";
import { executeContractRequest } from "@/lib/services/service-utils";
import { API_TIMEOUT_MS } from "@/lib/services/timeout-policy";
import {
  validateCampaignPlanRequest,
  validateCampaignPlanResponse,
  validatePlanApproveRequest,
  validatePlanClarifyRequest,
  validatePlanRefineRequest,
} from "@/lib/validation/contract-validator";
import type { ApiRequestOptions, ApiResult } from "@/types/api";
import {
  CONTRACT_SCHEMA_VERSION,
  type CampaignPlanRequest,
  type CampaignPlanResponse,
  type PlanApproveRequest,
  type PlanClarifyRequest,
  type PlanRefineRequest,
} from "@/types/contracts";

function invalidPlanIdResult(): ApiResult<CampaignPlanResponse> {
  return {
    ok: false,
    error: {
      code: "SCHEMA_VALIDATION_ERROR",
      message: "plan_id must not be empty.",
      status: null,
    },
  };
}

export async function createPlan(
  payload: CampaignPlanRequest,
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<CampaignPlanResponse>> {
  const body: CampaignPlanRequest = {
    schema_version: CONTRACT_SCHEMA_VERSION,
    ...payload,
  };

  return executeContractRequest<CampaignPlanRequest, CampaignPlanResponse>({
    path: "/api/v1/plans",
    method: "POST",
    body,
    validateRequest: validateCampaignPlanRequest,
    validateResponse: validateCampaignPlanResponse,
    expectSchemaVersion: true,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.createPlan,
      ...options,
    },
  });
}

export async function getPlan(
  planId: string,
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<CampaignPlanResponse>> {
  const trimmedId = planId.trim();
  if (trimmedId.length === 0) {
    return invalidPlanIdResult();
  }

  return executeContractRequest<never, CampaignPlanResponse>({
    path: `/api/v1/plans/${encodeURIComponent(trimmedId)}`,
    method: "GET",
    validateResponse: validateCampaignPlanResponse,
    expectSchemaVersion: true,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.readOnly,
      ...options,
    },
  });
}

export async function clarifyPlan(
  planId: string,
  payload: PlanClarifyRequest,
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<CampaignPlanResponse>> {
  const trimmedId = planId.trim();
  if (trimmedId.length === 0) {
    return invalidPlanIdResult();
  }

  return executeContractRequest<PlanClarifyRequest, CampaignPlanResponse>({
    path: `/api/v1/plans/${encodeURIComponent(trimmedId)}/clarify`,
    method: "POST",
    body: payload,
    validateRequest: validatePlanClarifyRequest,
    validateResponse: validateCampaignPlanResponse,
    expectSchemaVersion: true,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.clarifyPlan,
      ...options,
    },
  });
}

export async function refinePlan(
  planId: string,
  payload: PlanRefineRequest,
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<CampaignPlanResponse>> {
  const trimmedId = planId.trim();
  if (trimmedId.length === 0) {
    return invalidPlanIdResult();
  }

  return executeContractRequest<PlanRefineRequest, CampaignPlanResponse>({
    path: `/api/v1/plans/${encodeURIComponent(trimmedId)}/refine`,
    method: "POST",
    body: payload,
    validateRequest: validatePlanRefineRequest,
    validateResponse: validateCampaignPlanResponse,
    expectSchemaVersion: true,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.refinePlan,
      ...options,
    },
  });
}

export async function approvePlan(
  planId: string,
  payload: PlanApproveRequest = {},
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<CampaignPlanResponse>> {
  const trimmedId = planId.trim();
  if (trimmedId.length === 0) {
    return invalidPlanIdResult();
  }

  return executeContractRequest<PlanApproveRequest, CampaignPlanResponse>({
    path: `/api/v1/plans/${encodeURIComponent(trimmedId)}/approve`,
    method: "POST",
    body: payload,
    validateRequest: validatePlanApproveRequest,
    validateResponse: validateCampaignPlanResponse,
    expectSchemaVersion: true,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.approvePlan,
      ...options,
    },
  });
}
