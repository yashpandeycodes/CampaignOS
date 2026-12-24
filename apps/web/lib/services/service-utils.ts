import { apiClient, type ApiClient } from "@/lib/api-client";
import type { ValidationOutcome } from "@/lib/validation/contract-validator";
import type { ApiRequestOptions, ApiResult } from "@/types/api";
import { CONTRACT_SCHEMA_VERSION } from "@/types/contracts";

export interface ServiceCallConfig<TReq, TRes> {
  path: string;
  method?: ApiRequestOptions["method"];
  body?: TReq;
  validateRequest?: (payload: unknown) => ValidationOutcome<TReq>;
  validateResponse: (payload: unknown) => ValidationOutcome<TRes>;
  expectSchemaVersion?: boolean;
  client?: ApiClient;
  requestOptions?: Omit<ApiRequestOptions, "method" | "body">;
}

function hasVersionMismatch(payload: unknown): string | null {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "schema_version" in payload &&
    typeof (payload as { schema_version: unknown }).schema_version === "string"
  ) {
    const version = (payload as { schema_version: string }).schema_version;
    if (version !== CONTRACT_SCHEMA_VERSION) {
      return version;
    }
  }
  return null;
}

export async function executeContractRequest<TReq, TRes>({
  path,
  method = "GET",
  body,
  validateRequest,
  validateResponse,
  expectSchemaVersion = false,
  client = apiClient,
  requestOptions,
}: ServiceCallConfig<TReq, TRes>): Promise<ApiResult<TRes>> {
  if (body !== undefined && validateRequest) {
    const requestCheck = validateRequest(body);
    if (!requestCheck.ok) {
      return {
        ok: false,
        error: {
          code: "SCHEMA_VALIDATION_ERROR",
          message: "Outgoing request failed contract validation.",
          status: null,
          details: requestCheck.errors,
        },
      };
    }
  }

  const rawResult = await client.request<unknown>(path, {
    ...requestOptions,
    method,
    body,
  });

  if (!rawResult.ok) {
    return rawResult;
  }

  if (expectSchemaVersion) {
    const badVersion = hasVersionMismatch(rawResult.data);
    if (badVersion !== null) {
      return {
        ok: false,
        error: {
          code: "UNSUPPORTED_SCHEMA_VERSION",
          message: `Unsupported contract schema_version '${badVersion}'; expected '${CONTRACT_SCHEMA_VERSION}'.`,
          status: rawResult.status,
        },
      };
    }
  }

  const responseCheck = validateResponse(rawResult.data);
  if (!responseCheck.ok || !responseCheck.data) {
    return {
      ok: false,
      error: {
        code: "SCHEMA_VALIDATION_ERROR",
        message: "Backend response failed contract schema validation.",
        status: rawResult.status,
        details: responseCheck.errors,
      },
    };
  }

  return {
    ok: true,
    data: responseCheck.data,
    status: rawResult.status,
  };
}
