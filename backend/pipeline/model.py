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

from dataset import ANS_ID, CALL_ID, END_ANS_ID, END_CALL_ID, EOS_ID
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
_SPECIAL_TAG_SET = {
    "<pad>",
    "<unk>",
    "<usr>",
    "<call>",
    "</call>",
    "<obs>",
    "</obs>",
    "<ans>",
    "</ans>",
    "<eos>",
}


def _decode_single_token(tokenizer, tid: int) -> Tuple[str, str]:
    """Return (raw_bpe_token, human_readable_display) for a single token ID."""
    raw = tokenizer.id_to_token(tid) or ""
    if raw in _SPECIAL_TAG_SET:
        return raw, raw
    decoded = tokenizer.decode([tid], skip_special_tokens=False)
    return raw, decoded if decoded else raw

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
        tokenizer=None,
        collect_trace: bool = False,
        top_k: int = 5,
        step_offset: int = 0,
        initial_segment: str = "other",
    ) -> Tuple[List[int], List[float], List[dict], str]:
        ids = list(token_ids)
        probs: List[float] = []
        trace_steps: List[dict] = []
        current_segment = initial_segment

        for _ in range(max_new_tokens):
            if len(ids) >= model.max_seq_len:
                break
            x = torch.tensor([ids], dtype=torch.long, device=self.device)
            logits, _, _ = model(x)
            step_logits = logits[0, -1, :]
            step_probs = F.softmax(step_logits, dim=-1)
            max_prob, next_tok = torch.max(step_probs, dim=-1)
            next_id = int(next_tok.item())

            if next_id == CALL_ID:
                step_segment = "call"
                current_segment = "call"
            elif next_id == END_CALL_ID:
                step_segment = "call"
                current_segment = "other"
            elif next_id == ANS_ID:
                step_segment = "ans"
                current_segment = "ans"
            elif next_id == END_ANS_ID:
                step_segment = "ans"
                current_segment = "other"
            elif next_id == EOS_ID:
                step_segment = "eos"
                current_segment = "other"
            else:
                step_segment = current_segment

            if collect_trace and tokenizer is not None:
                k = min(top_k, int(step_probs.shape[-1]))
                top_probs, top_ids = torch.topk(step_probs, k=k)
                entropy = float(
                    -(step_probs * torch.log2(step_probs.clamp(min=1e-12))).sum().item()
                )
                top_candidates = []
                top_sum = 0.0
                for rank_idx in range(k):
                    cand_id = int(top_ids[rank_idx].item())
                    cand_prob = float(top_probs[rank_idx].item())
                    cand_logit = float(step_logits[cand_id].item())
                    raw_tok, disp_tok = _decode_single_token(tokenizer, cand_id)
                    top_sum += cand_prob
                    top_candidates.append(
                        {
                            "rank": rank_idx + 1,
                            "token_id": cand_id,
                            "token": raw_tok,
                            "display": disp_tok,
                            "prob": round(cand_prob, 6),
                            "logit": round(cand_logit, 3),
                            "selected": cand_id == next_id,
                        }
                    )
                chosen_raw, chosen_disp = _decode_single_token(tokenizer, next_id)
                trace_steps.append(
                    {
                        "step_index": step_offset + len(trace_steps),
                        "position": len(ids),
                        "kind": "model",
                        "segment": step_segment,
                        "chosen_id": next_id,
                        "chosen_token": chosen_raw,
                        "chosen_display": chosen_disp,
                        "chosen_prob": round(float(max_prob.item()), 6),
                        "entropy": round(entropy, 4),
                        "other_prob": round(max(0.0, 1.0 - top_sum), 6),
                        "top_k": top_candidates,
                    }
                )

            ids.append(next_id)
            probs.append(float(max_prob.item()))
            if next_id in stop_ids:
                break

        return ids, probs, trace_steps, current_segment

    @torch.no_grad()
    def predict(
        self,
        prompt: str,
        return_attn: bool = False,
        return_token_trace: bool = True,
        top_k: int = 5,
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
            architecture = dict(entry["architecture"])
            scaler = self.telemetry_scaler

        t0 = time.perf_counter()
        ids = tokenizer.encode(f"<usr>{clean_prompt}").ids
        if len(ids) >= model.max_seq_len - 4:
            ids = ids[: model.max_seq_len - 4]

        prompt_tokens: Optional[List[dict]] = None
        if return_token_trace:
            prompt_tokens = []
            for tid in ids:
                raw_tok, disp_tok = _decode_single_token(tokenizer, int(tid))
                prompt_tokens.append(
                    {"token_id": int(tid), "token": raw_tok, "display": disp_tok}
                )

        steps: List[dict] = []
        generated_probs: List[float] = []
        token_trace: List[dict] = []
        current_segment = "other"

        for _ in range(max_tool_steps + 1):
            ids, step_probs, seg_trace, current_segment = self._generate_with_probs(
                model,
                ids,
                tokenizer=tokenizer,
                collect_trace=return_token_trace,
                top_k=top_k,
                step_offset=len(token_trace),
                initial_segment=current_segment,
            )
            generated_probs.extend(step_probs)
            if return_token_trace:
                token_trace.extend(seg_trace)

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
                obs_start_pos = len(ids)
                ids.extend(obs_ids)
                if len(ids) >= model.max_seq_len:
                    allowed = max(0, model.max_seq_len - obs_start_pos)
                    obs_ids = obs_ids[:allowed]
                    ids = ids[: model.max_seq_len]
                if return_token_trace:
                    injected = []
                    for tid in obs_ids:
                        raw_tok, disp_tok = _decode_single_token(tokenizer, int(tid))
                        injected.append(
                            {"token_id": int(tid), "token": raw_tok, "display": disp_tok}
                        )
                    token_trace.append(
                        {
                            "step_index": len(token_trace),
                            "position": obs_start_pos,
                            "kind": "tool_injection",
                            "segment": "obs",
                            "tool_call": call_str,
                            "tool_obs": obs,
                            "tool_ok": ok,
                            "injected_tokens": injected,
                        }
                    )
                if len(ids) >= model.max_seq_len:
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
            "architecture": architecture,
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
            "prompt_tokens": prompt_tokens,
            "token_trace": token_trace if return_token_trace else None,
        }


model_service = ModelService()
