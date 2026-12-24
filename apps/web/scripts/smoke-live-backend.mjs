import fs from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const baseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim().replace(/\/+$/, "");
if (!baseUrl) {
  console.error("NEXT_PUBLIC_API_BASE_URL is required to run live backend smoke tests.");
  process.exit(1);
}

const WEB_ROOT = path.resolve(import.meta.dirname, "..");
const CONTRACTS_DIR = path.resolve(WEB_ROOT, "contracts");
const EXAMPLES_DIR = path.resolve(WEB_ROOT, "..", "..", "contracts", "examples");

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true, strict: false });
addFormats(ajv);

for (const name of fs.readdirSync(CONTRACTS_DIR)) {
  if (name.endsWith(".schema.json")) {
    ajv.addSchema(loadJson(path.join(CONTRACTS_DIR, name)));
  }
}

ajv.addSchema({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://campaignos.local/contracts/local/health_response.schema.json",
  type: "object",
  additionalProperties: false,
  required: ["status", "schema_version", "ml_mode", "llm_mode", "optimizer_mode", "creator_data_source"],
  properties: {
    status: { type: "string", const: "ok" },
    schema_version: { type: "string", const: "1.0.0" },
    ml_mode: { type: "string", enum: ["mock", "live"] },
    llm_mode: { type: "string", enum: ["mock", "live"] },
    optimizer_mode: { type: "string", enum: ["mock_heuristic", "ortools"] },
    creator_data_source: { type: "string", enum: ["simulated", "real_dataset"] },
  },
});

ajv.addSchema({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://campaignos.local/contracts/local/creator_list_response.schema.json",
  type: "object",
  additionalProperties: false,
  required: ["creators", "total_count", "contains_simulated_data"],
  properties: {
    creators: {
      type: "array",
      items: { $ref: "https://campaignos.local/contracts/v1.0.0/creator.schema.json" },
    },
    total_count: { type: "integer", minimum: 0 },
    contains_simulated_data: { type: "boolean" },
  },
});

async function callJson(route, options = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    signal: AbortSignal.timeout(5000),
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

function assertValid(schemaId, payload, label) {
  const validate = ajv.getSchema(schemaId);
  if (!validate) throw new Error(`Missing schema ${schemaId}`);
  if (!validate(payload)) {
    throw new Error(`${label} failed schema validation: ${JSON.stringify(validate.errors)}`);
  }
}

async function main() {
  const health = await callJson("/health");
  console.log("1. GET /health:", health.status, JSON.stringify(health.body));
  if (health.status !== 200) throw new Error(`/health returned ${health.status}`);
  assertValid("https://campaignos.local/contracts/local/health_response.schema.json", health.body, "GET /health");

  const creators = await callJson("/api/v1/creators");
  console.log("2. GET /api/v1/creators:", creators.status, `total_count=${creators.body?.total_count}`);
  if (creators.status !== 200) throw new Error(`/api/v1/creators returned ${creators.status}`);
  assertValid("https://campaignos.local/contracts/local/creator_list_response.schema.json", creators.body, "GET /api/v1/creators");

  const validReq = loadJson(path.join(EXAMPLES_DIR, "campaign_request.example.json"));
  const created = await callJson("/api/v1/plans", { method: "POST", body: JSON.stringify(validReq) });
  console.log("3. POST /api/v1/plans (valid):", created.status, `plan_id=${created.body?.plan_id}`, `status=${created.body?.status}`);
  if (created.status !== 200) throw new Error(`POST /api/v1/plans returned ${created.status}`);
  assertValid("https://campaignos.local/contracts/v1.0.0/campaign_plan.schema.json", created.body, "POST /api/v1/plans");

  const fetched = await callJson(`/api/v1/plans/${encodeURIComponent(created.body.plan_id)}`);
  console.log("4. GET /api/v1/plans/{id}:", fetched.status, `plan_id=${fetched.body?.plan_id}`, `status=${fetched.body?.status}`);
  if (fetched.status !== 200) throw new Error(`GET /api/v1/plans/{id} returned ${fetched.status}`);
  assertValid("https://campaignos.local/contracts/v1.0.0/campaign_plan.schema.json", fetched.body, "GET /api/v1/plans/{id}");

  const incompleteReq = loadJson(path.join(EXAMPLES_DIR, "campaign_request_incomplete.example.json"));
  const needsClarify = await callJson("/api/v1/plans", { method: "POST", body: JSON.stringify(incompleteReq) });
  console.log("5a. POST /api/v1/plans (incomplete):", needsClarify.status, `plan_id=${needsClarify.body?.plan_id}`, `status=${needsClarify.body?.status}`, `questions=${needsClarify.body?.clarifying_questions?.length}`);
  if (needsClarify.status !== 200) throw new Error(`POST incomplete returned ${needsClarify.status}`);
  assertValid("https://campaignos.local/contracts/v1.0.0/campaign_plan.schema.json", needsClarify.body, "POST incomplete");

  if (needsClarify.body?.status === "needs_clarification" && needsClarify.body?.clarifying_questions?.length > 0) {
    const clarifyResp = await callJson(`/api/v1/plans/${encodeURIComponent(needsClarify.body.plan_id)}/clarify`, {
      method: "POST",
      body: JSON.stringify({
        budget_inr: 1000000,
        answers: [{ question_id: needsClarify.body.clarifying_questions[0].question_id, answer: "10 lakh" }],
      }),
    });
    console.log("5b. POST /api/v1/plans/{id}/clarify:", clarifyResp.status, `plan_id=${clarifyResp.body?.plan_id}`, `status=${clarifyResp.body?.status}`);
    if (clarifyResp.status !== 200) throw new Error(`POST clarify returned ${clarifyResp.status}`);
    assertValid("https://campaignos.local/contracts/v1.0.0/campaign_plan.schema.json", clarifyResp.body, "POST clarify");
  }
}

main().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});
