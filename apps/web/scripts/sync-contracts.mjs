import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const WEB_ROOT = path.resolve(import.meta.dirname, "..");
const SOURCE_DIR = path.resolve(WEB_ROOT, "..", "..", "contracts");
const TARGET_DIR = path.resolve(WEB_ROOT, "contracts");

const checkOnly = process.argv.includes("--check");

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function getSchemaFiles(dir) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".schema.json"))
    .sort();
}

const sourceFiles = getSchemaFiles(SOURCE_DIR);
if (sourceFiles.length === 0) {
  console.error(`No .schema.json files found in ${SOURCE_DIR}`);
  process.exit(1);
}

if (checkOnly) {
  const targetFiles = getSchemaFiles(TARGET_DIR);
  const mismatches = [];

  if (JSON.stringify(sourceFiles) !== JSON.stringify(targetFiles)) {
    mismatches.push(
      `File list mismatch: source=[${sourceFiles.join(", ")}] target=[${targetFiles.join(", ")}]`,
    );
  }

  for (const file of sourceFiles) {
    const srcPath = path.join(SOURCE_DIR, file);
    const dstPath = path.join(TARGET_DIR, file);
    if (!fs.existsSync(dstPath)) {
      mismatches.push(`Missing synced schema: ${file}`);
      continue;
    }
    const srcHash = sha256(fs.readFileSync(srcPath));
    const dstHash = sha256(fs.readFileSync(dstPath));
    if (srcHash !== dstHash) {
      mismatches.push(`Hash mismatch for ${file} (source=${srcHash}, target=${dstHash})`);
    }
  }

  if (mismatches.length > 0) {
    console.error("Contract schema sync check failed:");
    for (const issue of mismatches) {
      console.error(`- ${issue}`);
    }
    process.exit(1);
  }

  console.log(`Verified ${sourceFiles.length} contract schemas match ${SOURCE_DIR}`);
  process.exit(0);
}

fs.mkdirSync(TARGET_DIR, { recursive: true });

for (const existing of getSchemaFiles(TARGET_DIR)) {
  if (!sourceFiles.includes(existing)) {
    fs.unlinkSync(path.join(TARGET_DIR, existing));
  }
}

for (const file of sourceFiles) {
  const srcPath = path.join(SOURCE_DIR, file);
  const dstPath = path.join(TARGET_DIR, file);
  fs.copyFileSync(srcPath, dstPath);
}

console.log(`Synced ${sourceFiles.length} contract schemas into ${TARGET_DIR}`);
