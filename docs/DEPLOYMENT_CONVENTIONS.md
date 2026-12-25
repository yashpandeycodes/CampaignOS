# Deployment & Artifact Conventions (Member 4)

This document defines the shared conventions for packaging, configuring, and deploying CampaignOS components so Members 1B, 2, 3, and 4 stay aligned.

## 1. Prediction Modes

- `CAMPAIGNOS_PREDICTION_MODE=mock` — Uses deterministic mock fixtures (`ml.predict.predict(..., mode="mock")`). Safe for isolated backend, frontend, and demo development. Outputs **must** remain clearly labeled as mock.
- `CAMPAIGNOS_PREDICTION_MODE=real` — Requires approved, trained artifacts in `artifacts/`. Must fail loudly (`ModelNotReadyError`) if artifacts are missing; never silently fall back to mock.

## 2. Artifact Layout (`artifacts/`)

Expected real model artifacts produced by Member 1B:

```text
artifacts/
  model.cbm              # Trained CatBoost model(s)
  feature_schema.json    # Exact input feature names, order, and types
  calibration.json       # Measured interval calibration parameters & coverage
  evaluation.json        # Chronological validation/test metrics vs. baseline
  backtest.json          # Historical backtest results
```

- Do **not** commit synthetic demo artifacts under `artifacts/` with real names.
- Every artifact set should record `model_version` and the source `dataset_fingerprint` from `data/processed/split_manifest.json`.

## 3. LLM Grounding Rules

- The LLM layer (`backend/app/llm/`) **must only summarize and explain structured outputs** passed to it by the backend/ML pipeline.
- It **must never** invent view counts, uncertainty bounds, baselines, confidence levels, or creator identities.
- When `CAMPAIGNOS_LLM_PROVIDER=mock` or no API key is configured, the deterministic template explainer (`mock_explainer`) is used.

## 4. Secrets & Raw Data

- Never commit `.env`, API keys, credentials, or raw private datasets.
- Use `.env.example` for documenting required environment variables.
