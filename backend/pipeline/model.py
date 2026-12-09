"""Stage 4 — Model Registry & Inference Service: loads the from-scratch PyTorch
Mini-Transformer once at FastAPI startup, computes genuine token-level confidence
scores and OOD telemetry flags, supports attention extraction, and allows live
admin hot-swapping between v2_11.5M and v1_3.7M."""

import math
import re
import threading
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import joblib
import torch
import torch.nn.functional as F

from dataset import ANS_ID, CALL_ID, END_CALL_ID, EOS_ID
from model import MiniTransformerLM
from pipeline.features import (
    CATEGORIES,
    ENCODERS_PATH,
    SCALER_PATH,
    score_ood_zscore,
)
from tokenizer import load_tokenizer
from tools import execute_tool_call

BACKEND_DIR = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = BACKEND_DIR / "artifacts"

_ANS_PATTERN = re.compile(r"<ans>(.*?)</ans>", re.DOTALL)
_TOOL_NAME_PATTERN = re.compile(r"^\s*([a-z_]+)\s*\(")

MODEL_REGISTRY: Dict[str, Dict[str, object]] = {
    "v2_11.5M": {
        "name": "Tera (11M)",
        "label": "Tera (11M) — Scaled Transformer",
        "ckpt_path": ARTIFACTS_DIR / "best_model.pt",
        "tokenizer_path": ARTIFACTS_DIR / "tokenizer.json",
        "eval_report_path": ARTIFACTS_DIR / "eval_report.json",
        "history_path": ARTIFACTS_DIR / "training_history.json",
    },
    "v1_3.7M": {
        "name": "Luna (3M)",
        "label": "Luna (3M) — Baseline Transformer",
        "ckpt_path": ARTIFACTS_DIR / "v1_baseline" / "best_model.pt",
        "tokenizer_path": ARTIFACTS_DIR / "v1_baseline" / "tokenizer.json",
        "eval_report_path": ARTIFACTS_DIR / "v1_baseline" / "eval_report.json",
        "history_path": ARTIFACTS_DIR / "v1_baseline" / "training_history.json",
    },
}

DEFAULT_MODEL_VERSION = "v2_11.5M"


def infer_category_from_steps(steps: List[dict]) -> str:
    """Map executed tool call sequence onto one of the 7 FinAgent categories."""
    if not steps:
        return "no_tool"
    if len(steps) >= 2:
        return "multi_step"
    first_call = steps[0].get("call", "")
    match = _TOOL_NAME_PATTERN.match(first_call)
    if match and match.group(1) in CATEGORIES:
        return match.group(1)
    return "no_tool"


class ModelService:
    """Thread-safe singleton managing the active Transformer checkpoint and scalers."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.active_version: Optional[str] = None
        self.model: Optional[MiniTransformerLM] = None
        self.tokenizer = None
        self.param_count: int = 0
        self.architecture: Dict[str, object] = {}
        self.telemetry_scaler = None
        self.label_encoders = None
        self._cache: Dict[str, Dict[str, object]] = {}

    def _load_version_into_cache(self, version: str) -> Dict[str, object]:
        if version not in MODEL_REGISTRY:
            raise ValueError(
                f"Unknown model version '{version}'. Choose from {list(MODEL_REGISTRY.keys())}."
            )
        if version in self._cache:
            return self._cache[version]

        spec = MODEL_REGISTRY[version]
        ckpt_path = Path(spec["ckpt_path"])
        tok_path = Path(spec["tokenizer_path"])

        if not ckpt_path.exists() or not tok_path.exists():
            raise FileNotFoundError(f"Missing model artifacts for '{version}': {ckpt_path}")

        ckpt = torch.load(ckpt_path, map_location=self.device, weights_only=True)
        model = MiniTransformerLM(**ckpt["config"]).to(self.device)
        model.load_state_dict(ckpt["model_state_dict"])
        model.eval()
        tokenizer = load_tokenizer(tok_path)
        param_count = int(sum(p.numel() for p in model.parameters()))

        entry = {
            "model": model,
            "tokenizer": tokenizer,
            "param_count": param_count,
            "architecture": dict(model.config),
        }
        self._cache[version] = entry
        return entry

    def load_startup_artifacts(self, version: str = DEFAULT_MODEL_VERSION) -> dict:
        """Load the model checkpoint and joblib preprocessors once at startup."""
        with self._lock:
            if SCALER_PATH.exists():
                self.telemetry_scaler = joblib.load(SCALER_PATH)
            if ENCODERS_PATH.exists():
                self.label_encoders = joblib.load(ENCODERS_PATH)
            return self.reload_model(version)

    def reload_model(self, version: str) -> dict:
        """Hot-swap the default active model between registered versions."""
        with self._lock:
            entry = self._load_version_into_cache(version)
            self.model = entry["model"]
            self.tokenizer = entry["tokenizer"]
            self.active_version = version
            self.param_count = int(entry["param_count"])
            self.architecture = dict(entry["architecture"])
            if self.telemetry_scaler is None and SCALER_PATH.exists():
                self.telemetry_scaler = joblib.load(SCALER_PATH)
            if self.label_encoders is None and ENCODERS_PATH.exists():
                self.label_encoders = joblib.load(ENCODERS_PATH)

        return self.get_status()

    def get_status(self) -> dict:
        with self._lock:
            return {
                "active_version": self.active_version,
                "name": MODEL_REGISTRY[self.active_version]["name"] if self.active_version else None,
                "label": MODEL_REGISTRY[self.active_version]["label"] if self.active_version else None,
                "param_count": self.param_count,
                "architecture": self.architecture,
                "device": str(self.device),
                "available_versions": list(MODEL_REGISTRY.keys()),
                "models": [
                    {"version": ver, "name": spec["name"], "label": spec["label"]}
                    for ver, spec in MODEL_REGISTRY.items()
                ],
                "scalers_loaded": self.telemetry_scaler is not None and self.label_encoders is not None,
            }

    @torch.no_grad()
    def _generate_with_probs(
        self,
        model: MiniTransformerLM,
        token_ids: List[int],
        stop_ids: Tuple[int, ...] = (END_CALL_ID, EOS_ID),
        max_new_tokens: int = 96,
    ) -> Tuple[List[int], List[float]]:
        ids = list(token_ids)
        probs: List[float] = []

        for _ in range(max_new_tokens):
            if len(ids) >= model.max_seq_len:
                break
            x = torch.tensor([ids], dtype=torch.long, device=self.device)
            logits, _, _ = model(x)
            step_probs = F.softmax(logits[0, -1, :], dim=-1)
            max_prob, next_tok = torch.max(step_probs, dim=-1)
            next_id = int(next_tok.item())
            ids.append(next_id)
            probs.append(float(max_prob.item()))
            if next_id in stop_ids:
                break

        return ids, probs

    @torch.no_grad()
    def predict(
        self,
        prompt: str,
        return_attn: bool = False,
        max_tool_steps: int = 3,
        version: Optional[str] = None,
    ) -> dict:
        clean_prompt = " ".join(prompt.strip().split())
        if not clean_prompt:
            raise ValueError("Prompt must not be empty.")

        with self._lock:
            if self.model is None or self.tokenizer is None:
                self.load_startup_artifacts(DEFAULT_MODEL_VERSION)
            target_version = version or self.active_version
            entry = self._load_version_into_cache(target_version)
            model = entry["model"]
            tokenizer = entry["tokenizer"]
            scaler = self.telemetry_scaler

        t0 = time.perf_counter()
        ids = tokenizer.encode(f"<usr>{clean_prompt}").ids
        if len(ids) >= model.max_seq_len - 4:
            ids = ids[: model.max_seq_len - 4]

        steps: List[dict] = []
        generated_probs: List[float] = []

        for _ in range(max_tool_steps + 1):
            ids, step_probs = self._generate_with_probs(model, ids)
            generated_probs.extend(step_probs)

            if not ids or ids[-1] == EOS_ID or len(ids) >= model.max_seq_len:
                break

            if ids[-1] == END_CALL_ID and len(steps) < max_tool_steps:
                if CALL_ID in ids:
                    last_call_idx = len(ids) - 1 - ids[::-1].index(CALL_ID)
                    call_str = tokenizer.decode(
                        ids[last_call_idx + 1 : -1], skip_special_tokens=True
                    ).strip()
                else:
                    call_str = ""

                ok, obs = execute_tool_call(call_str)
                steps.append({"call": call_str, "obs": obs, "ok": ok})
                obs_ids = tokenizer.encode(f"<obs>{obs}</obs>").ids
                ids.extend(obs_ids)
                if len(ids) >= model.max_seq_len:
                    ids = ids[: model.max_seq_len]
                    break
            else:
                break

        raw_text = tokenizer.decode(ids, skip_special_tokens=False)
        ans_match = _ANS_PATTERN.search(raw_text)
        final_answer = ans_match.group(1).strip() if ans_match else ""
        if not final_answer:
            # Graceful fallback if max_seq_len truncated before </ans>
            if "<ans>" in raw_text:
                final_answer = raw_text.split("<ans>", 1)[1].replace("<eos>", "").strip()
            else:
                final_answer = "Unable to generate a complete answer for this prompt."

        if generated_probs:
            log_sum = sum(math.log(max(p, 1e-12)) for p in generated_probs)
            confidence = round(float(math.exp(log_sum / len(generated_probs))), 4)
        else:
            confidence = 0.0

        predicted_category = infer_category_from_steps(steps)

        if scaler is not None:
            ood_info = score_ood_zscore(clean_prompt, tokenizer, scaler)
            ood_flag = bool(ood_info["ood_flag"])
            ood_zscore = float(ood_info["max_abs_zscore"])
        else:
            ood_flag = False
            ood_zscore = 0.0

        tokens: Optional[List[str]] = None
        attention_matrix: Optional[List[List[List[float]]]] = None
        if return_attn:
            seq_ids = ids[: model.max_seq_len]
            x = torch.tensor([seq_ids], dtype=torch.long, device=self.device)
            _, _, attn = model(x, return_attn=True)
            attention_matrix = [
                [[round(val, 4) for val in row] for row in head]
                for head in attn[0].cpu().tolist()
            ]
            tokens = [tokenizer.id_to_token(tid) for tid in seq_ids]

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)

        return {
            "prompt": clean_prompt,
            "model_version": target_version,
            "predicted_category": predicted_category,
            "steps": steps,
            "final_answer": final_answer,
            "confidence": confidence,
            "ood_flag": ood_flag,
            "ood_zscore": ood_zscore,
            "latency_ms": latency_ms,
            "raw_text": raw_text,
            "tokens": tokens,
            "attention_matrix": attention_matrix,
        }


model_service = ModelService()
