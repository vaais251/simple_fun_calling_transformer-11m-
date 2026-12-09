"""Stage 1 — Data Gathering: fetches live market quotes from Binance's public API
(with graceful local fallback), validates all raw trajectories with Pydantic,
logs rejected records, and persists validated raw data to disk and MongoDB."""

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Literal

import httpx
from pydantic import BaseModel, Field, ValidationError, field_validator

from db import raw_records_col

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
ARTIFACTS_DIR = BACKEND_DIR / "artifacts"


class RawTrajectoryRecord(BaseModel):
    split: Literal["train", "val", "test"]
    category: str = Field(min_length=1)
    prompt: str = Field(min_length=3)
    expected_calls: List[str]
    expected_answer: str = Field(min_length=1)
    text: str = Field(min_length=10)

    @field_validator("text")
    @classmethod
    def must_have_protocol_tags(cls, value: str) -> str:
        if "<usr>" not in value or "<eos>" not in value:
            raise ValueError("Trajectory text must contain <usr> and <eos> tags")
        return value


def fetch_live_market_quotes() -> dict:
    """Fetch live BTC/ETH quotes from Binance public API, falling back to saved asset prices."""
    prices = json.loads((ARTIFACTS_DIR / "asset_prices.json").read_text(encoding="utf-8"))
    source = "local_snapshot"

    try:
        with httpx.Client(timeout=4.0) as client:
            for ticker, symbol in [("BTC", "BTCUSDT"), ("ETH", "ETHUSDT")]:
                resp = client.get(
                    "https://api.binance.com/api/v3/ticker/price",
                    params={"symbol": symbol},
                )
                resp.raise_for_status()
                prices[ticker] = f"{float(resp.json()['price']):.2f}"
        source = "binance_public_api"
    except Exception as exc:
        print(f"[gather] Live API unreachable ({exc}); using local price snapshot.")

    return {
        "source": source,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "prices": prices,
    }


def run_gather(mongo_sample_limit: int = 1500) -> dict:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    quotes = fetch_live_market_quotes()
    (RAW_DIR / "market_quotes.json").write_text(json.dumps(quotes, indent=2), encoding="utf-8")

    valid_records, rejected_logs = [], []
    out_raw_jsonl = RAW_DIR / "validated_trajectories.jsonl"

    with out_raw_jsonl.open("w", encoding="utf-8") as out_f:
        for split in ("train", "val", "test"):
            src_path = DATA_DIR / f"{split}.jsonl"
            with src_path.open("r", encoding="utf-8") as in_f:
                for line_no, line in enumerate(in_f, 1):
                    try:
                        payload = json.loads(line)
                        payload["split"] = split
                        rec = RawTrajectoryRecord(**payload)
                        dumped = rec.model_dump()
                        dumped["char_len"] = len(rec.prompt)
                        dumped["digit_count"] = len(re.findall(r"\d", rec.prompt))
                        out_f.write(json.dumps(dumped) + "\n")
                        valid_records.append(dumped)
                    except (json.JSONDecodeError, ValidationError) as exc:
                        rejected_logs.append({"split": split, "line": line_no, "error": str(exc)})

    (RAW_DIR / "rejected_records.json").write_text(
        json.dumps(rejected_logs, indent=2), encoding="utf-8"
    )

    raw_records_col.delete_many({})
    if valid_records:
        raw_records_col.insert_many(valid_records[:mongo_sample_limit])

    summary = {
        "quote_source": quotes["source"],
        "valid_count": len(valid_records),
        "rejected_count": len(rejected_logs),
        "mongo_inserted": min(len(valid_records), mongo_sample_limit),
    }
    print(f"[gather] Complete -> {summary}")
    return summary


if __name__ == "__main__":
    run_gather()
