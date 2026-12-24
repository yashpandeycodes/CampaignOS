/**
 * Local companion Draft 2020-12 schemas for endpoints documented in
 * contracts/v1_README.md and backend/app/schemas/{plan,creator}.py that do not
 * yet have standalone .schema.json files in contracts/.
 *
 * Kept strictly local inside apps/web/ while contracts/ remains read-only.
 */

export const HEALTH_RESPONSE_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://campaignos.local/contracts/local/health_response.schema.json",
  title: "HealthResponse (Local Companion to backend/app/schemas/plan.py)",
  type: "object",
  additionalProperties: false,
  required: [
    "status",
    "schema_version",
    "ml_mode",
    "llm_mode",
    "optimizer_mode",
    "creator_data_source",
  ],
  properties: {
    status: { type: "string", const: "ok" },
    schema_version: { type: "string", const: "1.0.0" },
    ml_mode: { type: "string", enum: ["mock", "live"] },
    llm_mode: { type: "string", enum: ["mock", "live"] },
    optimizer_mode: { type: "string", enum: ["mock_heuristic", "ortools"] },
    creator_data_source: { type: "string", enum: ["simulated", "real_dataset"] },
  },
} as const;

export const CREATOR_LIST_RESPONSE_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://campaignos.local/contracts/local/creator_list_response.schema.json",
  title: "CreatorListResponse (Local Companion to backend/app/schemas/creator.py)",
  type: "object",
  additionalProperties: false,
  required: ["creators", "total_count", "contains_simulated_data"],
  properties: {
    creators: {
      type: "array",
      items: {
        $ref: "https://campaignos.local/contracts/v1.0.0/creator.schema.json",
      },
    },
    total_count: { type: "integer", minimum: 0 },
    contains_simulated_data: { type: "boolean" },
  },
} as const;
