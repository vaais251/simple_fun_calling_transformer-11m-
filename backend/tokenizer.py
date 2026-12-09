"""
Chunk 1: Custom Byte-Level BPE Tokenizer with Individual Digit Splitting.
Trains strictly on data/train.jsonl and saves to artifacts/tokenizer.json.
"""

import json
import re
from pathlib import Path
from typing import Iterator

from tokenizers import Tokenizer, decoders, models, pre_tokenizers, trainers

# -----------------------------------------------------------------------------
# 1. Fixed Special Token Protocol (IDs 0 through 9)
#    Order matters! BpeTrainer assigns IDs in this exact list order.
# -----------------------------------------------------------------------------
SPECIAL_TOKENS = [
    "<pad>",   # 0: padding to fixed sequence length (ignored in loss)
    "<unk>",   # 1: unknown fallback
    "<usr>",   # 2: start of user prompt (ignored in loss)
    "<call>",  # 3: model starts tool call (TRAINED)
    "</call>", # 4: model ends tool call -> triggers Python execution (TRAINED)
    "<obs>",   # 5: Python injects tool output (ignored in loss)
    "</obs>",  # 6: end of injected observation (ignored in loss)
    "<ans>",   # 7: model starts final answer (TRAINED)
    "</ans>",  # 8: model ends final answer (TRAINED)
    "<eos>",   # 9: end of sequence -> stops generation (TRAINED)
]

# Precompile regex to strip special tokens ONLY during BPE merge training
# so BPE doesn't waste vocabulary slots merging "<", "call", ">", etc.
_SPECIAL_TAG_PATTERN = re.compile("|".join(re.escape(tok) for tok in SPECIAL_TOKENS))


def stream_training_texts(jsonl_path: Path) -> Iterator[str]:
    """Yields raw text lines from train.jsonl with protocol tags stripped."""
    with jsonl_path.open("r", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            # Replace protocol tags with space so adjacent words don't glue together
            cleaned = _SPECIAL_TAG_PATTERN.sub(" ", row["text"])
            yield cleaned


def train_tokenizer(
    train_path: Path,
    save_path: Path,
    vocab_size: int = 2048,
    min_frequency: int = 2,
) -> Tokenizer:
    """Builds, trains, and saves a from-scratch Byte-Level BPE tokenizer."""
    # Initialize an empty BPE model
    tokenizer = Tokenizer(models.BPE(unk_token="<unk>"))

    # Pre-tokenizer pipeline (runs left-to-right BEFORE BPE merges):
    #   1) Digits(individual_digits=True): turns "105" -> "1", "0", "5"
    #   2) ByteLevel(add_prefix_space=False): maps bytes to printable symbols
    #      and marks leading spaces with 'Ġ', WITHOUT injecting a fake space
    #      right after <usr> or <call>.
    tokenizer.pre_tokenizer = pre_tokenizers.Sequence([
        pre_tokenizers.Digits(individual_digits=True),
        pre_tokenizers.ByteLevel(add_prefix_space=False),
    ])

    # Decoder reverses ByteLevel ('Ġ' -> ' ') so decode() gives clean text back
    tokenizer.decoder = decoders.ByteLevel()

    # Configure BPE training:
    # - special_tokens are locked into IDs 0..9
    # - initial_alphabet ensures all 256 byte-level symbols exist (zero <unk> on any UTF-8 text)
    trainer = trainers.BpeTrainer(
        vocab_size=vocab_size,
        min_frequency=min_frequency,
        special_tokens=SPECIAL_TOKENS,
        initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
    )

    tokenizer.train_from_iterator(stream_training_texts(train_path), trainer=trainer)

    save_path.parent.mkdir(parents=True, exist_ok=True)
    tokenizer.save(str(save_path))
    return tokenizer


def load_tokenizer(path: Path = Path("artifacts/tokenizer.json")) -> Tokenizer:
    """Loads the saved tokenizer for Dataset, Training, and Inference scripts."""
    return Tokenizer.from_file(str(path))


def run_sanity_checks(tokenizer: Tokenizer, train_path: Path) -> None:
    """Verifies special token IDs, digit splitting, exact round-trip, and sequence lengths."""
    print(f"Vocab size: {tokenizer.get_vocab_size()}")

    # 1. Verify exact special token IDs (0..9)
    print("\n--- 1. Special Token IDs ---")
    for expected_id, tok in enumerate(SPECIAL_TOKENS):
        actual_id = tokenizer.token_to_id(tok)
        assert actual_id == expected_id, f"Mismatch for {tok}: got {actual_id}, expected {expected_id}"
        print(f"  {actual_id}: {tok}")

    # 2. Inspect tokenization on a real row from train.jsonl
    with train_path.open("r", encoding="utf-8") as f:
        sample_row = json.loads(f.readline())
    sample_text = sample_row["text"]

    encoded = tokenizer.encode(sample_text)
    decoded = tokenizer.decode(encoded.ids, skip_special_tokens=False)

    print("\n--- 2. Sample Encoding Inspection ---")
    print("Original:", sample_text)
    print(f"Num tokens: {len(encoded.ids)}")
    print("Tokens:", encoded.tokens)
    print("IDs:   ", encoded.ids)

    # 3. Verify round-trip lossless reconstruction
    assert decoded == sample_text, f"\nRound-trip mismatch!\nExpected: {sample_text}\nGot:      {decoded}"
    print("\n--- 3. Round-Trip Check: PASSED (exact string match) ---")

    # 4. Verify individual digit splitting explicitly
    num_tokens = tokenizer.encode("105, 106, 83, 174, 191").tokens
    print("\n--- 4. Digit Split Check ---")
    print("'105, 106, 83, 174, 191' ->", num_tokens)

    # 5. Measure sequence lengths across train.jsonl to verify max_seq_len = 192
    lengths = []
    with train_path.open("r", encoding="utf-8") as f:
        for line in f:
            text = json.loads(line)["text"]
            lengths.append(len(tokenizer.encode(text).ids))

    lengths.sort()
    n = len(lengths)
    over_192 = sum(1 for L in lengths if L > 192)
    print("\n--- 5. Train Sequence Length Distribution ---")
    print(f"  Total sequences: {n}")
    print(f"  Min: {lengths[0]} | Median: {lengths[n // 2]} | P99: {lengths[int(n * 0.99)]} | Max: {lengths[-1]}")
    print(f"  Sequences > 192 tokens: {over_192}")


if __name__ == "__main__":
    train_file = Path("data/train.jsonl")
    out_file = Path("artifacts/tokenizer.json")

    print("Training custom Byte-Level BPE tokenizer on data/train.jsonl...")
    tok = train_tokenizer(train_file, out_file, vocab_size=2048, min_frequency=2)
    print(f"Saved tokenizer to {out_file}\n")

    # Reload from disk to confirm persistence works identically
    tok_reloaded = load_tokenizer(out_file)
    run_sanity_checks(tok_reloaded, train_file)
