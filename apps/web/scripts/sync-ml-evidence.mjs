import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const WEB_ROOT = path.resolve(import.meta.dirname, "..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..", "..");
const TARGET_DIR = path.resolve(WEB_ROOT, "data", "ml-evidence");

/**
 * Narrow allowlist of anonymized, aggregate ML evaluation artifacts.
 * Never add raw datasets, parquet files, model binaries, or private creator records.
 */
const ALLOWLISTED_ARTIFACTS = [
  {
    targetName: "evaluation_metrics.json",
    relativeSource: path.join("artifacts", "ml", "evaluation_metrics.json"),
  },
  {
    targetName: "backtest_report.json",
    relativeSource: path.join("artifacts", "ml", "backtest_report.json"),
  },
  {
    targetName: "model_metadata.json",
    relativeSource: path.join("artifacts", "ml", "model_metadata.json"),
  },
  {
    targetName: "split_manifest.json",
    relativeSource: path.join("data", "processed", "split_manifest.json"),
  },
  {
    targetName: "llm_baseline_results.json",
    relativeSource: path.join("reports", "llm_baseline_results.json"),
  },
];

const checkOnly = process.argv.includes("--check");

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

for (const entry of ALLOWLISTED_ARTIFACTS) {
  const srcPath = path.resolve(REPO_ROOT, entry.relativeSource);
  if (!fs.existsSync(srcPath)) {
    console.error(`Missing upstream ML evaluation artifact: ${entry.relativeSource}`);
    process.exit(1);
  }
}

if (checkOnly) {
  const mismatches = [];
  const allowedNames = new Set(ALLOWLISTED_ARTIFACTS.map((entry) => entry.targetName));

  for (const entry of ALLOWLISTED_ARTIFACTS) {
    const srcPath = path.resolve(REPO_ROOT, entry.relativeSource);
    const dstPath = path.resolve(TARGET_DIR, entry.targetName);
    if (!fs.existsSync(dstPath)) {
      mismatches.push(`Missing synced evaluation file: ${entry.targetName}`);
      continue;
    }
    const srcBuffer = fs.readFileSync(srcPath);
    const dstBuffer = fs.readFileSync(dstPath);
    try {
      JSON.parse(srcBuffer.toString("utf-8"));
    } catch {
      mismatches.push(`Invalid JSON in upstream evaluation file: ${entry.relativeSource}`);
      continue;
    }
    try {
      JSON.parse(dstBuffer.toString("utf-8"));
    } catch {
      mismatches.push(`Invalid JSON in synced evaluation file: ${entry.targetName}`);
      continue;
    }
    const srcHash = sha256(srcBuffer);
    const dstHash = sha256(dstBuffer);
    if (srcHash !== dstHash) {
      mismatches.push(
        `Hash mismatch for ${entry.targetName} (source=${srcHash.slice(0, 12)}, target=${dstHash.slice(0, 12)})`,
      );
    }
  }

  if (fs.existsSync(TARGET_DIR)) {
    for (const existing of fs.readdirSync(TARGET_DIR)) {
      if (!allowedNames.has(existing)) {
        mismatches.push(`Unexpected extra file in data/ml-evidence/: ${existing}`);
      }
    }
  }

  if (mismatches.length > 0) {
    console.error("ML evaluation artifact sync check failed:");
    for (const issue of mismatches) {
      console.error(`- ${issue}`);
    }
    process.exit(1);
  }

  console.log(`Verified ${ALLOWLISTED_ARTIFACTS.length} ML evaluation artifacts match upstream.`);
  process.exit(0);
}

fs.mkdirSync(TARGET_DIR, { recursive: true });

const allowedNames = new Set(ALLOWLISTED_ARTIFACTS.map((entry) => entry.targetName));
for (const existing of fs.readdirSync(TARGET_DIR)) {
  if (!allowedNames.has(existing)) {
    fs.unlinkSync(path.resolve(TARGET_DIR, existing));
  }
}

for (const entry of ALLOWLISTED_ARTIFACTS) {
  const srcPath = path.resolve(REPO_ROOT, entry.relativeSource);
  const dstPath = path.resolve(TARGET_DIR, entry.targetName);
  fs.copyFileSync(srcPath, dstPath);
}

console.log(`Synced ${ALLOWLISTED_ARTIFACTS.length} allowlisted ML evaluation artifacts.`);
