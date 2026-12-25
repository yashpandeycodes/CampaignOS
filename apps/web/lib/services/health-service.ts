import type { ApiClient } from "@/lib/api-client";
import { executeContractRequest } from "@/lib/services/service-utils";
import { API_TIMEOUT_MS } from "@/lib/services/timeout-policy";
import { validateHealthResponse } from "@/lib/validation/contract-validator";
import type { ApiRequestOptions, ApiResult } from "@/types/api";
import type { HealthResponse } from "@/types/contracts";

export async function getHealth(
  options?: Omit<ApiRequestOptions, "method" | "body">,
  client?: ApiClient,
): Promise<ApiResult<HealthResponse>> {
  return executeContractRequest<never, HealthResponse>({
    path: "/health",
    method: "GET",
    validateResponse: validateHealthResponse,
    expectSchemaVersion: true,
    client,
    requestOptions: {
      timeoutMs: API_TIMEOUT_MS.health,
      ...options,
    },
  });
}
