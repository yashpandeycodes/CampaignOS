import type { ApiClient } from "@/lib/api-client";
import { executeContractRequest } from "@/lib/services/service-utils";
import { API_TIMEOUT_MS } from "@/lib/services/timeout-policy";
import {
  validateCreatorListResponse,
  validateCreatorProfile,
} from "@/lib/validation/contract-validator";
import type { ApiRequestOptions, ApiResult } from "@/types/api";
import type { CreatorListResponse, CreatorProfile, Platform } from "@/types/contracts";

export interface ListCreatorsFilters {
  topic?: string;
  platform?: Platform;
}

export async function listCreators(
  filters?: ListCreatorsFilters,
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<CreatorListResponse>> {
  const params = new URLSearchParams();
  if (filters?.topic && filters.topic.trim().length > 0) {
    params.set("topic", filters.topic.trim());
  }
  if (filters?.platform) {
    params.set("platform", filters.platform);
  }
  const query = params.toString();
  const path = query.length > 0 ? `/api/v1/creators?${query}` : "/api/v1/creators";

  return executeContractRequest<never, CreatorListResponse>({
    path,
    method: "GET",
    validateResponse: validateCreatorListResponse,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.readOnly,
      ...options,
    },
  });
}

export async function getCreator(
  creatorId: string,
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<CreatorProfile>> {
  const trimmedId = creatorId.trim();
  if (trimmedId.length === 0) {
    return {
      ok: false,
      error: {
        code: "SCHEMA_VALIDATION_ERROR",
        message: "creator_id must not be empty.",
        status: null,
      },
    };
  }

  return executeContractRequest<never, CreatorProfile>({
    path: `/api/v1/creators/${encodeURIComponent(trimmedId)}`,
    method: "GET",
    validateResponse: validateCreatorProfile,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.readOnly,
      ...options,
    },
  });
}
