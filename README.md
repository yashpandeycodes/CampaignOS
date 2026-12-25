# CampaignOS

AI-native creator campaign planning system (*EnCode · Live2.ai — "Spend It Right" 2027*). CampaignOS turns a plain-language goal and budget into an explainable, constraint-aware spending plan combining historical data, trained CatBoost quantile predictions, OR-Tools CP-SAT budget optimization, specialist agents, and grounded LLM explanations.

## Team Ownership

| Member | Area | Owned Directories |
|---|---|---|
| **Member 1A** | Data acquisition, validation, as-of features, chronological splits | `data/raw/`, `data/processed/`, `ml/validate_raw.py`, `ml/prepare_data.py`, `ml/features.py`, `ml/DATA_SOURCES.md`, `ml/tests/` |
| **Member 1B** | Baselines, CatBoost quantile modeling, conformal calibration, evaluation | `ml/modeling/`, `ml/predict.py`, `ml/train.py`, `ml/calibrate.py`, `ml/evaluate.py`, `ml/backtest.py`, `artifacts/ml/` |
| **Member 2** | Shared contracts, FastAPI backend, OR-Tools optimizer, agents, SQLite | `contracts/`, `backend/app/{main.py,api,schemas,agents,services,storage}/`, `backend/tests/unit/`, `data/simulated/` |
| **Member 3** | Next.js web application (intake, workspace, uncertainty, agent evidence) | `apps/web/` |
| **Member 4** | Grounded LLM explainer, CI/deployment, documentation | `backend/app/llm/`, `.github/workflows/`, `docs/`, `reports/`, `README.md`, `.env.example`, `requirements.txt` |

## Current Status

- **Data (`data/processed/`):** Real chronological non-overlapping splits (`USvideos.csv`, `5,516` unique posts: `train=3,437`, `validation=682`, `calibration=576`, `test=821`, SHA-256 verified).
- **ML (`artifacts/ml/`):** Trained CatBoost quantile models (`P10`/`P50`/`P90`, `log1p` target) + split conformal calibration (`q_hat_log1p=0.108091`, overall test coverage `75.88%`, warm history `78.11%`, cold start `61.95%`).
- **Backend (`backend/app/`):** FastAPI `v1.0.0` (9 routes), OR-Tools CP-SAT budget optimizer, Trend Scout / Influencer Intel / Campaign Auditor + disagreement resolver, `RealMLClient`, `GroundedLLMClient` + live Gemini REST adapter (`gemini-3.1-flash-lite`), `SQLiteStore`, and standalone historical evaluation service.
- **Frontend (`apps/web/`):** Phases 0–6 complete (live intake, clarification, allocation workspace, prediction uncertainty, specialist evidence & disagreement resolution).
- **Honest limitations:** Synthetic creator profiles/prices (`data/simulated/creators.json`) have `0 / 7` exact ID overlap with `USvideos.csv` channel titles (`ml/modeling/reports/CREATOR_ALIGNMENT.md`). Simulated prices and mock outputs are always labeled explicitly.

## Quick Start

### 1. Environment Configuration
Copy `.env.example` to `.env` locally (never commit `.env`):
- `CAMPAIGNOS_PREDICTION_MODE=real` *(or `mock`)*
- `CAMPAIGNOS_LLM_PROVIDER=gemini` *(or `grounded` / `mock`)*
- `CAMPAIGNOS_LLM_MODEL=gemini-3.1-flash-lite`
- `CAMPAIGNOS_LLM_API_KEY=<your-server-side-key>`
- `CAMPAIGNOS_DB_PATH=/workspace/data/simulated/campaignos.db`

### 2. Run Backend via Docker (Recommended — works on Windows, macOS & Linux)
```powershell
docker run --rm -p 8000:8000 --env-file .env -v "${PWD}:/workspace" -w /workspace `
  python:3.12-slim sh -c "pip install --no-cache-dir -r requirements.txt && uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --reload"
```
- API base URL: `http://localhost:8000`
- Health check: `http://localhost:8000/health`
- Swagger UI: `http://localhost:8000/docs`

### 3. Run Frontend (`apps/web/`)
Create `apps/web/.env.local`:
```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```
Then run:
```powershell
cd apps/web
npm install
npm run dev
```

### 4. Run Tests
```powershell
# Backend (inside Docker or Linux Python 3.12)
python -m pytest backend/tests/unit -v

# ML
python -m pytest ml/tests ml/modeling/tests -v

# Frontend
cd apps/web && npm run typecheck && npm test
```

## Engineering Rules

- Never commit `.env`, API keys, secrets, or raw datasets (`data/raw/` is gitignored).
- Clearly label mock/simulated outputs and never invent metrics or creator identities.
- Keep `contracts/*.schema.json` (`v1.0.0`) synchronized across backend, ML, and frontend.
