/**
 * Transport-level primitives for apps/web API services.
 * Contract-aligned domain DTOs live in `@/types/contracts`.
 */

import type { BackendErrorCode, ErrorDetail, ViewsRange } from "@/types/contracts";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiErrorCode =
  | "CONFIG_MISSING"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "HTTP_ERROR"
  | "PARSE_ERROR"
  | "SCHEMA_VALIDATION_ERROR"
  | "UNSUPPORTED_SCHEMA_VERSION"
  | "ABORTED";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  status: number | null;
  backendCode?: BackendErrorCode;
  requestId?: string;
  details?: ErrorDetail[] | unknown;
}

export type ApiResult<T> =
  | {
      ok: true;
      data: T;
      status: number;
    }
  | {
      ok: false;
      error: ApiError;
    };

export interface ApiRequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** @deprecated Use `ViewsRange` from `@/types/contracts`. */
export type QuantileRange = ViewsRange;

/** @deprecated Use `ViewsRange` from `@/types/contracts`. */
export type ProvisionalQuantileRange = ViewsRange;
