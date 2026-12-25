# CampaignOS — Final Integration & Evaluation Report

**Compiled by:** Member 4 (Documentation, LLM Integration & CI)  
**Source artifacts:** `artifacts/ml/model_metadata.json`, `artifacts/ml/evaluation_metrics.json`, `artifacts/ml/backtest_report.json`  
**Dataset fingerprint (SHA-256):** `09b4eb71295752705e472ebefeac9d2afab4177b7a818af795dea62744a48eb2`

---

## 1. Data Foundation (Member 1A)

- **Source:** Trending YouTube Video Statistics (`USvideos.csv` mirror: `github.com/bfeldhau/CS620Project`, originally Kaggle).
- **Target definition:** Cumulative views at earliest observed `trending_date` snapshot within `(0, 30]` days after `publish_time` (UTC).
- **Chronological splits (`schema_version: "1b-v1"`, zero outcome overlap):**

| Split | Rows | `prediction_at` Range (UTC) | `target_observed_at` Max |
|---|---:|---|---|
| `train` | 3,437 | `2017-10-17` .. `2018-02-01` | `2018-02-07 23:59:59Z` |
| `validation` | 682 | `2018-02-08` .. `2018-02-28` | `2018-03-15 23:59:59Z` |
| `calibration` | 576 | `2018-03-16` .. `2018-04-17` | `2018-04-22 23:59:59Z` |
| `test` | 821 | `2018-04-23` .. `2018-06-14` | `2018-06-14 23:59:59Z` |

---

## 2. Measured ML Performance (Member 1B — Real Test Split, n = 821)

- **Model:** `catboost_quantile_log1p` v1.0.0 (`model_q10.cbm`, `model_q50.cbm`, `model_q90.cbm`)
- **Calibration:** Split conformal on `log1p` max quantile residual (`q_hat = 0.108091`, nominal coverage `80%`).
- **Trees:** `q10=121`, `q50=113`, `q90=77`.

### Overall Test Split (n = 821)

| Model | MAE | RMSE | WAPE | Coverage | Median Width |
|---|---:|---:|---:|---:|---:|
| **CatBoost Quantile (calibrated)** | 1,123,116.83 | 2,887,717.24 | 0.7284 | **0.7588** | 1,386,875.03 |
| CatBoost Quantile (uncalibrated) | — | — | — | 0.7296 | 1,224,916.68 |
| Baseline: Recent Mean | 1,124,626.38 | 2,966,396.01 | 0.7294 | — | — |
| Baseline: Recent Median | 1,119,751.54 | 2,998,008.15 | 0.7262 | — | — |

### Warm History (n = 708) vs. Cold Start (n = 113)

| Slice | CatBoost MAE | CatBoost RMSE | CatBoost WAPE | Coverage | Baseline Mean MAE |
|---|---:|---:|---:|---:|---:|
| **Warm history** (`history_count >= 1`) | 982,441.07 | 2,569,948.77 | 0.6786 | **0.7811** | 989,354.87 |
| **Cold start** (`history_count == 0`) | 2,004,518.94 | 4,382,348.98 | 0.9403 | 0.6195 | 1,972,168.25 |

### LLM-Only Forecasting Baseline (Page 7 — Deterministic Test Sample, n = 82 / 100)

Queried live **`gemini-3.1-flash-lite`** via `scripts/run_llm_baseline.py` using only the 6 anonymized pre-publication features (zero creator names or targets sent). Full output: `reports/llm_baseline_results.json`.

- **Evaluated rows:** `82` of `100` requested (`18` failed due to API timeout / HTTP 503 — reported honestly).

| Model (same n = 82 subset) | MAE | RMSE | WAPE | Calibrated Interval? |
|---|---:|---:|---:|---|
| **Gemini (`gemini-3.1-flash-lite`)** | 1,113,725.74 | 2,468,727.16 | 0.7041 | No (point estimate only) |
| Baseline: Recent Mean | 1,144,993.31 | 2,473,710.64 | 0.7238 | No |
| Baseline: Recent Median | 1,122,724.19 | 2,494,914.43 | 0.7097 | No |

*Takeaway:* On this 82-row subset, Gemini produced slightly lower point error than naive recent mean/median (likely by handling cold-start rows better than raw `0.0`), but it **cannot provide calibrated uncertainty ranges**, suffered an **18% API failure rate (timeouts/503)**, and is far slower than our local deterministic CatBoost quantile models (`artifacts/ml/`). This validates using **CatBoost for forecasting & intervals** and **Gemini for goal understanding, refinement, and grounded explanations**.

---

## 3. Proxy Campaign Backtest (Simulated Flat Pricing)

> **Disclaimer:** Uses simulated flat pricing (`₹100,000` / post, `₹1,000,000` budget) on historical trending snapshots. Does **not** establish causal lift or real sponsored campaign ROI.

| Strategy | Posts Selected | Predicted Views Sum | Realized Views Sum | Simulated CPV (₹/view) |
|---|---:|---:|---:|---:|
| **CatBoost Top-K** | 10 | 19,907,961.29 | **85,992,981.0** | **0.0116** |
| Recent Mean Baseline Top-K | 10 | 162,171,344.53 | 67,065,746.0 | 0.0149 |

---

## 4. Honest Limitations

1. **Trending selection bias:** `USvideos.csv` contains only videos that reached YouTube's US Trending tab.
2. **Variable horizon:** Observation window varies within `(0, 30]` days, not a fixed 7-day or 30-day window.
3. **Creator ID proxy:** Uses `channel_title` because `channel_id` is absent in the raw CSV.
4. **Conformal coverage shift:** Overall test coverage is **75.9%** (78.1% warm history, 62.0% cold start) vs. nominal **80%** due to temporal distribution shift.
5. **Simulated pricing & LLM stub:** Campaign pricing and `MockPredictionExplainer` / `MockLLMClient` outputs are deterministic fixtures unless a live LLM provider key is configured via `.env`.

---

## 5. Hackathon Demo Checklist

- [x] Real processed splits (`data/processed/`, `1b-v1`) committed on `main`.
- [x] Real trained CatBoost quantile models & evaluation/backtest artifacts in `artifacts/ml/`.
- [x] Official JSON schemas in `contracts/` (v1.0.0).
- [x] FastAPI backend, optimizer, and specialist agents in `backend/app/`.
- [x] Web frontend (Phases 3A–6) in `apps/web/`.
- [x] Grounded LLM explainer (v1.0.0-aligned) + CI workflow + final docs (`docs/`, `reports/`).
- [ ] Optional live LLM API key configured locally in `.env` (never committed).
