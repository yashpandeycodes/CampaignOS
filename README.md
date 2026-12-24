# CampaignOS

AI-native creator campaign planning system built for our hackathon team. CampaignOS combines historical creator data, machine learning view predictions with uncertainty ranges, optimization, and grounded LLM explanations to support brand campaign budget decisions.

## Team Ownership

| Member | Area | Owned Directories |
|---|---|---|
| **Member 1A** | Data acquisition, validation, as-of features, chronological splits | `data/raw/`, `data/processed/`, `ml/validate_raw.py`, `ml/prepare_data.py`, `ml/features.py`, `ml/DATA_SOURCES.md`, `ml/tests/` |
| **Member 1B** | Baselines, CatBoost modeling, calibration, evaluation, prediction interface | `ml/modeling/`, `ml/predict.py`, `ml/train.py`, `ml/calibrate.py`, `ml/evaluate.py`, `ml/backtest.py`, `artifacts/` |
| **Member 2** | Shared contracts, backend API, decision engine, optimizer | `contracts/`, `backend/app/main.py`, `backend/app/api/`, `backend/app/schemas/`, `backend/app/services/`, `backend/app/storage/` |
| **Member 3** | Frontend web application | `apps/web/` |
| **Member 4** | LLM integration, CI/deployment conventions, documentation coordination | `backend/app/llm/`, `backend/app/agents/`, `docs/`, `reports/`, `scripts/`, `.github/workflows/`, `README.md`, `.env.example` |

## Current Status

- **ML public interface (mock mode):** Available via `from ml.predict import predict` with `mode="mock"` (see [ml/modeling/README.md](ml/modeling/README.md)). Real mode fails fast (`ModelNotReadyError`) until an approved model artifact exists in `artifacts/`.
- **Real data splits (Member 1A):** Prepared on branch `feat/ml-data-1a` under `data/processed/` (`schema_version: "1b-v1"`).
- **LLM & deployment (Member 4):** In progress on branch `feat/llm-docs-deploy`.

## Quick Start

1. Copy `.env.example` to `.env` and fill in local values (never commit `.env`).
2. Run Member 1B's existing unit tests (uses deterministic mock/synthetic fixtures):
   ```powershell
   python -m pytest ml/modeling/tests -q
   ```
3. Try the deterministic mock prediction interface:
   ```python
   from ml.predict import predict

   result = predict(
       {
           "creator_id": "DEMO_CREATOR_A",
           "item_id": "DEMO_ITEM_001",
           "cutoff_date": "2026-01-10T00:00:00Z",
           "history": [],
       },
       mode="mock",
   )
   print(result)
   ```

## Engineering Rules

- Never commit API keys, secrets, `.env`, or large private raw datasets.
- Clearly label mock/synthetic outputs; never report synthetic metrics as real model performance.
- Do not modify another member's owned directories without coordination.
- Follow versioned shared contracts in `contracts/` and `data/processed/split_manifest.json`.
