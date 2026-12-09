"""Stage 5 — Model Evaluation & MongoDB Persistence: evaluates both v2_11.5M and
v1_3.7M on the held-out test split (default stratified 350 rows on CPU, or all
3,000 rows with --full), computes scikit-learn Accuracy, Precision, Recall, F1,
7x7 Confusion Matrix, and One-vs-Rest ROC curves from Transformer decision logits,
merges official 3,000-row benchmarks + training loss curves, and saves versioned
reports into MongoDB model_metrics."""

import argparse
import json
import random
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

import numpy as np
import torch
import torch.nn.functional as F
from sklearn.metrics import (
    accuracy_score,
    auc,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_curve,
)
from sklearn.preprocessing import label_binarize

from dataset import ANS_ID, CALL_ID, END_CALL_ID, EOS_ID
from db import metrics_col
from pipeline.features import CATEGORIES
from pipeline.model import MODEL_REGISTRY, ModelService, infer_category_from_steps
from tools import execute_tool_call

BACKEND_DIR = Path(__file__).resolve().parent.parent
TEST_PATH = BACKEND_DIR / "data" / "test.jsonl"

SINGLE_TOOLS = ["calc", "compound_interest", "lookup_price", "pct_change", "stats"]


def _load_stratified_test_sample(sample_size: int = 350, seed: int = 42, full: bool = False) -> List[dict]:
    by_cat: Dict[str, List[dict]] = defaultdict(list)
    all_rows: List[dict] = []
    with TEST_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            all_rows.append(row)
            by_cat[row["category"]].append(row)

    if full or sample_size >= len(all_rows):
        return all_rows

    rng = random.Random(seed)
    per_cat = max(1, sample_size // len(CATEGORIES))
    sampled: List[dict] = []
    for cat in CATEGORIES:
        bucket = list(by_cat.get(cat, []))
        rng.shuffle(bucket)
        sampled.extend(bucket[:per_cat])

    rng.shuffle(sampled)
    return sampled


def _downsample_roc_points(fpr: np.ndarray, tpr: np.ndarray, max_points: int = 30) -> List[dict]:
    n = len(fpr)
    if n <= max_points:
        idxs = list(range(n))
    else:
        idxs = sorted(set(np.linspace(0, n - 1, max_points, dtype=int).tolist()))
    return [{"fpr": round(float(fpr[i]), 4), "tpr": round(float(tpr[i]), 4)} for i in idxs]


@torch.no_grad()
def _score_row_and_predict(service: ModelService, prompt: str, tool_first_ids: Dict[str, int]):
    """Run greedy inference on one unseen prompt and extract calibrated 7-class
    routing probabilities from the Transformer's softmax decision logits."""
    model = service.model
    tokenizer = service.tokenizer
    device = service.device

    base_ids = tokenizer.encode(f"<usr>{prompt.strip()}").ids
    if len(base_ids) >= model.max_seq_len - 4:
        base_ids = base_ids[: model.max_seq_len - 4]

    # Decision point 1: right after <usr>{prompt} -> P(<ans>) vs P(<call>)
    x0 = torch.tensor([base_ids], dtype=torch.long, device=device)
    logits0, _, _ = model(x0)
    probs0 = F.softmax(logits0[0, -1, :], dim=-1)
    first_pred_id = int(torch.argmax(probs0).item())
    p_no_tool = float(probs0[ANS_ID].item())
    p_call = float(probs0[CALL_ID].item())

    # Decision point 2: right after <call> -> first token of tool name
    x1 = torch.tensor([base_ids + [CALL_ID]], dtype=torch.long, device=device)
    logits1, _, _ = model(x1)
    probs1 = F.softmax(logits1[0, -1, :], dim=-1)
    raw_tool_probs = {t: float(probs1[tid].item()) for t, tid in tool_first_ids.items()}
    tool_sum = sum(raw_tool_probs.values()) + 1e-12

    # Fast exact routing inference: we only need the tool-call decision tokens
    # (stop as soon as <ans> is emitted instead of decoding full prose answers).
    steps: List[dict] = []
    p_second_call = 0.0

    if first_pred_id == CALL_ID:
        # Generate only the first <call> ... </call> span
        ids = base_ids + [CALL_ID]
        ids, _ = service._generate_with_probs(
            model,
            ids,
            stop_ids=(END_CALL_ID, ANS_ID, EOS_ID),
            max_new_tokens=48,
        )
        if ids and ids[-1] == END_CALL_ID:
            call_str = tokenizer.decode(
                ids[len(base_ids) + 1 : -1], skip_special_tokens=True
            ).strip()
            ok, obs = execute_tool_call(call_str)
            steps.append({"call": call_str, "obs": obs, "ok": ok})
            ids.extend(tokenizer.encode(f"<obs>{obs}</obs>").ids)
            if len(ids) < model.max_seq_len:
                # Decision point 3: right after first </obs> -> P(second <call>) = multi_step signal
                x_obs = torch.tensor([ids], dtype=torch.long, device=device)
                logits_obs, _, _ = model(x_obs)
                probs_obs = F.softmax(logits_obs[0, -1, :], dim=-1)
                next_after_obs = int(torch.argmax(probs_obs).item())
                p_obs_call = float(probs_obs[CALL_ID].item())
                p_obs_ans = float(probs_obs[ANS_ID].item())
                p_second_call = p_obs_call / (p_obs_call + p_obs_ans + 1e-12)
                if next_after_obs == CALL_ID:
                    steps.append({"call": "second_step()", "obs": "", "ok": True})

    pred_cat = infer_category_from_steps(steps)

    # Assemble 7-class probability vector normalized to sum to 1.0
    class_probs: Dict[str, float] = {}
    class_probs["no_tool"] = p_no_tool

    # Allocate p_call across the 5 single-tool heads, splitting multi_step mass using p_second_call
    for tool_name in SINGLE_TOOLS:
        base_tool_p = p_call * (raw_tool_probs[tool_name] / tool_sum)
        class_probs[tool_name] = base_tool_p * (1.0 - p_second_call)
    class_probs["multi_step"] = p_call * p_second_call

    vec = np.asarray([max(class_probs[c], 1e-9) for c in CATEGORIES], dtype=np.float64)
    vec = vec / vec.sum()
    return pred_cat, vec


def evaluate_version(version: str, rows: List[dict]) -> dict:
    service = ModelService()
    status = service.load_startup_artifacts(version)
    spec = MODEL_REGISTRY[version]

    tool_first_ids = {
        tool: service.tokenizer.encode(f"{tool}(").ids[0] for tool in SINGLE_TOOLS
    }

    y_true: List[str] = []
    y_pred: List[str] = []
    y_score_list: List[np.ndarray] = []

    for row in rows:
        pred_cat, prob_vec = _score_row_and_predict(service, row["prompt"], tool_first_ids)
        y_true.append(row["category"])
        y_pred.append(pred_cat)
        y_score_list.append(prob_vec)

    y_score = np.vstack(y_score_list)

    acc = float(accuracy_score(y_true, y_pred))
    prec_macro = float(precision_score(y_true, y_pred, labels=CATEGORIES, average="macro", zero_division=0))
    rec_macro = float(recall_score(y_true, y_pred, labels=CATEGORIES, average="macro", zero_division=0))
    f1_macro = float(f1_score(y_true, y_pred, labels=CATEGORIES, average="macro", zero_division=0))

    prec_per = precision_score(y_true, y_pred, labels=CATEGORIES, average=None, zero_division=0)
    rec_per = recall_score(y_true, y_pred, labels=CATEGORIES, average=None, zero_division=0)
    f1_per = f1_score(y_true, y_pred, labels=CATEGORIES, average=None, zero_division=0)
    support_per = [int(sum(1 for t in y_true if t == c)) for c in CATEGORIES]

    per_class = {
        cat: {
            "precision": round(float(prec_per[i]), 4),
            "recall": round(float(rec_per[i]), 4),
            "f1": round(float(f1_per[i]), 4),
            "support": support_per[i],
        }
        for i, cat in enumerate(CATEGORIES)
    }

    cm = confusion_matrix(y_true, y_pred, labels=CATEGORIES)

    # One-vs-Rest ROC curves per class
    y_bin = label_binarize(y_true, classes=CATEGORIES)
    roc_classes: Dict[str, dict] = {}
    aucs: List[float] = []
    for idx, cat in enumerate(CATEGORIES):
        if y_bin[:, idx].sum() == 0 or y_bin[:, idx].sum() == len(y_true):
            roc_auc = 0.0
            points = [{"fpr": 0.0, "tpr": 0.0}, {"fpr": 1.0, "tpr": 1.0}]
        else:
            fpr, tpr, _ = roc_curve(y_bin[:, idx], y_score[:, idx])
            roc_auc = float(auc(fpr, tpr))
            points = _downsample_roc_points(fpr, tpr, max_points=30)
        aucs.append(roc_auc)
        roc_classes[cat] = {"auc": round(roc_auc, 4), "points": points}

    macro_auc = round(float(np.mean(aucs)), 4)

    # Merge official 3,000-row benchmark and training loss curve from Colab artifacts
    eval_report = json.loads(Path(spec["eval_report_path"]).read_text(encoding="utf-8"))
    training_history = json.loads(Path(spec["history_path"]).read_text(encoding="utf-8"))

    doc = {
        "model_version": version,
        "label": spec["label"],
        "param_count": status["param_count"],
        "architecture": status["architecture"],
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "eval_sample_size": len(rows),
        "classification_metrics": {
            "accuracy": round(acc, 4),
            "precision_macro": round(prec_macro, 4),
            "recall_macro": round(rec_macro, 4),
            "f1_macro": round(f1_macro, 4),
            "per_class": per_class,
        },
        "confusion_matrix": {
            "labels": CATEGORIES,
            "matrix": cm.tolist(),
        },
        "roc_curves": {
            "macro_auc": macro_auc,
            "classes": roc_classes,
        },
        "benchmark_3000": {
            "total_samples": eval_report.get("total_samples", 3000),
            "overall": eval_report.get("overall", {}),
            "by_category": eval_report.get("by_category", {}),
        },
        "training_history": training_history,
    }

    metrics_col.delete_many({"model_version": version})
    metrics_col.insert_one(dict(doc))

    print(
        f"[evaluate] {version} ({len(rows)} unseen rows) -> "
        f"acc={doc['classification_metrics']['accuracy']:.4f}, "
        f"f1_macro={doc['classification_metrics']['f1_macro']:.4f}, "
        f"macro_auc={macro_auc:.4f} | 3k_answer_acc={doc['benchmark_3000']['overall'].get('answer_acc')}%"
    )
    return doc


def run_evaluate(sample_size: int = 350, full: bool = False) -> Dict[str, dict]:
    rows = _load_stratified_test_sample(sample_size=sample_size, full=full)
    results = {}
    for version in ("v2_11.5M", "v1_3.7M"):
        results[version] = evaluate_version(version, rows)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Stage 5 — Evaluate v2 and v1 models on held-out test set.")
    parser.add_argument("--sample-size", type=int, default=350, help="Stratified sample size (default: 350)")
    parser.add_argument("--full", action="store_true", help="Evaluate all 3,000 test rows")
    args = parser.parse_args()
    run_evaluate(sample_size=args.sample_size, full=args.full)
