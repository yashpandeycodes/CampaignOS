import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClient } from "@/lib/api-client";
import { getApiBaseUrl, isApiConfigured } from "@/lib/env";

describe("env and ApiClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("treats unset NEXT_PUBLIC_API_BASE_URL as unconfigured without guessing a port", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    expect(getApiBaseUrl()).toBeNull();
    expect(isApiConfigured()).toBe(false);
  });

  it("normalizes trailing slashes when NEXT_PUBLIC_API_BASE_URL is set", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://example.invalid/api/");
    expect(getApiBaseUrl()).toBe("https://example.invalid/api");
    expect(isApiConfigured()).toBe(true);
  });

  it("returns CONFIG_MISSING when no base URL is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    const fetchMock = vi.fn<typeof fetch>();
    const client = new ApiClient({ fetchImpl: fetchMock });

    const result = await client.request("/health");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: false,
      error: {
        code: "CONFIG_MISSING",
        message: "Backend base URL is not configured (NEXT_PUBLIC_API_BASE_URL is unset).",
        status: null,
      },
    });
  });

  it("returns parsed data on HTTP 200", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new ApiClient({
      baseUrl: "https://example.invalid/",
      fetchImpl: fetchMock,
    });

    const result = await client.request<{ status: string }>("/health");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.invalid/health",
      expect.objectContaining({ method: "GET" }),
    );
    expect(result).toEqual({
      ok: true,
      data: { status: "ok" },
      status: 200,
    });
  });

  it("normalizes HTTP non-2xx responses into HTTP_ERROR", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ detail: "not_found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new ApiClient({
      baseUrl: "https://example.invalid",
      fetchImpl: fetchMock,
    });

    const result = await client.request("/missing");

    expect(result).toEqual({
      ok: false,
      error: {
        code: "HTTP_ERROR",
        message: "Request failed with HTTP status 404.",
        status: 404,
        details: { detail: "not_found" },
      },
    });
  });

  it("normalizes malformed JSON responses into PARSE_ERROR", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("{invalid", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new ApiClient({
      baseUrl: "https://example.invalid",
      fetchImpl: fetchMock,
    });

    const result = await client.request("/broken-json");

    expect(result).toEqual({
      ok: false,
      error: {
        code: "PARSE_ERROR",
        message: "Backend returned malformed JSON.",
        status: 200,
      },
    });
  });

  it("normalizes network exceptions into NETWORK_ERROR", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("connection refused"));
    const client = new ApiClient({
      baseUrl: "https://example.invalid",
      fetchImpl: fetchMock,
    });

    const result = await client.request("/unreachable");

    expect(result).toEqual({
      ok: false,
      error: {
        code: "NETWORK_ERROR",
        message: "connection refused",
        status: null,
      },
    });
  });

  it("normalizes request timeouts into TIMEOUT", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const client = new ApiClient({
      baseUrl: "https://example.invalid",
      fetchImpl: fetchMock,
      defaultTimeoutMs: 10,
    });

    const result = await client.request("/slow");

    expect(result).toEqual({
      ok: false,
      error: {
        code: "TIMEOUT",
        message: "Request timed out after 10ms.",
        status: null,
      },
    });
  });
});
