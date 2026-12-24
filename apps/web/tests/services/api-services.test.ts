import { describe, expect, it, vi } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import campaignRequestExample from "../../../../contracts/examples/campaign_request.example.json";
import errorResponseExample from "../../../../contracts/examples/error_response.example.json";
import { ApiClient } from "@/lib/api-client";
import {
  approvePlan,
  clarifyPlan,
  createPlan,
  getCreator,
  getHealth,
  getPlan,
  listCreators,
  refinePlan,
} from "@/lib/services";
import type { BackendErrorCode, CampaignPlanRequest } from "@/types/contracts";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Centralized Contract API Services", () => {
  it("calls GET /health and validates schema_version + response", async () => {
    const healthPayload = {
      status: "ok",
      schema_version: "1.0.0",
      ml_mode: "mock",
      llm_mode: "mock",
      optimizer_mode: "ortools",
      creator_data_source: "simulated",
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(healthPayload));
    const client = new ApiClient({ baseUrl: "http://localhost:8000", fetchImpl: fetchMock });

    const res = await getHealth(undefined, client);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/health",
      expect.objectContaining({ method: "GET" }),
    );
    expect(res).toEqual({ ok: true, data: healthPayload, status: 200 });
  });

  it("rejects unsupported schema_version explicitly without fabricating fallback data", async () => {
    const badVersion = {
      status: "ok",
      schema_version: "2.0.0",
      ml_mode: "mock",
      llm_mode: "mock",
      optimizer_mode: "ortools",
      creator_data_source: "simulated",
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(badVersion));
    const client = new ApiClient({ baseUrl: "http://localhost:8000", fetchImpl: fetchMock });

    const res = await getHealth(undefined, client);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("UNSUPPORTED_SCHEMA_VERSION");
    }
  });

  it("calls GET /api/v1/creators with query params and GET /api/v1/creators/{creator_id}", async () => {
    const creator = {
      creator_id: "cr_001",
      display_alias: "Creator A (Skincare Tutorials)",
      platform: "youtube",
      primary_topics: ["skincare"],
      follower_count: null,
      follower_count_is_post_hoc: true,
      price_per_post_inr: 150_000,
      price_is_simulated: true,
      data_source: "simulated",
      history_summary: {
        post_count: 10,
        date_start: "2026-01-01",
        date_end: "2026-05-01",
        median_views: 40_000,
        avg_views_recent_k: 42_000,
        recent_k_used: 5,
        median_engagement_rate: 0.045,
      },
      recent_posts: [],
    };
    const listPayload = {
      creators: [creator],
      total_count: 1,
      contains_simulated_data: true,
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(listPayload))
      .mockResolvedValueOnce(jsonResponse(creator));
    const client = new ApiClient({ baseUrl: "http://localhost:8000", fetchImpl: fetchMock });

    const listRes = await listCreators({ topic: "skincare", platform: "youtube" }, undefined, client);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:8000/api/v1/creators?topic=skincare&platform=youtube",
      expect.objectContaining({ method: "GET" }),
    );
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      expect(listRes.data.contains_simulated_data).toBe(true);
      expect(listRes.data.creators[0]?.follower_count).toBeNull();
    }

    const singleRes = await getCreator("cr_001", undefined, client);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:8000/api/v1/creators/cr_001",
      expect.objectContaining({ method: "GET" }),
    );
    expect(singleRes.ok).toBe(true);
  });

  it("serializes and routes createPlan, getPlan, clarifyPlan, refinePlan, and approvePlan", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(jsonResponse(campaignPlanExample)),
    );
    const client = new ApiClient({ baseUrl: "http://localhost:8000", fetchImpl: fetchMock });

    const createRes = await createPlan(campaignRequestExample as CampaignPlanRequest, undefined, client);
    expect(createRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:8000/api/v1/plans",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(campaignRequestExample),
      }),
    );

    await getPlan("plan_01example", undefined, client);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:8000/api/v1/plans/plan_01example",
      expect.objectContaining({ method: "GET" }),
    );

    await clarifyPlan(
      "plan_01example",
      { budget_inr: 1_000_000, answers: [{ question_id: "q_budget", answer: "10 lakh" }] },
      undefined,
      client,
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "http://localhost:8000/api/v1/plans/plan_01example/clarify",
      expect.objectContaining({ method: "POST" }),
    );

    await refinePlan(
      "plan_01example",
      { instruction_text: "Cut the budget to ₹6,00,000" },
      undefined,
      client,
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      "http://localhost:8000/api/v1/plans/plan_01example/refine",
      expect.objectContaining({ method: "POST" }),
    );

    await approvePlan("plan_01example", { approval_note: "Approved" }, undefined, client);
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      "http://localhost:8000/api/v1/plans/plan_01example/approve",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("validates outgoing requests before calling fetch and rejects malformed responses", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ schema_version: "1.0.0", invalid: true }));
    const client = new ApiClient({ baseUrl: "http://localhost:8000", fetchImpl: fetchMock });

    const invalidOut = await createPlan({ budget_inr: -500 }, undefined, client);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(invalidOut.ok).toBe(false);
    if (!invalidOut.ok) {
      expect(invalidOut.error.code).toBe("SCHEMA_VALIDATION_ERROR");
    }

    const invalidIn = await getPlan("plan_01", undefined, client);
    expect(invalidIn.ok).toBe(false);
    if (!invalidIn.ok) {
      expect(invalidIn.error.code).toBe("SCHEMA_VALIDATION_ERROR");
    }
  });

  it("preserves all standardized backend error codes and request_id from ErrorResponse", async () => {
    const codes: BackendErrorCode[] = [
      "VALIDATION_ERROR",
      "NOT_FOUND",
      "INFEASIBLE_BUDGET",
      "INVALID_STATE",
      "UPSTREAM_UNAVAILABLE",
      "INTERNAL_ERROR",
    ];

    for (const code of codes) {
      const payload = {
        error: {
          ...errorResponseExample.error,
          code,
        },
      };
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(payload, 409));
      const client = new ApiClient({ baseUrl: "http://localhost:8000", fetchImpl: fetchMock });

      const res = await getPlan("plan_01example", undefined, client);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("HTTP_ERROR");
        expect(res.error.backendCode).toBe(code);
        expect(res.error.requestId).toBe("req_01example");
      }
    }
  });

  it("returns CONFIG_MISSING when client has no configured NEXT_PUBLIC_API_BASE_URL", async () => {
    const client = new ApiClient({ baseUrl: null, fetchImpl: vi.fn<typeof fetch>() });
    const res = await getHealth(undefined, client);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("CONFIG_MISSING");
    }
  });
});
