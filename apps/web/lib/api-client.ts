import { getApiBaseUrl } from "@/lib/env";
import { validateErrorResponse } from "@/lib/validation/contract-validator";
import type { ApiRequestOptions, ApiResult } from "@/types/api";

const DEFAULT_TIMEOUT_MS = 15_000;

function joinUrl(baseUrl: string, path: string): string {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalizedBase}${normalizedPath}`;
}

async function parseResponseBody(response: Response): Promise<{ ok: true; value: unknown } | { ok: false }> {
  if (response.status === 204) {
    return { ok: true, value: null };
  }

  const text = await response.text();
  if (text.length === 0) {
    return { ok: true, value: null };
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return { ok: true, value: JSON.parse(text) as unknown };
    } catch {
      return { ok: false };
    }
  }

  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: true, value: text };
  }
}

export interface ApiClientConfig {
  baseUrl?: string | null;
  fetchImpl?: typeof fetch;
  defaultTimeoutMs?: number;
}

/**
 * Centralized HTTP client for backend integration.
 * Normalizes transport failures and standardized `ErrorResponse` envelopes without
 * exposing raw stack traces or fabricating fallback payloads.
 */
export class ApiClient {
  private readonly explicitBaseUrl: string | null | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly defaultTimeoutMs: number;

  constructor(config: ApiClientConfig = {}) {
    this.explicitBaseUrl = config.baseUrl;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.defaultTimeoutMs =
      typeof config.defaultTimeoutMs === "number" &&
      Number.isFinite(config.defaultTimeoutMs) &&
      config.defaultTimeoutMs > 0
        ? config.defaultTimeoutMs
        : DEFAULT_TIMEOUT_MS;
  }

  private resolveBaseUrl(): string | null {
    if (this.explicitBaseUrl !== undefined) {
      if (!this.explicitBaseUrl) {
        return null;
      }
      const trimmed = this.explicitBaseUrl.trim().replace(/\/+$/, "");
      return trimmed.length > 0 ? trimmed : null;
    }
    return getApiBaseUrl();
  }

  async request<T>(path: string, options: ApiRequestOptions = {}): Promise<ApiResult<T>> {
    const baseUrl = this.resolveBaseUrl();
    if (!baseUrl) {
      return {
        ok: false,
        error: {
          code: "CONFIG_MISSING",
          message: "Backend base URL is not configured (NEXT_PUBLIC_API_BASE_URL is unset).",
          status: null,
        },
      };
    }

    const method = options.method ?? "GET";
    const timeoutMs =
      typeof options.timeoutMs === "number" &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : this.defaultTimeoutMs;
    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        return {
          ok: false,
          error: {
            code: "ABORTED",
            message: "Request was aborted before execution.",
            status: null,
          },
        };
      }
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        ...options.headers,
      };

      let serializedBody: string | undefined;
      if (options.body !== undefined) {
        headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
        serializedBody = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
      }

      const response = await this.fetchImpl(joinUrl(baseUrl, path), {
        method,
        headers,
        body: serializedBody,
        credentials: "include",
        signal: controller.signal,
      });

      const parsed = await parseResponseBody(response);
      if (!parsed.ok) {
        return {
          ok: false,
          error: {
            code: "PARSE_ERROR",
            message: "Backend returned malformed JSON.",
            status: response.status,
          },
        };
      }

      if (!response.ok) {
        const errorEnvelope = validateErrorResponse(parsed.value);
        if (errorEnvelope.ok && errorEnvelope.data) {
          const { error: backendError } = errorEnvelope.data;
          return {
            ok: false,
            error: {
              code: "HTTP_ERROR",
              backendCode: backendError.code,
              requestId: backendError.request_id,
              message: backendError.message,
              status: response.status,
              details: backendError.details,
            },
          };
        }

        return {
          ok: false,
          error: {
            code: "HTTP_ERROR",
            message: `Request failed with HTTP status ${response.status}.`,
            status: response.status,
            details: parsed.value,
          },
        };
      }

      return {
        ok: true,
        data: parsed.value as T,
        status: response.status,
      };
    } catch (error) {
      if (timedOut) {
        return {
          ok: false,
          error: {
            code: "TIMEOUT",
            message: `Request timed out after ${timeoutMs}ms.`,
            status: null,
          },
        };
      }

      if (
        (!timedOut && controller.signal.aborted) ||
        ((error instanceof DOMException || error instanceof Error) && error.name === "AbortError")
      ) {
        return {
          ok: false,
          error: {
            code: "ABORTED",
            message: "Request was aborted.",
            status: null,
          },
        };
      }

      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message: error instanceof Error ? error.message : "Network request failed.",
          status: null,
        },
      };
    } finally {
      clearTimeout(timeoutHandle);
      options.signal?.removeEventListener("abort", onExternalAbort);
    }
  }
}

export const apiClient = new ApiClient();
