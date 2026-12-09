"""Stage 2 — Data Cleaning: handles missing values, deduplicates (split, prompt) pairs,
filters prompt length outliers using Tukey's IQR method on char_len and token_len,
normalizes whitespace and control characters, and writes before/after logs.

Missing-value strategy:
- Critical text fields (split, category, prompt, expected_answer, text): rows with
  missing/blank values are dropped because synthetic imputation of prompts or tool
  trajectories would corrupt supervised sequence training.
- Numeric telemetry fields (char_len, digit_count): imputed deterministically from the
  cleaned prompt string when absent or null so downstream feature engineering never fails.
"""

import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

from tokenizer import load_tokenizer

BACKEND_DIR = Path(__file__).resolve().parent.parent
RAW_PATH = BACKEND_DIR / "data" / "raw" / "validated_trajectories.jsonl"
PROCESSED_DIR = BACKEND_DIR / "data" / "processed"
TOKENIZER_PATH = BACKEND_DIR / "artifacts" / "tokenizer.json"

_CTRL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _clean_text(value: str, collapse_whitespace: bool = True) -> str:
    cleaned = _CTRL_CHARS_RE.sub("", str(value))
    if collapse_whitespace:
        return " ".join(cleaned.split())
    return cleaned.strip()


def _iqr_bounds(values: List[int]) -> Tuple[float, float, float, float]:
    arr = np.asarray(values, dtype=np.float64)
    q1 = float(np.percentile(arr, 25))
    q3 = float(np.percentile(arr, 75))
    iqr = q3 - q1
    low = q1 - 1.5 * iqr
    high = q3 + 1.5 * iqr
    return round(q1, 2), round(q3, 2), round(low, 2), round(high, 2)


def run_clean() -> dict:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    tokenizer = load_tokenizer(TOKENIZER_PATH)

    raw_rows: List[dict] = []
    with RAW_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                raw_rows.append(json.loads(line))

    before_counts = Counter(r.get("split", "unknown") for r in raw_rows)

    # Step 2a: Missing-value check & handling + Step 2d: Normalization & type enforcement
    non_null_rows: List[dict] = []
    nulls_removed = 0
    numeric_imputed = 0
    normalized_count = 0

    for row in raw_rows:
        split = row.get("split")
        category = row.get("category")
        prompt = row.get("prompt")
        expected_answer = row.get("expected_answer")
        text = row.get("text")
        expected_calls = row.get("expected_calls")

        if (
            split not in ("train", "val", "test")
            or not isinstance(category, str)
            or not category.strip()
            or not isinstance(prompt, str)
            or not prompt.strip()
            or not isinstance(expected_answer, str)
            or not expected_answer.strip()
            or not isinstance(text, str)
            or "<usr>" not in text
            or "<eos>" not in text
        ):
            nulls_removed += 1
            continue

        norm_prompt = _clean_text(prompt, collapse_whitespace=True)
        norm_answer = _clean_text(expected_answer, collapse_whitespace=True)
        norm_text = _clean_text(text, collapse_whitespace=False)
        norm_category = _clean_text(category, collapse_whitespace=True)

        if norm_prompt != prompt or norm_answer != expected_answer or norm_text != text:
            normalized_count += 1

        char_len = row.get("char_len")
        digit_count = row.get("digit_count")
        if char_len is None or not isinstance(char_len, (int, float)):
            char_len = len(norm_prompt)
            numeric_imputed += 1
        else:
            char_len = int(len(norm_prompt))

        if digit_count is None or not isinstance(digit_count, (int, float)):
            digit_count = len(re.findall(r"\d", norm_prompt))
            numeric_imputed += 1
        else:
            digit_count = int(len(re.findall(r"\d", norm_prompt)))

        calls_list = [str(c).strip() for c in (expected_calls or []) if str(c).strip()]

        non_null_rows.append(
            {
                "split": str(split),
                "category": norm_category,
                "prompt": norm_prompt,
                "expected_calls": calls_list,
                "expected_answer": norm_answer,
                "text": norm_text,
                "char_len": char_len,
                "digit_count": digit_count,
            }
        )

    # Step 2b: Deduplicate exact (split, prompt) pairs
    deduped_rows: List[dict] = []
    seen_keys = set()
    duplicates_removed = 0

    for row in non_null_rows:
        key = (row["split"], row["prompt"])
        if key in seen_keys:
            duplicates_removed += 1
            continue
        seen_keys.add(key)
        deduped_rows.append(row)

    # Step 2c: IQR outlier detection & removal on prompt char_len and token_len
    for row in deduped_rows:
        row["token_len"] = int(len(tokenizer.encode(row["prompt"]).ids))

    char_q1, char_q3, char_low, char_high = _iqr_bounds([r["char_len"] for r in deduped_rows])
    tok_q1, tok_q3, tok_low, tok_high = _iqr_bounds([r["token_len"] for r in deduped_rows])

    cleaned_rows: List[dict] = []
    outliers_removed = 0
    sample_outliers: List[dict] = []

    for row in deduped_rows:
        char_out = row["char_len"] < char_low or row["char_len"] > char_high
        tok_out = row["token_len"] < tok_low or row["token_len"] > tok_high
        if char_out or tok_out:
            outliers_removed += 1
            if len(sample_outliers) < 10:
                sample_outliers.append(
                    {
                        "split": row["split"],
                        "category": row["category"],
                        "prompt": row["prompt"],
                        "char_len": row["char_len"],
                        "token_len": row["token_len"],
                    }
                )
            continue
        cleaned_rows.append(row)

    after_counts = Counter(r["split"] for r in cleaned_rows)

    out_jsonl = PROCESSED_DIR / "cleaned_trajectories.jsonl"
    with out_jsonl.open("w", encoding="utf-8") as f:
        for row in cleaned_rows:
            f.write(json.dumps(row) + "\n")

    summary: Dict[str, object] = {
        "cleaned_at": datetime.now(timezone.utc).isoformat(),
        "before_total": len(raw_rows),
        "after_total": len(cleaned_rows),
        "before_by_split": {s: int(before_counts.get(s, 0)) for s in ("train", "val", "test")},
        "after_by_split": {s: int(after_counts.get(s, 0)) for s in ("train", "val", "test")},
        "nulls_removed": nulls_removed,
        "numeric_imputed": numeric_imputed,
        "duplicates_removed": duplicates_removed,
        "normalized_rows": normalized_count,
        "iqr_bounds": {
            "char_len": {"q1": char_q1, "q3": char_q3, "low": char_low, "high": char_high},
            "token_len": {"q1": tok_q1, "q3": tok_q3, "low": tok_low, "high": tok_high},
        },
        "outliers_removed": outliers_removed,
        "sample_outliers": sample_outliers,
    }

    summary_path = PROCESSED_DIR / "cleaning_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(
        f"[clean] Before: {summary['before_total']} -> After: {summary['after_total']} "
        f"(nulls={nulls_removed}, dupes={duplicates_removed}, outliers={outliers_removed}, "
        f"normalized={normalized_count})"
    )
    print(f"[clean] IQR char_len=[{char_low}, {char_high}], token_len=[{tok_low}, {tok_high}]")
    return summary


if __name__ == "__main__":
    run_clean()
