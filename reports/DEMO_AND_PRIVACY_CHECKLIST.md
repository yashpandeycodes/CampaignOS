# CampaignOS — Demo, Privacy & Submission Checklist (EnCode · Live2.ai)

Aligned with **Pages 7–9** of the EnCode · Live2.ai ("Spend It Right") problem statement.

## 1. Privacy Check — Hide Creators' Names (Page 9)
- [x] `docs/ARCHITECTURE.md` and `reports/FINAL_REPORT.md` contain **zero real YouTube channel names**.
- [x] `scripts/run_llm_baseline.py` strips `creator_id` and `post_id` before sending prompts to Gemini (`creator_names_sent: false`).
- [ ] **Member 3 / Demo Owner:** Confirm the live UI, screenshots, and 2-minute video display anonymized creator IDs (e.g., `cr_001`) instead of raw YouTube channel titles.

## 2. Prediction Verification Checklist (Page 7)
- [x] **Test on later posts:** Strict chronological non-overlapping splits (`data/processed/`, `1b-v1`).
- [x] **Baseline 1 (creator's recent average/median):** Measured in `artifacts/ml/evaluation_metrics.json`.
- [x] **Baseline 2 (LLM guessing from same features):** Completed on `gemini-3.1-flash-lite` (`n = 82` evaluated / `100` requested, `18` timeout/503 failures, zero creator names sent). Results saved in `reports/llm_baseline_results.json` and compared in `reports/FINAL_REPORT.md` (reproducible via `python -m scripts.run_llm_baseline --input data/processed/test.parquet --max-rows 100`).
- [x] **80% interval coverage check:** Reported honestly (`75.88%` overall, `78.11%` warm history, `61.95%` cold start).
- [x] **Plan backtest:** Proxy backtest reported in `artifacts/ml/backtest_report.json` with simulated-pricing disclaimer.

## 3. Deliverables Checklist (Page 9)
- [x] **GitHub repository** with documented code, architecture (`docs/ARCHITECTURE.md`), and reproduction steps (`README.md`).
- [ ] **Live web prototype** (manager goes from plain-language goal → plan → *"Why not this creator?"* / *"Cut budget to ₹6,00,000"* → approved plan).
- [ ] **PDF report (max 5 pages):** Export `reports/FINAL_REPORT.md` (+ architecture diagram & LLM baseline numbers) to PDF.
- [ ] **2-minute demo video:** Follow one manager from an unclear goal to a confident, approved plan (hide real creator names).

## 4. Suggested 2-Minute Demo Flow
1. **0:00–0:20** — Type a plain-language campaign goal & budget (e.g. *"Launching a sunscreen for college students, budget ₹10 lakh"*).
2. **0:20–0:55** — Show the generated plan with creator view ranges (low/p50/high), confidence tier, and grounded explanation.
3. **0:55–1:25** — Highlight how Trend Scout, Influencer Intel (CatBoost), and Campaign Auditor handle a disagreement transparently.
4. **1:25–1:45** — Push back in plain English: *"Why not this creator?"* and *"Cut the budget to ₹6,00,000"* — show the plan updating live.
5. **1:45–2:00** — Show honest evaluation summary (CatBoost vs. baselines, calibrated coverage, limitations) and approve the plan.
