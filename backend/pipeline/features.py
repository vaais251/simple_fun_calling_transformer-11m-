"""Stage 3 — Feature Engineering: fits 3 distinct transformations strictly on the
training split to prevent data leakage and persists them for inference:
  1) Verifies/wraps the custom Digit-Split Byte-Level BPE tokenizer (artifacts/tokenizer.json).
  2) Fits LabelEncoder + OneHotEncoder on the 7 tool-routing categories (artifacts/label_encoders.joblib).
  3) Fits StandardScaler on 5 numeric prompt telemetry features (artifacts/telemetry_scaler.joblib).
"""

import json
import re
from pathlib import Path
from typing import Dict, List, Tuple

import joblib
import numpy as np
from sklearn.preprocessing import LabelEncoder, OneHotEncoder, StandardScaler

from tokenizer import SPECIAL_TOKENS, load_tokenizer

BACKEND_DIR = Path(__file__).resolve().parent.parent
CLEANED_PATH = BACKEND_DIR / "data" / "processed" / "cleaned_trajectories.jsonl"
FALLBACK_TRAIN_PATH = BACKEND_DIR / "data" / "train.jsonl"
ARTIFACTS_DIR = BACKEND_DIR / "artifacts"
TOKENIZER_PATH = ARTIFACTS_DIR / "tokenizer.json"
ENCODERS_PATH = ARTIFACTS_DIR / "label_encoders.joblib"
SCALER_PATH = ARTIFACTS_DIR / "telemetry_scaler.joblib"

CATEGORIES: List[str] = [
    "calc",
    "compound_interest",
    "lookup_price",
    "multi_step",
    "no_tool",
    "pct_change",
    "stats",
]

TELEMETRY_FEATURE_NAMES: List[str] = [
    "char_len",
    "token_len",
    "word_count",
    "digit_count",
    "has_symbol",
]

_SYMBOL_RE = re.compile(r"[\$%\+\-\*/=\(\)]")


def extract_telemetry_features(prompt: str, tokenizer) -> List[float]:
    """Extract 5 numeric telemetry features for a single prompt."""
    clean = prompt.strip()
    char_len = float(len(clean))
    token_len = float(len(tokenizer.encode(clean).ids))
    word_count = float(len(clean.split()))
    digit_count = float(len(re.findall(r"\d", clean)))
    has_symbol = 1.0 if _SYMBOL_RE.search(clean) else 0.0
    return [char_len, token_len, word_count, digit_count, has_symbol]


def score_ood_zscore(
    prompt: str,
    tokenizer,
    scaler: StandardScaler,
    threshold: float = 3.5,
) -> Dict[str, object]:
    """Compute standardized z-scores for a prompt and flag out-of-distribution inputs."""
    raw_vec = extract_telemetry_features(prompt, tokenizer)
    X = np.asarray([raw_vec], dtype=np.float64)
    z_vec = scaler.transform(X)[0]
    max_abs_z = float(np.max(np.abs(z_vec)))

    return {
        "features": {name: round(val, 3) for name, val in zip(TELEMETRY_FEATURE_NAMES, raw_vec)},
        "z_scores": {name: round(float(z), 3) for name, z in zip(TELEMETRY_FEATURE_NAMES, z_vec)},
        "max_abs_zscore": round(max_abs_z, 3),
        "ood_flag": bool(max_abs_z > threshold),
    }


def _load_train_rows() -> List[dict]:
    rows: List[dict] = []
    if CLEANED_PATH.exists():
        with CLEANED_PATH.open("r", encoding="utf-8") as f:
            for line in f:
                row = json.loads(line)
                if row.get("split") == "train":
                    rows.append(row)
        return rows

    with FALLBACK_TRAIN_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            row["split"] = "train"
            rows.append(row)
    return rows


def verify_tokenizer_artifact(tokenizer_path: Path = TOKENIZER_PATH) -> Tuple[object, dict]:
    """Transformer 1: Verify custom Digit-Split Byte-Level BPE tokenizer integrity."""
    tok = load_tokenizer(tokenizer_path)
    for expected_id, special_tok in enumerate(SPECIAL_TOKENS):
        actual_id = tok.token_to_id(special_tok)
        if actual_id != expected_id:
            raise ValueError(
                f"Tokenizer special token mismatch for {special_tok}: got {actual_id}, expected {expected_id}"
            )
    digit_check = tok.encode("2026").tokens
    return tok, {
        "vocab_size": tok.get_vocab_size(),
        "special_tokens_verified": len(SPECIAL_TOKENS),
        "digit_split_sample_2026": digit_check,
    }


def run_features() -> dict:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    tokenizer, tok_info = verify_tokenizer_artifact(TOKENIZER_PATH)

    train_rows = _load_train_rows()
    if not train_rows:
        raise RuntimeError("No training rows found for feature engineering.")

    # Transformer 2: LabelEncoder + OneHotEncoder (fit strictly on train split)
    train_categories = [r["category"] for r in train_rows]
    label_encoder = LabelEncoder()
    label_encoder.fit(train_categories)

    one_hot_encoder = OneHotEncoder(
        categories=[list(label_encoder.classes_)],
        sparse_output=False,
        handle_unknown="ignore",
    )
    one_hot_encoder.fit(np.asarray(train_categories).reshape(-1, 1))

    encoder_bundle = {
        "label_encoder": label_encoder,
        "one_hot_encoder": one_hot_encoder,
        "categories": list(label_encoder.classes_),
    }
    joblib.dump(encoder_bundle, ENCODERS_PATH)

    # Transformer 3: StandardScaler on 5 prompt telemetry features (fit strictly on train split)
    X_train = np.asarray(
        [extract_telemetry_features(r["prompt"], tokenizer) for r in train_rows],
        dtype=np.float64,
    )
    scaler = StandardScaler()
    scaler.fit(X_train)
    joblib.dump(scaler, SCALER_PATH)

    summary = {
        "train_rows_fit": len(train_rows),
        "tokenizer": tok_info,
        "categories": list(label_encoder.classes_),
        "telemetry_features": TELEMETRY_FEATURE_NAMES,
        "scaler_mean": [round(float(v), 3) for v in scaler.mean_],
        "scaler_std": [round(float(v), 3) for v in scaler.scale_],
        "artifacts_saved": [str(ENCODERS_PATH.name), str(SCALER_PATH.name)],
    }
    print(f"[features] Complete -> {summary}")
    return summary


if __name__ == "__main__":
    run_features()
