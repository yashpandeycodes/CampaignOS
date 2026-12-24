import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import campaignPlanExample from "../../../../contracts/examples/campaign_plan_response.example.json";
import campaignRequestExample from "../../../../contracts/examples/campaign_request.example.json";
import campaignRequestIncompleteExample from "../../../../contracts/examples/campaign_request_incomplete.example.json";
import errorResponseExample from "../../../../contracts/examples/error_response.example.json";
import mlPredictionRequestExample from "../../../../contracts/examples/ml_prediction_request.example.json";
import mlPredictionResponseExample from "../../../../contracts/examples/ml_prediction_response.example.json";
import {
  validateCampaignPlanRequest,
  validateCampaignPlanResponse,
  validateCreatorListResponse,
  validateCreatorProfile,
  validateErrorResponse,
  validateHealthResponse,
  validateMLPredictionRequest,
  validateMLPredictionResponse,
  validatePlanApproveRequest,
  validatePlanClarifyRequest,
  validatePlanRefineRequest,
} from "@/lib/validation/contract-validator";

function sha256(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

describe("Contract Schema Synchronization & Validation (v1.0.0)", () => {
  it("keeps apps/web/contracts/*.schema.json byte-identical to root contracts/*.schema.json", () => {
    const webRoot = path.resolve(import.meta.dirname, "..", "..");
    const sourceDir = path.resolve(webRoot, "..", "..", "contracts");
    const syncedDir = path.resolve(webRoot, "contracts");

    const sourceFiles = fs
      .readdirSync(sourceDir)
      .filter((name) => name.endsWith(".schema.json"))
      .sort();
    const syncedFiles = fs
      .readdirSync(syncedDir)
      .filter((name) => name.endsWith(".schema.json"))
      .sort();

    expect(syncedFiles).toEqual(sourceFiles);
    for (const file of sourceFiles) {
      expect(sha256(path.join(syncedDir, file))).toBe(sha256(path.join(sourceDir, file)));
    }
  });

  it("validates all published example JSON payloads against the Draft 2020-12 schemas", () => {
    expect(validateCampaignPlanRequest(campaignRequestExample).ok).toBe(true);
    expect(validateCampaignPlanRequest(campaignRequestIncompleteExample).ok).toBe(true);
    expect(validateCampaignPlanResponse(campaignPlanExample).ok).toBe(true);
    expect(validateErrorResponse(errorResponseExample).ok).toBe(true);
    expect(validateMLPredictionRequest(mlPredictionRequestExample).ok).toBe(true);
    expect(validateMLPredictionResponse(mlPredictionResponseExample).ok).toBe(true);
  });

  it("preserves provenance flags in campaign plan example", () => {
    const res = validateCampaignPlanResponse(campaignPlanExample);
    expect(res.ok).toBe(true);
    expect(res.data?.metadata.ml_is_mock).toBe(true);
    expect(res.data?.metadata.llm_is_mock).toBe(true);
    expect(res.data?.metadata.data_contains_simulated_fields).toBe(true);
    expect(res.data?.allocation?.allocations[0]?.price_is_simulated).toBe(true);
    expect(res.data?.allocation?.scenario_views_estimate.is_calibrated_campaign_interval).toBe(
      false,
    );
  });

  it("rejects unknown fields, invalid enums, and non-positive budget_inr", () => {
    const badRequest = {
      ...campaignRequestExample,
      budget_inr: 0,
      unexpected_field: true,
    };
    const reqCheck = validateCampaignPlanRequest(badRequest);
    expect(reqCheck.ok).toBe(false);
    expect(reqCheck.errors.length).toBeGreaterThan(0);

    const badError = {
      error: {
        code: "UNKNOWN_CODE",
        message: "fail",
        request_id: "req_1",
        details: [],
      },
    };
    expect(validateErrorResponse(badError).ok).toBe(false);
  });

  it("enforces quantile ordering (low <= p50 <= high) and allocation accounting invariants", () => {
    const brokenOrder = structuredClone(campaignPlanExample);
    brokenOrder.allocation.allocations[0]!.expected_views.low = 200_000;
    const orderCheck = validateCampaignPlanResponse(brokenOrder);
    expect(orderCheck.ok).toBe(false);
    expect(orderCheck.errors.some((e) => e.includes("low <= p50 <= high"))).toBe(true);

    const brokenMath = structuredClone(campaignPlanExample);
    brokenMath.allocation.allocations[0]!.total_cost_inr = 123_456;
    const mathCheck = validateCampaignPlanResponse(brokenMath);
    expect(mathCheck.ok).toBe(false);
    expect(mathCheck.errors.some((e) => e.includes("total_cost_inr"))).toBe(true);

    const badIntervalFlag = structuredClone(campaignPlanExample) as Record<string, unknown>;
    const alloc = structuredClone(campaignPlanExample.allocation) as Record<string, unknown>;
    alloc.scenario_views_estimate = {
      ...campaignPlanExample.allocation.scenario_views_estimate,
      is_calibrated_campaign_interval: true,
    };
    badIntervalFlag.allocation = alloc;
    expect(validateCampaignPlanResponse(badIntervalFlag).ok).toBe(false);
  });

  it("validates ML prediction invariants including null lift when baseline is 0", () => {
    const badMl = structuredClone(mlPredictionResponseExample);
    badMl.predictions[0]!.baseline_recent_avg_views = 0;
    badMl.predictions[0]!.lift_vs_baseline_pct = 5.0;
    const mlCheck = validateMLPredictionResponse(badMl);
    expect(mlCheck.ok).toBe(false);
    expect(mlCheck.errors.some((e) => e.includes("lift_vs_baseline_pct"))).toBe(true);
  });

  it("validates clarify, refine, approve, health, and creator schemas including nullable fields", () => {
    expect(
      validatePlanClarifyRequest({
        goal_text: "Sunscreen launch",
        budget_inr: 1_000_000,
        answers: [{ question_id: "q_budget", answer: "10 lakh" }],
      }).ok,
    ).toBe(true);

    expect(
      validatePlanRefineRequest({
        instruction_text: "Cut budget to ₹6,00,000",
        parsed_overrides: { budget_inr: 600_000, excluded_creator_ids: ["cr_006"] },
      }).ok,
    ).toBe(true);
    expect(validatePlanRefineRequest({ instruction_text: "" }).ok).toBe(false);

    expect(validatePlanApproveRequest({ approved_by: null, approval_note: "Approved" }).ok).toBe(
      true,
    );

    expect(
      validateHealthResponse({
        status: "ok",
        schema_version: "1.0.0",
        ml_mode: "mock",
        llm_mode: "mock",
        optimizer_mode: "ortools",
        creator_data_source: "simulated",
      }).ok,
    ).toBe(true);

    const creator = {
      creator_id: "cr_001",
      display_alias: "Creator A (Skincare Tutorials)",
      platform: "youtube",
      primary_topics: ["skincare", "sunscreen"],
      follower_count: null,
      follower_count_is_post_hoc: true,
      price_per_post_inr: 150_000,
      price_is_simulated: true,
      data_source: "simulated",
      history_summary: {
        post_count: 18,
        date_start: "2025-12-01",
        date_end: "2026-05-20",
        median_views: 48_000,
        avg_views_recent_k: 48_500,
        recent_k_used: 5,
        median_engagement_rate: 0.052,
      },
      recent_posts: [],
    };
    expect(validateCreatorProfile(creator).ok).toBe(true);
    expect(
      validateCreatorListResponse({
        creators: [creator],
        total_count: 1,
        contains_simulated_data: true,
      }).ok,
    ).toBe(true);
  });
});
