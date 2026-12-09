import json
import math
import time
from pathlib import Path

import torch

from dataset import create_dataloaders
from model import MiniTransformerLM


def get_lr(step, total_steps, max_lr=3e-4, min_lr=3e-5, warmup_ratio=0.05):
    warmup_steps = max(1, int(total_steps * warmup_ratio))
    if step < warmup_steps:
        return max_lr * (step + 1) / warmup_steps
    if step >= total_steps:
        return min_lr
    progress = (step - warmup_steps) / max(1, total_steps - warmup_steps)
    coeff = 0.5 * (1.0 + math.cos(math.pi * progress))
    return min_lr + coeff * (max_lr - min_lr)


@torch.no_grad()
def evaluate(model, val_loader, device, use_amp=True):
    model.eval()
    total_loss, total_samples = 0.0, 0
    for xb, yb in val_loader:
        xb, yb = xb.to(device, non_blocking=True), yb.to(device, non_blocking=True)
        with torch.amp.autocast(device_type="cuda", dtype=torch.float16, enabled=use_amp):
            _, loss, _ = model(xb, yb)
        bs = xb.size(0)
        total_loss += loss.item() * bs
        total_samples += bs
    model.train()
    return total_loss / max(1, total_samples)


def train(
    epochs=12,
    batch_size=64,
    max_lr=3e-4,
    min_lr=3e-5,
    weight_decay=0.05,
    max_grad_norm=1.0,
    seed=42,
):
    torch.manual_seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda"
    print(f"Training Scaled 11.5M Model on: {device} | fp16: {use_amp}")

    train_loader, val_loader = create_dataloaders(batch_size=batch_size)
    model = MiniTransformerLM(
        vocab_size=2048,
        max_seq_len=192,
        d_model=384,
        n_heads=6,
        n_layers=6,
        d_ff=1536,
        dropout=0.15,
    ).to(device)

    optimizer = torch.optim.AdamW(
        model.parameters(), lr=max_lr, betas=(0.9, 0.95), weight_decay=weight_decay
    )
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)

    total_steps = epochs * len(train_loader)
    global_step, best_val_loss, history = 0, float("inf"), []
    ckpt_path = Path("artifacts/best_model.pt")
    history_path = Path("artifacts/training_history.json")

    print(f"Params: {sum(p.numel() for p in model.parameters()):,} | Total steps: {total_steps:,}\n", flush=True)

    for epoch in range(1, epochs + 1):
        t0 = time.time()
        model.train()
        train_loss_sum, train_samples = 0.0, 0

        for xb, yb in train_loader:
            lr = get_lr(global_step, total_steps, max_lr=max_lr, min_lr=min_lr)
            for group in optimizer.param_groups:
                group["lr"] = lr

            xb, yb = xb.to(device, non_blocking=True), yb.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)

            with torch.amp.autocast(device_type="cuda", dtype=torch.float16, enabled=use_amp):
                _, loss, _ = model(xb, yb)

            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_grad_norm)
            scaler.step(optimizer)
            scaler.update()

            bs = xb.size(0)
            train_loss_sum += loss.item() * bs
            train_samples += bs
            global_step += 1

        train_loss = train_loss_sum / max(1, train_samples)
        val_loss = evaluate(model, val_loader, device, use_amp=use_amp)
        elapsed = time.time() - t0

        saved_tag = ""
        if val_loss < best_val_loss:
            best_val_loss = val_loss
            torch.save(
                {"model_state_dict": model.state_dict(), "config": model.config, "epoch": epoch, "val_loss": val_loss},
                ckpt_path,
            )
            saved_tag = " <-- saved best_model.pt"

        history.append({
            "epoch": epoch, "train_loss": round(train_loss, 5), "val_loss": round(val_loss, 5),
            "lr": round(lr, 7), "time_sec": round(elapsed, 1),
        })
        history_path.write_text(json.dumps(history, indent=2), encoding="utf-8")

        print(
            f"Epoch {epoch:2d}/{epochs} | train_loss: {train_loss:.4f} | "
            f"val_loss: {val_loss:.4f} | lr: {lr:.6f} | {elapsed:.1f}s{saved_tag}",
            flush=True,
        )

    print(f"\nTraining complete! Best val_loss: {best_val_loss:.4f} -> {ckpt_path}")


if __name__ == "__main__":
    train()
