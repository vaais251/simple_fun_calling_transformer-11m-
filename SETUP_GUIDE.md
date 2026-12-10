# FinAgent Studio — Step-by-Step Setup & Viva Guide

> **Who is this guide for?**  
> Anyone setting up **FinAgent Studio** on a Windows computer for the first time — even if you are not very technical. Just follow the steps in order and copy-paste each command.

---

## Before You Start: What You Need from Shahid (via Gmail / Google Drive)

GitHub has all the code, **except** private config files and large AI model files. Make sure you downloaded these from the email / Google Drive link sent to you:

1. **GitHub Repo Link:** `https://github.com/vaais251/simple_fun_calling_transformer-11m-`
2. **Private Files Pack** (either as one ZIP file `finagent_share_pack.zip` or as individual files):
   - `.env` (for the `backend` folder — connects to the shared cloud MongoDB Atlas database, so **you do NOT need to install MongoDB**)
   - `.env.local` (for the `frontend` folder)
   - `best_model.pt` (**~45 MB** — the main **Tera 11.5M** AI model)
   - `best_model.pt` (**~15 MB** — the baseline **Luna 3.7M** AI model)
   - *(Optional bonus)* `market_quotes.json` and `cleaning_summary.json`

---

## Step 1 — Install 3 Free Programs (One-Time Only)

Install these three tools on your Windows computer:

1. **Git** — Download & install with default settings:  
   https://git-scm.com/downloads/win
2. **Node.js (LTS version, 20 or newer)** — Download & install with default settings:  
   https://nodejs.org/
3. **`uv` (Python Manager — automatically installs Python 3.13 for you):**
   - Press the **Windows Key**, type **PowerShell**, and click **Windows PowerShell**.
   - Copy, paste, and press **Enter**:
     ```powershell
     powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
     ```
   - **Important:** Close PowerShell completely and open a **brand-new** PowerShell window so Windows recognizes `uv`, `git`, and `node`.

### Quick Check
Run these 3 commands in your new PowerShell window. Each one should print a version number (no red errors):
```powershell
git --version
node -v
uv --version
```

---

## Step 2 — Download the Project from GitHub

In PowerShell, go to your Desktop (or any folder you like) and clone the project:

```powershell
cd $HOME\Desktop
git clone https://github.com/vaais251/simple_fun_calling_transformer-11m-.git
cd simple_fun_calling_transformer-11m-
```

You now have a folder called **`simple_fun_calling_transformer-11m-`** on your Desktop containing `backend` and `frontend`.

---

## Step 3 — Put the Private Files in the Right Folders

### Option A — If You Received `finagent_share_pack.zip` (Easiest!)
1. Copy `finagent_share_pack.zip` into the `simple_fun_calling_transformer-11m-` folder.
2. Right-click `finagent_share_pack.zip` → click **Extract All...**
3. Make sure the destination ends with `...\simple_fun_calling_transformer-11m-` (NOT `...\finagent_share_pack`), then click **Extract** (click **Replace** if asked).
4. Delete `finagent_share_pack.zip` afterward so it stays clean.

### Option B — If You Received the Files Individually
Place each file in the **exact** folder shown below (check the file sizes carefully so you do not swap the two `.pt` files!):

```text
simple_fun_calling_transformer-11m-/
├── backend/
│   ├── .env                              <-- Paste backend .env here
│   └── artifacts/
│       ├── best_model.pt                 <-- Paste the LARGER (~45 MB) .pt file here
│       └── v1_baseline/
│           └── best_model.pt             <-- Paste the SMALLER (~15 MB) .pt file here
└── frontend/
    └── .env.local                        <-- Paste frontend .env.local here
```

> **Tip:** If Windows hid the dot-filename or renamed `.env` to `env.txt`, make sure the filename is literally `.env` (for backend) and `.env.local` (for frontend). In PowerShell, you can verify with:
> ```powershell
> Test-Path backend\.env
> Test-Path frontend\.env.local
> Test-Path backend\artifacts\best_model.pt
> Test-Path backend\artifacts\v1_baseline\best_model.pt
> ```
> All **4** commands MUST print **`True`**.

---

## Step 4 — Install Project Dependencies (One-Time Only)

### 4A. Install Backend (Python + PyTorch + FastAPI)
From inside `simple_fun_calling_transformer-11m-`:
```powershell
cd backend
uv sync
```
*(Wait 1–3 minutes while `uv` downloads Python 3.13, PyTorch, FastAPI, etc. Only needed once.)*

### 4B. Install Frontend (Next.js + React)
Go back to the project root and install frontend packages:
```powershell
cd ..\frontend
npm install
```
*(Wait 1–2 minutes. Only needed once.)*

---

## Step 5 — Run the Project (Do This Every Time You Want to Use or Demo It)

You need **TWO PowerShell windows** open at the same time — **do not close either window** while using the website.

### Window 1 — Start the AI Backend (Port 8000)
```powershell
cd $HOME\Desktop\simple_fun_calling_transformer-11m-\backend
uv run uvicorn main:app --reload --host 0.0.0.0 --port 8000
```
Wait until you see:
```text
INFO:     Application startup complete.
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
```

### Window 2 — Start the Frontend Website (Port 3000)
Open a **second** PowerShell window and run:
```powershell
cd $HOME\Desktop\simple_fun_calling_transformer-11m-\frontend
npm run dev
```
Wait until you see:
```text
✓ Ready in ...
- Local: http://localhost:3000
```

### Open the App in Chrome or Edge
Go to: **http://localhost:3000**

*(To stop the app later, press `Ctrl + C` in both PowerShell windows.)*

---

## Step 6 — Viva Demo Cheat Sheet

### Login Accounts (Already Created in Shared Database)

| Role | Email | Password | What It Can Access |
|---|---|---|---|
| **Admin** | `admin@finagent.local` | `Admin@12345` | Everything + `/admin` (User Roles, Global Logs, Live Model Switching) |
| **Normal User** | `demo@finagent.local` | `Demo@12345` | `/dashboard` & `/metrics` (blocked from `/admin` to prove RBAC security) |

### Pages to Show the Examiner
1. **Home (SSG):** http://localhost:3000
2. **Documentation (SSG):** http://localhost:3000/docs
3. **Leaderboard (ISR):** http://localhost:3000/leaderboard
4. **Live AI Dashboard (CSR):** http://localhost:3000/dashboard
5. **Model Metrics & Charts (CSR):** http://localhost:3000/metrics
6. **Admin Panel & Live Model Hot-Swap (RBAC):** http://localhost:3000/admin
7. **API Docs (Swagger):** http://localhost:8000/docs

### 7 Ready-to-Paste Demo Prompts (Covers Every Tool + Refusal)
Copy-paste these into the Dashboard prompt box during your viva:

| Category | Demo Prompt | Expected Behavior |
|---|---|---|
| **Calculator (`calc`)** | `What is (420 - 85) * 3?` | Calls `calc((420 - 85) * 3)` → `1005` |
| **Compound Interest** | `If I invest 5000 at 7.5% for 10 years, what is the final amount?` | Calls `compound_interest(5000, 7.5, 10)` |
| **Percentage Change** | `What is the percentage change from 180 to 228.50?` | Calls `pct_change(180, 228.50)` |
| **Stock / Crypto Price** | `What is the price of Apple?` | Calls `lookup_price(AAPL)` |
| **Statistics (`stats`)** | `Find the statistics for 12, 45, 78, 91, 34` | Calls `stats(12, 45, 78, 91, 34)` |
| **Multi-Step Tool Chain** | `How much would 5 shares of AAPL cost?` | Calls `lookup_price(AAPL)` then `calc(...)` |
| **Safe Refusal (`no_tool`)** | `What is the capital of France?` | Refuses without hallucinating a tool call |

---

## Optional — Getting Latest Code Updates from Shahid

If Shahid pushes new code changes before the viva, open PowerShell inside the project folder and run:
```powershell
cd $HOME\Desktop\simple_fun_calling_transformer-11m-
git pull origin main
```

---

## Troubleshooting (Common Issues & Fixes)

| Error / Problem | Cause | Quick Fix |
|---|---|---|
| `'uv' is not recognized` | PowerShell wasn't restarted after installing `uv` | Close PowerShell and open a brand-new window. |
| `FileNotFoundError: Missing model artifacts` | One of the `.pt` files is missing or in the wrong folder | Re-check Step 3 using the 4 `Test-Path` commands. |
| `ServerSelectionTimeoutError` or MongoDB timeout | Your Wi-Fi IP is blocked by MongoDB Atlas | Ask Shahid to open MongoDB Atlas → **Network Access** → allow `0.0.0.0/0` (Allow Access from Anywhere). |
| Website opens, but Login / Predict fails with Network Error | Backend window isn't running or `frontend\.env.local` is missing | Make sure Window 1 (`uvicorn`) is running on port `8000` and `frontend\.env.local` has `NEXT_PUBLIC_API_URL=http://localhost:8000`. |
| `Address already in use` (port 8000 or 3000) | Another terminal is already running the server | Close old PowerShell windows and try again. |
| Cleaning Summary card is blank on `/metrics` | Optional `cleaning_summary.json` wasn't copied | Either copy `cleaning_summary.json` into `backend\data\processed\` OR run `uv run python generate_agent_dataset.py` then `uv run python -m pipeline.gather` and `uv run python -m pipeline.clean` inside `backend\`. |
