from pathlib import Path

import torch

from dataset import END_CALL_ID, EOS_ID
from model import MiniTransformerLM
from tokenizer import load_tokenizer


def load_agent_model(
    ckpt_path=Path("artifacts/best_model.pt"),
    tokenizer_path=Path("artifacts/tokenizer.json"),
    device=None,
):
    if device is None:
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    ckpt = torch.load(ckpt_path, map_location=device, weights_only=True)
    model = MiniTransformerLM(**ckpt["config"]).to(device)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    tokenizer = load_tokenizer(tokenizer_path)
    return model, tokenizer, device


@torch.no_grad()
def generate_until_stop(
    model,
    token_ids,
    stop_ids=(END_CALL_ID, EOS_ID),
    max_new_tokens=96,
    device="cpu",
):
    ids = list(token_ids)

    for _ in range(max_new_tokens):
        if len(ids) >= model.max_seq_len:
            break

        x = torch.tensor([ids], dtype=torch.long, device=device)  # (1, T)
        logits, _, _ = model(x)                                   # (1, T, vocab_size)
        next_id = logits[0, -1, :].argmax(dim=-1).item()          # greedy next token
        ids.append(next_id)

        if next_id in stop_ids:
            break

    return ids
import re
import time

from dataset import CALL_ID
from tools import execute_tool_call

_ANS_PATTERN = re.compile(r"<ans>(.*?)</ans>", re.DOTALL)


def run_agent(model, tokenizer, prompt, device="cpu", max_tool_steps=3, return_attn=False):
    t0 = time.perf_counter()
    ids = tokenizer.encode(f"<usr>{prompt}").ids
    steps = []

    for _ in range(max_tool_steps + 1):
        ids = generate_until_stop(model, ids, device=device)

        if ids[-1] == EOS_ID or len(ids) >= model.max_seq_len:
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

            # Inject <obs>result</obs> directly into context and let the Transformer resume
            ids.extend(tokenizer.encode(f"<obs>{obs}</obs>").ids)
        else:
            break

    raw_text = tokenizer.decode(ids, skip_special_tokens=False)
    ans_match = _ANS_PATTERN.search(raw_text)
    final_answer = ans_match.group(1).strip() if ans_match else ""

    attn_matrix, tokens = None, None
    if return_attn:
        with torch.no_grad():
            x = torch.tensor([ids[: model.max_seq_len]], dtype=torch.long, device=device)
            _, _, attn = model(x, return_attn=True)
        attn_matrix = attn[0].cpu().tolist()  # (n_heads, T, T)
        tokens = [tokenizer.id_to_token(tid) for tid in ids[: model.max_seq_len]]

    return {
        "prompt": prompt,
        "steps": steps,
        "final_answer": final_answer,
        "raw_text": raw_text,
        "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        "tokens": tokens,
        "attention_matrix": attn_matrix,
    }
