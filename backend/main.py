"""FinAgent Studio FastAPI Application: exposes public metadata & auth routes,
JWT-protected Transformer inference, prediction CRUD, ML metrics, and RBAC
admin management routes."""

import json
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from bson import ObjectId
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from pymongo.errors import DuplicateKeyError

from auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_admin,
    serialize_user,
    verify_password,
)
from config import settings
from db import init_db_indexes, metrics_col, predictions_col, users_col
from pipeline.model import DEFAULT_MODEL_VERSION, MODEL_REGISTRY, model_service
from schemas import (
    ModelReloadRequest,
    PredictionRecordOut,
    PredictionUpdateRequest,
    PredictRequest,
    PredictResponse,
    RegisterRequest,
    RoleUpdateRequest,
    TokenResponse,
    UserOut,
    VisualizeResponse,
)

BACKEND_DIR = Path(__file__).resolve().parent
ASSET_PRICES_PATH = BACKEND_DIR / "artifacts" / "asset_prices.json"
MARKET_QUOTES_PATH = BACKEND_DIR / "data" / "raw" / "market_quotes.json"
CLEANING_SUMMARY_PATH = BACKEND_DIR / "data" / "processed" / "cleaning_summary.json"

TOOL_CATALOG = [
    {
        "name": "calc",
        "signature": "calc(expr)",
        "description": "Safely evaluates arithmetic expressions (+, -, *, /, **) using Python's AST.",
        "example": "calc((420 - 85) * 3)",
    },
    {
        "name": "compound_interest",
        "signature": "compound_interest(principal, rate_pct, years)",
        "description": "Computes annual compound growth A = P * (1 + r/100)^t.",
        "example": "compound_interest(5000, 7.5, 10)",
    },
    {
        "name": "pct_change",
        "signature": "pct_change(old_val, new_val)",
        "description": "Calculates signed percentage change from an initial value to a new value.",
        "example": "pct_change(180, 228.50)",
    },
    {
        "name": "lookup_price",
        "signature": "lookup_price(ticker)",
        "description": "Looks up exact asset prices across 15 equities and crypto tickers.",
        "example": "lookup_price(AAPL)",
    },
    {
        "name": "stats",
        "signature": "stats(n1, n2, ...)",
        "description": "Computes mean, median, and population standard deviation for a numeric series.",
        "example": "stats(12, 45, 78, 91, 34)",
    },
]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db_indexes()
    model_service.load_startup_artifacts(DEFAULT_MODEL_VERSION)
    yield


app = FastAPI(
    title="FinAgent Studio API",
    description="From-Scratch Mini-Transformer Tool-Calling Platform with 5-Stage ML Pipeline & RBAC",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    errors = [
        {"field": ".".join(str(loc) for loc in e.get("loc", [])), "message": e.get("msg", "Invalid value")}
        for e in exc.errors()
    ]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": "Validation failed", "errors": errors},
    )


@app.exception_handler(ValueError)
async def value_error_handler(_request: Request, exc: ValueError):
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": str(exc)},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception):
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected internal server error occurred."},
    )


def _serialize_prediction(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "user_id": doc["user_id"],
        "user_email": doc["user_email"],
        "prompt": doc["prompt"],
        "predicted_category": doc["predicted_category"],
        "steps": doc.get("steps", []),
        "final_answer": doc["final_answer"],
        "confidence": doc["confidence"],
        "ood_flag": bool(doc.get("ood_flag", False)),
        "ood_zscore": float(doc.get("ood_zscore", 0.0)),
        "model_version": doc["model_version"],
        "latency_ms": float(doc.get("latency_ms", 0.0)),
        "note": doc.get("note", ""),
        "tags": doc.get("tags", []),
        "bookmarked": bool(doc.get("bookmarked", False)),
        "user_verdict": doc.get("user_verdict"),
        "created_at": doc["created_at"],
    }


def _parse_object_id(raw_id: str) -> ObjectId:
    if not ObjectId.is_valid(raw_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid ID format")
    return ObjectId(raw_id)


# ---------------------------------------------------------------------------
# Public Routes
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health_check():
    status_info = model_service.get_status()
    return {
        "status": "ok",
        "active_model": status_info["active_version"],
        "model_name": status_info["name"],
        "model_label": status_info["label"],
        "param_count": status_info["param_count"],
        "architecture": status_info["architecture"],
        "device": status_info["device"],
        "available_versions": status_info["available_versions"],
        "models": status_info["models"],
    }


@app.get("/api/tools")
def list_tools():
    prices = json.loads(ASSET_PRICES_PATH.read_text(encoding="utf-8"))
    live_quotes = None
    if MARKET_QUOTES_PATH.exists():
        live_quotes = json.loads(MARKET_QUOTES_PATH.read_text(encoding="utf-8"))
    return {
        "tools": TOOL_CATALOG,
        "asset_prices": prices,
        "live_quotes": live_quotes,
    }


@app.get("/api/leaderboard")
def get_leaderboard():
    # Aggregate live user True/False feedback votes per model from MongoDB predictions
    vote_pipeline = [
        {"$match": {"user_verdict": {"$in": ["true", "false"]}}},
        {
            "$group": {
                "_id": {"model_version": "$model_version", "verdict": "$user_verdict"},
                "count": {"$sum": 1},
            }
        },
    ]
    vote_counts: Dict[str, Dict[str, int]] = {}
    for row in predictions_col.aggregate(vote_pipeline):
        ver = row["_id"]["model_version"]
        verdict = row["_id"]["verdict"]
        vote_counts.setdefault(ver, {"true": 0, "false": 0})
        vote_counts[ver][verdict] = int(row["count"])

    entries = []
    for version in ("v2_11.5M", "v1_3.7M"):
        doc = metrics_col.find_one(
            {"model_version": version},
            {"_id": 0},
            sort=[("evaluated_at", -1)],
        )
        if doc:
            votes = vote_counts.get(version, {"true": 0, "false": 0})
            true_v = votes["true"]
            false_v = votes["false"]
            total_v = true_v + false_v
            benchmark_acc = float(doc.get("benchmark_3000", {}).get("overall", {}).get("answer_acc", 0.0))
            human_acc = round((true_v / total_v) * 100.0, 2) if total_v > 0 else None
            # Composite score: 40% static 3,000-row benchmark + 60% live user True/False accuracy
            rank_score = (
                round(benchmark_acc * 0.4 + human_acc * 0.6, 2)
                if human_acc is not None
                else round(benchmark_acc, 2)
            )

            entries.append(
                {
                    "model_version": doc["model_version"],
                    "label": doc.get("label", MODEL_REGISTRY[version]["label"]),
                    "param_count": doc.get("param_count"),
                    "architecture": doc.get("architecture", {}),
                    "evaluated_at": doc.get("evaluated_at"),
                    "eval_sample_size": doc.get("eval_sample_size"),
                    "classification_metrics": {
                        "accuracy": doc["classification_metrics"]["accuracy"],
                        "precision_macro": doc["classification_metrics"]["precision_macro"],
                        "recall_macro": doc["classification_metrics"]["recall_macro"],
                        "f1_macro": doc["classification_metrics"]["f1_macro"],
                    },
                    "macro_auc": doc.get("roc_curves", {}).get("macro_auc"),
                    "benchmark_3000": doc.get("benchmark_3000", {}),
                    "human_feedback": {
                        "true_votes": true_v,
                        "false_votes": false_v,
                        "total_votes": total_v,
                        "human_accuracy": human_acc,
                        "rank_score": rank_score,
                        "rank": 1,
                        "rank_delta": 0,
                    },
                }
            )

    # Determine baseline benchmark rank vs live vote-adjusted rank
    baseline_order = sorted(
        entries,
        key=lambda e: float(e.get("benchmark_3000", {}).get("overall", {}).get("answer_acc", 0.0)),
        reverse=True,
    )
    baseline_rank_map = {e["model_version"]: idx + 1 for idx, e in enumerate(baseline_order)}

    entries.sort(key=lambda e: e["human_feedback"]["rank_score"], reverse=True)
    for idx, entry in enumerate(entries):
        new_rank = idx + 1
        old_rank = baseline_rank_map.get(entry["model_version"], new_rank)
        entry["human_feedback"]["rank"] = new_rank
        entry["human_feedback"]["rank_delta"] = old_rank - new_rank  # +1 means moved up, -1 means moved down

    return {
        "active_version": model_service.active_version,
        "models": entries,
    }


@app.post("/api/visualize", response_model=VisualizeResponse)
def visualize_next_tokens(payload: PredictRequest):
    """Public read-only inference returning step-by-step top-5 token probabilities
    and logits for the GPT-2 style autoregressive visualizer (does not write to DB)."""
    result = model_service.predict(
        payload.prompt,
        return_attn=payload.return_attn,
        return_token_trace=True,
        top_k=5,
        version=payload.model_version,
    )
    return result


@app.post("/api/auth/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest):
    email_norm = payload.email.strip().lower()
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "email": email_norm,
        "password_hash": hash_password(payload.password),
        "role": "user",
        "created_at": now,
    }
    try:
        res = users_col.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )
    doc["_id"] = res.inserted_id
    return serialize_user(doc)


@app.post("/api/auth/token", response_model=TokenResponse)
def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends()):
    email_norm = form_data.username.strip().lower()
    user_doc = users_col.find_one({"email": email_norm})
    if not user_doc or not verify_password(form_data.password, user_doc.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_out = serialize_user(user_doc)
    token = create_access_token(user_out["id"], user_out["email"], user_out["role"])
    return {"access_token": token, "token_type": "bearer", "user": user_out}


# ---------------------------------------------------------------------------
# Authenticated User Routes
# ---------------------------------------------------------------------------


@app.get("/api/auth/me", response_model=UserOut)
def read_current_user(current_user: Dict[str, str] = Depends(get_current_user)):
    return current_user


@app.post("/api/predict", response_model=PredictResponse)
def run_prediction(
    payload: PredictRequest,
    current_user: Dict[str, str] = Depends(get_current_user),
):
    result = model_service.predict(
        payload.prompt,
        return_attn=payload.return_attn,
        return_token_trace=payload.return_token_trace,
        top_k=5,
        version=payload.model_version,
    )
    now = datetime.now(timezone.utc).isoformat()

    record = {
        "user_id": current_user["id"],
        "user_email": current_user["email"],
        "prompt": result["prompt"],
        "predicted_category": result["predicted_category"],
        "steps": result["steps"],
        "final_answer": result["final_answer"],
        "confidence": result["confidence"],
        "ood_flag": result["ood_flag"],
        "ood_zscore": result["ood_zscore"],
        "model_version": result["model_version"],
        "latency_ms": result["latency_ms"],
        "note": "",
        "tags": [],
        "bookmarked": False,
        "user_verdict": None,
        "created_at": now,
    }
    inserted = predictions_col.insert_one(record)

    return {
        "id": str(inserted.inserted_id),
        "created_at": now,
        "user_verdict": None,
        **result,
    }


@app.get("/api/predictions", response_model=List[PredictionRecordOut])
def list_user_predictions(
    category: Optional[str] = Query(default=None),
    bookmarked: Optional[bool] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=25, ge=1, le=100),
    skip: int = Query(default=0, ge=0),
    current_user: Dict[str, str] = Depends(get_current_user),
):
    query: dict = {"user_id": current_user["id"]}
    if category and category != "all":
        query["predicted_category"] = category
    if bookmarked is not None:
        query["bookmarked"] = bookmarked
    if search and search.strip():
        escaped = re.escape(search.strip())
        query["$or"] = [
            {"prompt": {"$regex": escaped, "$options": "i"}},
            {"final_answer": {"$regex": escaped, "$options": "i"}},
            {"note": {"$regex": escaped, "$options": "i"}},
        ]

    cursor = (
        predictions_col.find(query)
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return [_serialize_prediction(doc) for doc in cursor]


@app.get("/api/predictions/{prediction_id}", response_model=PredictionRecordOut)
def get_prediction(
    prediction_id: str,
    current_user: Dict[str, str] = Depends(get_current_user),
):
    oid = _parse_object_id(prediction_id)
    doc = predictions_col.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prediction not found")
    if doc["user_id"] != current_user["id"] and current_user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view this prediction")
    return _serialize_prediction(doc)


@app.put("/api/predictions/{prediction_id}", response_model=PredictionRecordOut)
def update_prediction(
    prediction_id: str,
    payload: PredictionUpdateRequest,
    current_user: Dict[str, str] = Depends(get_current_user),
):
    oid = _parse_object_id(prediction_id)
    doc = predictions_col.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prediction not found")
    if doc["user_id"] != current_user["id"] and current_user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to update this prediction")

    updates = {}
    if payload.note is not None:
        updates["note"] = payload.note.strip()
    if payload.tags is not None:
        updates["tags"] = [t.strip() for t in payload.tags if t.strip()][:10]
    if payload.bookmarked is not None:
        updates["bookmarked"] = payload.bookmarked
    if payload.user_verdict is not None:
        updates["user_verdict"] = payload.user_verdict

    if updates:
        predictions_col.update_one({"_id": oid}, {"$set": updates})
        doc = predictions_col.find_one({"_id": oid})
    return _serialize_prediction(doc)


@app.delete("/api/predictions/{prediction_id}")
def delete_prediction(
    prediction_id: str,
    current_user: Dict[str, str] = Depends(get_current_user),
):
    oid = _parse_object_id(prediction_id)
    doc = predictions_col.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prediction not found")
    if doc["user_id"] != current_user["id"] and current_user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to delete this prediction")

    predictions_col.delete_one({"_id": oid})
    return {"deleted": True, "id": prediction_id}


@app.get("/api/metrics")
def get_model_metrics(
    version: str = Query(default=DEFAULT_MODEL_VERSION),
    _current_user: Dict[str, str] = Depends(get_current_user),
):
    if version not in MODEL_REGISTRY:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown version '{version}'. Valid options: {list(MODEL_REGISTRY.keys())}",
        )

    doc = metrics_col.find_one(
        {"model_version": version},
        {"_id": 0},
        sort=[("evaluated_at", -1)],
    )
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No evaluation metrics found for '{version}'. Run `uv run python -m pipeline.evaluate` first.",
        )

    cleaning_summary = None
    if CLEANING_SUMMARY_PATH.exists():
        cleaning_summary = json.loads(CLEANING_SUMMARY_PATH.read_text(encoding="utf-8"))

    return {
        "metrics": doc,
        "active_version": model_service.active_version,
        "available_versions": list(MODEL_REGISTRY.keys()),
        "cleaning_summary": cleaning_summary,
    }


# ---------------------------------------------------------------------------
# Admin-Only RBAC Routes
# ---------------------------------------------------------------------------


@app.get("/api/admin/users", response_model=List[UserOut])
def admin_list_users(_admin: Dict[str, str] = Depends(require_admin)):
    docs = users_col.find({}).sort("created_at", -1)
    return [serialize_user(doc) for doc in docs]


@app.put("/api/admin/users/{user_id}/role", response_model=UserOut)
def admin_update_user_role(
    user_id: str,
    payload: RoleUpdateRequest,
    admin: Dict[str, str] = Depends(require_admin),
):
    oid = _parse_object_id(user_id)
    if user_id == admin["id"] and payload.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admins cannot demote themselves",
        )
    doc = users_col.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    users_col.update_one({"_id": oid}, {"$set": {"role": payload.role}})
    updated = users_col.find_one({"_id": oid})
    return serialize_user(updated)


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(
    user_id: str,
    admin: Dict[str, str] = Depends(require_admin),
):
    oid = _parse_object_id(user_id)
    if user_id == admin["id"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admins cannot delete their own account",
        )
    res = users_col.delete_one({"_id": oid})
    if res.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return {"deleted": True, "id": user_id}


@app.get("/api/admin/logs")
def admin_list_logs(
    user_email: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    skip: int = Query(default=0, ge=0),
    _admin: Dict[str, str] = Depends(require_admin),
):
    query: dict = {}
    if user_email and user_email.strip():
        query["user_email"] = {"$regex": re.escape(user_email.strip()), "$options": "i"}
    if category and category != "all":
        query["predicted_category"] = category

    total = predictions_col.count_documents(query)
    cursor = (
        predictions_col.find(query)
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return {
        "total": total,
        "limit": limit,
        "skip": skip,
        "logs": [_serialize_prediction(doc) for doc in cursor],
    }


@app.post("/api/admin/model/reload")
def admin_reload_model(
    payload: ModelReloadRequest,
    _admin: Dict[str, str] = Depends(require_admin),
):
    status_info = model_service.reload_model(payload.version)
    return {
        "message": f"Default active model switched to {status_info['name']} ({payload.version})",
        "model": status_info,
    }
