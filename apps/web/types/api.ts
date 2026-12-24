/**
 * Schema-agnostic transport and provisional UI primitives for apps/web.
 *
 * Domain DTOs (creators, plans, agent outputs, ML evaluations) are intentionally
 * omitted until Member 2 publishes canonical JSON schemas under contracts/.
 */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiErrorCode =
  | "CONFIG_MISSING"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "HTTP_ERROR"
  | "PARSE_ERROR"
  | "ABORTED";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  status: number | null;
  details?: unknown;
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

/**
 * Provisional UI-presentation interval helper subordinate to future `contracts/` schemas.
 *
 * - `p50` represents the median quantile, never an assumed arithmetic mean.
 * - Do not assume confidence fields (when later introduced by contracts) are probabilities.
 */
export interface QuantileRange {
  low: number;
  p50: number;
  high: number;
}

/**
 * Alias highlighting provisional status until canonical schemas land in `contracts/`.
 */
export type ProvisionalQuantileRange = QuantileRange;
