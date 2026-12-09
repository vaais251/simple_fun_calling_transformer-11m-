# FinAgent Studio — From-Scratch Mini-Transformer Tool-Calling Platform

**Author:** Shahid Hussain  
**Registration No:** `241389`  
**Program:** BSAI 5th Semester, Air University Islamabad  

---

## 1. Problem Description

Large Language Models routinely fail at exact arithmetic, multi-step financial formulas, and up-to-date asset lookups when relying purely on parametric memory. **FinAgent Studio** solves this from first principles by training a **11.49M-parameter decoder-only Transformer completely from scratch in PyTorch** (zero pretrained weights) to act as a deterministic finance & quantitative tool-calling agent.

Given any user prompt, the model autonomously chooses between:
- Emitting one or more structured Python tool invocations (`<call>...</call>`), pausing generation while Python executes the sandboxed tool and injects `<obs>...</obs>`, and synthesizing a grounded `<ans>...</ans><eos>` response; or
- Declining out-of-scope prompts directly without hallucinating tool calls (`no_tool`).

Supported deterministic tools (`backend/tools.py`):
1. `calc(expr)` — safe AST arithmetic evaluator
2. `compound_interest(principal, rate_pct, years)` — annual compound growth
3. `pct_change(old_val, new_val)` — signed percentage change
4. `lookup_price(ticker)` — exact lookup across 15 equities & crypto tickers
5. `stats(n1, n2, ...)` — mean, median, and population standard deviation

---

## 2. System Architecture

```text
+-----------------------------------------------------------------------+
|                    Next.js App Router Frontend (:3000)                |
|  SSG: /, /docs  |  ISR (60s): /leaderboard  |  CSR: /dashboard,       |
|                                             |  /metrics, /admin, auth |
+-----------------------------------+-----------------------------------+
                                    | HTTPS / JSON + OAuth2 Bearer JWT
                                    v
+-----------------------------------------------------------------------+
|                       FastAPI Backend (:8000)                         |
|  auth.py (bcrypt + PyJWT HS256 + RBAC)  |  main.py (REST + CRUD API)  |
|  pipeline/model.py (ModelService singleton: v2_11.5M <-> v1_3.7M)     |
+------------------+----------------------------------+-----------------+
                   |                                  |
                   v                                  v
+-------------------------------------+  +------------------------------+
|     5-Stage ML Lifecycle Pipeline   |  |    MongoDB (Atlas / Local)   |
|  1. gather.py   (Binance + Pydantic)|  |  - users (unique email)      |
|  2. clean.py    (Dedupe + IQR)      |  |  - predictions (CRUD + idx)  |
|  3. features.py (BPE + Enc + Scaler)|  |  - model_metrics (v1 & v2)   |
|  4. model.py    (Confidence + OOD)  |  |  - raw_records (1,500 rows)  |
|  5. evaluate.py (CM + OvR ROC/AUC)  |  +------------------------------+
+-------------------------------------+
```

---

## 3. Next.js Rendering Strategy Justification

| Route | Rendering Strategy | Justification |
|---|---|---|
| `/` | **SSG** (Server Component) | Public marketing & architecture overview; static HTML delivers instant first paint and zero backend latency. |
| `/docs` | **SSG** (Server Component) | Technical documentation (tokenizer, loss masking, v1→v2 study, 5-stage pipeline) changes only on deploys. |
| `/leaderboard` | **ISR** (`revalidate = 60`) | Public model comparison refreshes automatically from MongoDB every 60 seconds while staying fast and resilient if backend is offline. |
| `/login`, `/register` | **CSR** (`"use client"`) | Interactive controlled forms with real-time client validation and JWT session hydration. |
| `/dashboard` | **CSR** (Auth-protected) | Personalized live Transformer inference, attention heatmaps, and per-user MongoDB CRUD history. |
| `/metrics` | **CSR** (Auth-protected) | Authenticated interactive Recharts visualizations, model switcher (`v2_11.5M` / `v1_3.7M`), and live MongoDB diagnostics. |
| `/admin` | **CSR** (Admin RBAC) | Role-gated control plane for user management, global prediction logs, and live zero-downtime model hot-swapping. |

---

## 4. 5-Stage Backend ML Pipeline (`backend/pipeline/`)

| Stage | Module | Responsibilities |
|---|---|---|
| **1. Gather** | `pipeline/gather.py` | Fetches live `BTC`/`ETH` quotes from Binance public API (4s timeout + local snapshot fallback), validates 36,000 rows via Pydantic (`RawTrajectoryRecord`), logs rejected rows to `data/raw/rejected_records.json`, writes `data/raw/validated_trajectories.jsonl`, and inserts 1,500 sample records into MongoDB `raw_records`. |
| **2. Clean** | `pipeline/clean.py` | Handles missing values (drops incomplete text rows, deterministically imputes numeric telemetry), removes exact `(split, prompt)` duplicates, applies Tukey 1.5×IQR outlier removal on `char_len` and `token_len`, normalizes whitespace/control chars, and logs before/after metrics to `data/processed/cleaning_summary.json`. |
| **3. Features** | `pipeline/features.py` | Fits 3 leak-free transformations strictly on the `train` split: verifies Digit-Split Byte-Level BPE (`artifacts/tokenizer.json`), saves `LabelEncoder` + `OneHotEncoder` (`artifacts/label_encoders.joblib`), and fits a 5-feature `StandardScaler` (`artifacts/telemetry_scaler.joblib`) powering real-time OOD z-score flagging. |
| **4. Model** | `pipeline/model.py` | Thread-safe `ModelService` singleton loaded once at FastAPI `lifespan` startup; computes geometric-mean softmax confidence, OOD z-scores, optional last-layer causal attention matrices, and supports live admin switching between `v2_11.5M` and `v1_3.7M`. |
| **5. Evaluate** | `pipeline/evaluate.py` | Evaluates both `v2_11.5M` and `v1_3.7M` on held-out `data/test.jsonl`, computes `scikit-learn` Accuracy, Precision, Recall, Macro F1, 7×7 Confusion Matrix, and One-vs-Rest ROC/AUC curves from Transformer decision logits, merges official 3,000-row benchmarks + epoch loss curves, and saves versioned docs to MongoDB `model_metrics`. |

---

## 5. Model Benchmark Comparison (v1 vs v2 — 3,000 Unseen Prompts)

| Metric | `v1_3.7M` (Baseline) | `v2_11.5M` (Scaled) | Delta |
|---|---:|---:|---:|
| **Architecture** | 4L / 4H / d=256 / ff=1024 | 6L / 6H / d=384 / ff=1536 | 3.09× params |
| **Parameters** | 3.72M | 11.49M | +7.77M |
| **Tool Selection Accuracy** | 77.83% | **98.00%** | +20.17% |
| **Exact Call Accuracy** | 71.37% | **97.73%** | +26.36% |
| **Syntax Validity** | 94.49% | **99.24%** | +4.75% |
| **Unseen Answer Accuracy** | 77.47% | **97.50%** | +20.03% |
| **`no_tool` Refusal Accuracy** | 13.57% | **100.00%** | +86.43% |

---

## 6. Security Architecture

- **Salted Password Hashing:** `bcrypt` (12 rounds); plaintext passwords are never stored, logged, or returned.
- **OAuth2 + JWT:** `OAuth2PasswordBearer(tokenUrl="/api/auth/token")` with `PyJWT` (`HS256`, configurable expiration via `JWT_EXPIRE_MINUTES`, secret loaded from `backend/.env`).
- **Role-Based Access Control (RBAC):**
  - Public: `/api/health`, `/api/tools`, `/api/leaderboard`, `/api/auth/register`, `/api/auth/token`
  - Authenticated (`user` / `admin`): `/api/auth/me`, `/api/predict`, `/api/predictions` (full CRUD scoped to owner), `/api/metrics`
  - Admin-only (`403 Forbidden` for regular users): `/api/admin/users`, `/api/admin/users/{id}/role`, `/api/admin/logs`, `/api/admin/model/reload`
- **Secret Hygiene:** `.env`, `backend/.env`, `frontend/.env.local`, `.venv/`, `.pt` checkpoints, and large `.jsonl` datasets are excluded via root `.gitignore`.

---

## 7. Setup & Run Guide

### Prerequisites
- Python 3.13+ & [`uv`](https://docs.astral.sh/uv/)
- Node.js 20+ & npm
- MongoDB Atlas cluster (or local Docker `mongo:7`)

### 1. Configure Environment Variables
```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.local.example frontend\.env.local
```
Set `MONGODB_URI` and a 64-character hex `JWT_SECRET` inside `backend/.env`.

### 2. Install Backend Dependencies & Run the 5-Stage Pipeline
```powershell
cd backend
uv sync
uv run python -m pipeline.gather
uv run python -m pipeline.clean
uv run python -m pipeline.features
uv run python -m pipeline.evaluate
uv run python seed_admin.py
```

### 3. Start Backend & Frontend Servers
**Terminal 1 — Backend (FastAPI on port 8000):**
```powershell
cd backend
uv run uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

**Terminal 2 — Frontend (Next.js on port 3000):**
```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:3000** (and interactive Swagger API docs at **http://localhost:8000/docs**).

---

## 8. Demo Login Credentials

Seeded automatically by `uv run python seed_admin.py`:

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@finagent.local` | `Admin@12345` |
| **Standard User** | `demo@finagent.local` | `Demo@12345` |

---

## 9. Screenshots

> Capture and drop screenshots in `docs/screenshots/` for your final submission:
> - **Landing & Docs (SSG):** `http://localhost:3000/` & `http://localhost:3000/docs`
> - **Leaderboard (ISR):** `http://localhost:3000/leaderboard`
> - **Live Workspace + Attention Heatmap:** `http://localhost:3000/dashboard`
> - **Metrics (Bar Chart, 7×7 Confusion Matrix, OvR ROC, Loss Curve):** `http://localhost:3000/metrics`
> - **Admin Console (Live Model Hot-Swap & RBAC):** `http://localhost:3000/admin`
