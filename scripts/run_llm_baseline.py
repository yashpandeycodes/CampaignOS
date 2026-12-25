"""Run the Page 7 LLM baseline comparison using strictly pre-post features.

Given the exact same 6 features used by CatBoost (never sending creator names
or target values), asks Gemini to predict ``target_views`` and computes MAE,
RMSE, and WAPE honestly.

Uses Python standard library only (no extra dependencies).
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
import time
import urllib.request
from pathlib import Path
from typing import Any, Mapping, Sequence

FEATURE_COLUMNS = (
    "recent_mean_views",
    "recent_median_views",
    "history_count",
    "day_of_week",
    "topic",
    "format",
)
DAY_NAMES = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def build_prompt(row: Mapping[str, Any]) -> str:
    """Build a leakage-free, creator-anonymized prompt for one post."""
    dow_idx = int(row["day_of_week"])
    dow_name = DAY_NAMES[dow_idx] if 0 <= dow_idx <= 6 else str(dow_idx)
    return (
        "Predict the view count of an upcoming YouTube video based ONLY on these "
        "pre-publication features:\n"
        f"- Creator recent mean views (last up to 5 observed posts): {float(row['recent_mean_views']):.0f}\n"
        f"- Creator recent median views (last up to 5 observed posts): {float(row['recent_median_views']):.0f}\n"
        f"- Creator prior observed post count: {int(float(row['history_count']))}\n"
        f"- Publish day of week: {dow_name}\n"
        f"- Topic category: {row['topic']}\n"
        f"- Format: {row['format']}\n\n"
        "Respond with ONLY a single non-negative integer representing predicted views. "
        "No commas, no explanation, no units."
    )


def parse_predicted_views(text: str) -> float:
    """Extract a single non-negative numeric view prediction from LLM output."""
    cleaned = text.replace(",", "").strip()
    match = re.search(r"\d+(?:\.\d+)?", cleaned)
    if not match:
        raise ValueError(f"Could not parse numeric prediction from: {text!r}")
    value = float(match.group(0))
    if value < 0 or not math.isfinite(value):
        raise ValueError(f"Invalid predicted views value: {value}")
    return value


def compute_metrics(actuals: Sequence[float], preds: Sequence[float]) -> dict[str, float]:
    """Compute MAE, RMSE, and WAPE without fabricating values."""
    if len(actuals) != len(preds) or not actuals:
        raise ValueError("actuals and preds must be non-empty sequences of equal length")
    n = len(actuals)
    abs_errors = [abs(p - a) for a, p in zip(actuals, preds)]
    sq_errors = [(p - a) ** 2 for a, p in zip(actuals, preds)]
    sum_actual = sum(abs(a) for a in actuals)
    mae = sum(abs_errors) / n
    rmse = math.sqrt(sum(sq_errors) / n)
    wape = sum(abs_errors) / sum_actual if sum_actual > 0 else float("nan")
    return {
        "n_rows": n,
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "wape": round(wape, 6) if math.isfinite(wape) else wape,
    }


def load_rows(input_path: Path) -> list[dict[str, Any]]:
    """Load test rows from CSV, JSONL, or Parquet."""
    suffix = input_path.suffix.lower()
    if suffix == ".csv":
        with input_path.open("r", encoding="utf-8-sig", newline="") as f:
            return list(csv.DictReader(f))
    if suffix == ".jsonl":
        with input_path.open("r", encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]
    if suffix == ".parquet":
        import pandas as pd  # Requires pyarrow/fastparquet

        return pd.read_parquet(input_path).to_dict(orient="records")
    raise ValueError(f"Unsupported input format: {input_path}")


def sample_rows(rows: Sequence[dict[str, Any]], max_rows: int) -> list[dict[str, Any]]:
    """Deterministic evenly-spaced sample across the ordered test split."""
    if max_rows <= 0 or max_rows >= len(rows):
        return list(rows)
    step = len(rows) / max_rows
    return [rows[int(i * step)] for i in range(max_rows)]


def call_gemini(prompt: str, api_key: str, model: str) -> str:
    """Call Gemini REST generateContent endpoint using stdlib urllib."""
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    body = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.0, "maxOutputTokens": 32},
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    candidates = data.get("candidates") or []
    if not candidates:
        raise RuntimeError(f"Empty Gemini response: {data}")
    parts = candidates[0].get("content", {}).get("parts") or []
    return "".join(str(p.get("text", "")) for p in parts).strip()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Page 7 LLM baseline on test split.")
    parser.add_argument("--input", type=Path, default=Path("data/processed/test.parquet"))
    parser.add_argument("--output", type=Path, default=Path("reports/llm_baseline_results.json"))
    parser.add_argument("--model", type=str, default=os.getenv("CAMPAIGNOS_LLM_MODEL") or "gemini-2.5-flash")
    parser.add_argument("--max-rows", type=int, default=100)
    parser.add_argument("--delay-seconds", type=float, default=0.5)
    parser.add_argument("--dry-run", action="store_true", help="Print sample prompt without calling API.")
    args = parser.parse_args()

    rows = sample_rows(load_rows(args.input), args.max_rows)
    if not rows:
        raise ValueError("No rows loaded from input file.")

    if args.dry_run:
        print(f"DRY RUN — loaded {len(rows)} row(s). Sample prompt:\n")
        print(build_prompt(rows[0]))
        return

    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("CAMPAIGNOS_LLM_API_KEY")
    if not api_key:
        raise RuntimeError(
            "Set GEMINI_API_KEY or CAMPAIGNOS_LLM_API_KEY in your environment (never commit it)."
        )

    actuals: list[float] = []
    preds: list[float] = []
    failures = 0

    for idx, row in enumerate(rows, start=1):
        prompt = build_prompt(row)
        try:
            raw_text = call_gemini(prompt, api_key=api_key, model=args.model)
            pred = parse_predicted_views(raw_text)
            actuals.append(float(row["target_views"]))
            preds.append(pred)
        except Exception as exc:
            failures += 1
            print(f"[{idx}/{len(rows)}] skipped due to error: {exc}")
        if args.delay_seconds > 0 and idx < len(rows):
            time.sleep(args.delay_seconds)

    metrics = compute_metrics(actuals, preds)
    result = {
        "model": args.model,
        "input_file": str(args.input),
        "requested_rows": len(rows),
        "evaluated_rows": metrics["n_rows"],
        "failed_rows": failures,
        "features_provided": list(FEATURE_COLUMNS),
        "creator_names_sent": False,
        "metrics": metrics,
        "disclaimer": (
            "LLM baseline queried strictly on pre-publication anonymized features "
            "for honest comparison against CatBoost (Page 7 requirement)."
        ),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
