"""
Chunk 2: PyTorch Dataset, Causal (x, y) Shifting, Selective -100 Loss Masking,
and DataLoader Factory for the Mini-Transformer Tool-Calling Agent.
"""

import json
from pathlib import Path
from typing import List, Tuple

import torch
from torch.utils.data import DataLoader, Dataset

from tokenizer import SPECIAL_TOKENS, load_tokenizer

# -----------------------------------------------------------------------------
# Protocol Token IDs (guaranteed by Chunk 1 sanity checks)
# -----------------------------------------------------------------------------
PAD_ID = 0
UNK_ID = 1
USR_ID = 2
CALL_ID = 3
END_CALL_ID = 4
OBS_ID = 5
END_OBS_ID = 6
ANS_ID = 7
END_ANS_ID = 8
EOS_ID = 9

IGNORE_INDEX = -100  # PyTorch nn.CrossEntropyLoss default ignore_index


def build_trainable_mask(token_ids: List[int]) -> List[bool]:
    """
    Given a token ID sequence (BEFORE shifting), returns a boolean list of the
    same length where True means: 'the model is responsible for predicting this
    token when it appears as a target y[t]'.

    Trainable spans (True):
      - <call> ... </call>
      - <ans>  ... </ans>
      - <eos>

    Masked spans (False -> becomes -100 in y):
      - <usr>  ...  (user prompt)
      - <obs>  ... </obs>  (Python-injected tool output)
      - <pad>  ...  (right padding)
    """
    mask: List[bool] = []
    in_trainable_span = False

    for tid in token_ids:
        if tid in (CALL_ID, ANS_ID):
            # Opening tag starts a model-generated span (tag itself IS trained)
            in_trainable_span = True
            mask.append(True)
        elif tid in (END_CALL_ID, END_ANS_ID):
            # Closing tag ends the span (tag itself IS trained)
            mask.append(True)
            in_trainable_span = False
        elif tid == EOS_ID:
            # Model must learn to emit <eos> right after </ans>
            mask.append(True)
            in_trainable_span = False
        elif tid in (USR_ID, OBS_ID, END_OBS_ID, PAD_ID):
            # Prompt, injected observation, and padding are NEVER trained
            in_trainable_span = False
            mask.append(False)
        else:
            # Regular content token: trained iff we are inside <call> or <ans>
            mask.append(in_trainable_span)

    return mask


class AgentDataset(Dataset):
    """
    Pre-tokenizes a JSONL trajectory split into contiguous (N, max_seq_len - 1)
    int64 tensors for fast, zero-bottleneck PyTorch training.
    """

    def __init__(
        self,
        jsonl_path: Path,
        tokenizer_path: Path = Path("artifacts/tokenizer.json"),
        max_seq_len: int = 192,
    ) -> None:
        self.jsonl_path = Path(jsonl_path)
        self.max_seq_len = max_seq_len
        self.tokenizer = load_tokenizer(tokenizer_path)

        # Verify protocol IDs match the loaded tokenizer before touching any data
        for expected_id, tok in enumerate(SPECIAL_TOKENS):
            assert self.tokenizer.token_to_id(tok) == expected_id, (
                f"Tokenizer mismatch for {tok}: expected {expected_id}"
            )

        xs: List[List[int]] = []
        ys: List[List[int]] = []
        self.categories: List[str] = []  # kept for debugging & stratified inspection
        self.truncated_count = 0

        with self.jsonl_path.open("r", encoding="utf-8") as f:
            for line in f:
                row = json.loads(line)
                ids = self.tokenizer.encode(row["text"]).ids

                # 1. Track truncation (should ideally be 0 for max_seq_len=192)
                if len(ids) > max_seq_len:
                    self.truncated_count += 1
                    ids = ids[:max_seq_len]

                # 2. Right-pad to fixed length max_seq_len
                pad_len = max_seq_len - len(ids)
                if pad_len > 0:
                    ids = ids + [PAD_ID] * pad_len

                # 3. Compute token-level trainable mask BEFORE causal shift
                train_mask = build_trainable_mask(ids)

                # 4. Causal next-token shift:
                #    x has positions 0 .. max_seq_len - 2  (length = 191)
                #    y has positions 1 .. max_seq_len - 1  (length = 191)
                x = ids[:-1]
                y = [
                    target_id if keep else IGNORE_INDEX
                    for target_id, keep in zip(ids[1:], train_mask[1:])
                ]

                xs.append(x)
                ys.append(y)
                self.categories.append(row.get("category", "unknown"))

        # Stack into contiguous PyTorch LongTensors -> shape: (N, max_seq_len - 1)
        self.x = torch.tensor(xs, dtype=torch.long)
        self.y = torch.tensor(ys, dtype=torch.long)

        if self.truncated_count > 0:
            print(
                f"[WARNING] {self.truncated_count} sequences in {self.jsonl_path.name} "
                f"exceeded max_seq_len={max_seq_len} and were truncated."
            )

    def __len__(self) -> int:
        return self.x.size(0)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, torch.Tensor]:
        # Pure tensor indexing in RAM -> microseconds per batch
        return self.x[idx], self.y[idx]


def create_dataloaders(
    train_path: Path = Path("data/train.jsonl"),
    val_path: Path = Path("data/val.jsonl"),
    tokenizer_path: Path = Path("artifacts/tokenizer.json"),
    max_seq_len: int = 192,
    batch_size: int = 64,
) -> Tuple[DataLoader, DataLoader]:
    """Builds train (shuffled) and val (deterministic) PyTorch DataLoaders."""
    train_ds = AgentDataset(train_path, tokenizer_path, max_seq_len=max_seq_len)
    val_ds = AgentDataset(val_path, tokenizer_path, max_seq_len=max_seq_len)

    use_pin_memory = torch.cuda.is_available()

    train_loader = DataLoader(
        train_ds,
        batch_size=batch_size,
        shuffle=True,          # randomize batch order every epoch
        drop_last=False,       # keep final partial batch
        num_workers=0,         # tensors already live in RAM
        pin_memory=use_pin_memory,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=batch_size,
        shuffle=False,         # deterministic validation order
        drop_last=False,
        num_workers=0,
        pin_memory=use_pin_memory,
    )
    return train_loader, val_loader


# -----------------------------------------------------------------------------
# Karpathy-Style Visual & Automated Sanity Checks
# -----------------------------------------------------------------------------
def inspect_example(ds: AgentDataset, idx: int, max_rows: int = 45) -> None:
    """Prints token-by-token (x[t] -> y[t]) alignment so we can visually verify boundaries."""
    x, y = ds[idx]
    tok = ds.tokenizer
    print(f"\n=== Inspecting Row #{idx} | category='{ds.categories[idx]}' ===")
    print(f"{'pos':>3} | {'x[t] (input)':<16} | {'y[t] (target)':<16} | status")
    print("-" * 62)

    printed = 0
    for t in range(x.size(0)):
        x_id = x[t].item()
        y_id = y[t].item()
        # Stop printing once we are deep into trailing <pad> tokens
        if x_id == PAD_ID and y_id == IGNORE_INDEX:
            print(f"  ... ({x.size(0) - t} trailing <pad> positions omitted)")
            break

        x_str = tok.id_to_token(x_id)
        if y_id == IGNORE_INDEX:
            raw_next = tok.id_to_token(x[t + 1].item()) if t + 1 < x.size(0) else "<pad>"
            y_str = f"({raw_next})"
            status = "MASKED (-100)"
        else:
            y_str = tok.id_to_token(y_id)
            status = "TRAIN  <---"

        print(f"{t:>3} | {x_str:<16} | {y_str:<16} | {status}")
        printed += 1
        if printed >= max_rows:
            print("  ... (output truncated for readability)")
            break


def run_sanity_checks() -> None:
    train_loader, val_loader = create_dataloaders(batch_size=64)
    train_ds: AgentDataset = train_loader.dataset  # type: ignore
    val_ds: AgentDataset = val_loader.dataset      # type: ignore

    print(f"Train samples: {len(train_ds):,} | Val samples: {len(val_ds):,}")
    print(f"Train tensor shapes: x={tuple(train_ds.x.shape)}, y={tuple(train_ds.y.shape)}, dtype={train_ds.x.dtype}")

    # 1. Verify one batch from DataLoader
    xb, yb = next(iter(train_loader))
    print(f"Single batch shapes: xb={tuple(xb.shape)}, yb={tuple(yb.shape)}")
    assert xb.shape == (64, 191) and yb.shape == (64, 191)

    # 2. Automated Masking Invariants across ALL 30,000 training rows
    y_all = train_ds.y
    for forbidden_id, name in [(PAD_ID, "<pad>"), (USR_ID, "<usr>"), (OBS_ID, "<obs>"), (END_OBS_ID, "</obs>")]:
        leaks = (y_all == forbidden_id).sum().item()
        assert leaks == 0, f"LOSS LEAK! Found {leaks} unmasked {name} tokens in y!"

    for required_id, name in [
        (CALL_ID, "<call>"), (END_CALL_ID, "</call>"),
        (ANS_ID, "<ans>"), (END_ANS_ID, "</ans>"), (EOS_ID, "<eos>"),
    ]:
        count = (y_all == required_id).sum().item()
        assert count > 0, f"MISSING TARGET! Found 0 unmasked {name} tokens in y!"

    # Every single row must have >= 1 trainable token (otherwise CrossEntropyLoss returns NaN!)
    trainable_per_row = (y_all != IGNORE_INDEX).sum(dim=1)
    assert (trainable_per_row > 0).all(), "Found a row with ZERO trainable tokens (would cause NaN loss)!"

    avg_trainable = trainable_per_row.float().mean().item()
    non_pad_per_row = (train_ds.x != PAD_ID).sum(dim=1).float().mean().item()
    print(
        f"Avg non-pad tokens/row: {non_pad_per_row:.1f} | "
        f"Avg trainable targets/row: {avg_trainable:.1f} "
        f"({100.0 * avg_trainable / non_pad_per_row:.1f}% of non-pad tokens)"
    )
    print("ALL MASKING INVARIANTS PASSED!")

    # 3. Visually inspect 1 single-step, 1 multi-step, and 1 no-tool trajectory
    for target_cat in ("calc", "multi_step", "no_tool"):
        if target_cat in train_ds.categories:
            idx = train_ds.categories.index(target_cat)
            inspect_example(train_ds, idx, max_rows=80)


if __name__ == "__main__":
    run_sanity_checks()
