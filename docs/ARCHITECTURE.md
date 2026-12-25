# CampaignOS Architecture

This document maps the end-to-end CampaignOS system currently merged on `main`.

## High-Level Data & Decision Flow

```mermaid
flowchart LR
    RAW["USvideos.csv (data/raw, gitignored)"] --> PREP["Member 1A: ml/prepare_data.py + ml/features.py"]
    PREP --> PROC["data/processed/ (1b-v1 Parquet splits + split_manifest.json)"]
    PROC --> TRAIN["Member 1B: CatBoost Quantile Training + Conformal Calibration"]
    TRAIN --> ART["artifacts/ml/ (model_q10/q50/q90.cbm + metadata + eval + backtest)"]
    ART --> ML["ml/predict.py (predict interface)"]
    CON["contracts/*.schema.json (v1.0.0)"] -. validates .-> ML
    CON -. validates .-> API
    ML --> API["Member 2: FastAPI Backend (backend/app/main.py)"]
    API --> AGENTS["Agents & Optimizer (backend/app/agents/, services/optimizer.py)"]
    AGENTS --> LLM["Member 4: Grounded LLM Explainer (backend/app/llm/)"]
    LLM --> API
    API --> WEB["Member 3: Next.js Frontend (apps/web/)"]
```

## Component Map

| Layer | Owner | Key Paths |
|---|---|---|
| Raw validation & as-of features | Member 1A | `ml/validate_raw.py`, `ml/features.py`, `ml/prepare_data.py`, `ml/DATA_SOURCES.md` |
| Processed chronological splits | Member 1A | `data/processed/{train,validation,calibration,test}.parquet`, `split_manifest.json` |
| Quantile ML & conformal calibration | Member 1B | `ml/modeling/`, `ml/predict.py`, `artifacts/ml/` |
| Shared JSON schemas (v1.0.0) | Member 2 | `contracts/ml_prediction.schema.json`, `contracts/campaign_*.schema.json`, `contracts/agent_evidence.schema.json` |
| Backend API, optimizer & agents | Member 2 | `backend/app/main.py`, `backend/app/api/`, `backend/app/services/`, `backend/app/agents/` |
| Web UI (Phases 3A–6) | Member 3 | `apps/web/` |
| Grounded LLM explainer, CI & docs | Member 4 | `backend/app/llm/`, `.github/workflows/ci.yml`, `docs/`, `reports/`, `README.md`, `.env.example` |

## Safety & Grounding Invariants

1. **Temporal integrity:** Splits satisfy `prev.target_observed_at.max() < next.prediction_at.min()` and creator history features use strictly past observed posts.
2. **Schema validation:** Prediction payloads follow `contracts/ml_prediction.schema.json` (v1.0.0), enforcing `0 <= predicted_views_low <= predicted_views_p50 <= predicted_views_high`.
3. **Mock vs. real transparency:** Mock stubs set `data_source="mock_stub"` and `is_mock=True`; real mode requires approved artifacts in `artifacts/ml/`.
4. **LLM grounding:** `backend/app/llm/` formats only values present in `PredictionInput` and never invents metrics or creator identities.
