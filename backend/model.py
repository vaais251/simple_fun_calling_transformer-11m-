import torch
import torch.nn as nn
import torch.nn.functional as F


class CausalSelfAttention(nn.Module):
    def __init__(self, d_model=256, n_heads=4, max_seq_len=192, dropout=0.1):
        super().__init__()
        assert d_model % n_heads == 0, "d_model must be divisible by n_heads"

        self.n_heads = n_heads
        self.d_head = d_model // n_heads  # 256 // 4 = 64

        self.q_proj = nn.Linear(d_model, d_model, bias=False)
        self.k_proj = nn.Linear(d_model, d_model, bias=False)
        self.v_proj = nn.Linear(d_model, d_model, bias=False)
        self.out_proj = nn.Linear(d_model, d_model, bias=False)

        self.attn_dropout = nn.Dropout(dropout)
        self.resid_dropout = nn.Dropout(dropout)

        tril = torch.tril(torch.ones(max_seq_len, max_seq_len))
        self.register_buffer("causal_mask", tril.view(1, 1, max_seq_len, max_seq_len))

    def forward(self, x, return_attn=False):
        B, T, C = x.shape

        # 1. Project Q, K, V and split C into (n_heads, d_head), then move n_heads forward
        q = self.q_proj(x).view(B, T, self.n_heads, self.d_head).transpose(1, 2)  # (B, nh, T, hs)
        k = self.k_proj(x).view(B, T, self.n_heads, self.d_head).transpose(1, 2)  # (B, nh, T, hs)
        v = self.v_proj(x).view(B, T, self.n_heads, self.d_head).transpose(1, 2)  # (B, nh, T, hs)

        # 2. Scaled dot-product attention scores + causal mask + softmax
        att = (q @ k.transpose(-2, -1)) * (self.d_head ** -0.5)                   # (B, nh, T, T)
        att = att.masked_fill(self.causal_mask[:, :, :T, :T] == 0, float("-inf"))
        attn_weights = F.softmax(att, dim=-1)                                     # (B, nh, T, T)

        # 3. Weighted sum of Values
        y = self.attn_dropout(attn_weights) @ v                                   # (B, nh, T, hs)

        # 4. Stitch the 4 heads back into (B, T, C) and mix them with out_proj
        y = y.transpose(1, 2).contiguous().view(B, T, C)                          # (B, T, C)
        y = self.resid_dropout(self.out_proj(y))                                  # (B, T, C)

        return (y, attn_weights) if return_attn else (y, None)


class FeedForward(nn.Module):
    def __init__(self, d_model=256, d_ff=1024, dropout=0.1):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(d_model, d_ff, bias=False),
            nn.GELU(),
            nn.Linear(d_ff, d_model, bias=False),
            nn.Dropout(dropout),
        )

    def forward(self, x):
        return self.net(x)


class TransformerBlock(nn.Module):
    def __init__(self, d_model=256, n_heads=4, d_ff=1024, max_seq_len=192, dropout=0.1):
        super().__init__()
        self.ln1 = nn.LayerNorm(d_model)
        self.attn = CausalSelfAttention(d_model, n_heads, max_seq_len, dropout)
        self.ln2 = nn.LayerNorm(d_model)
        self.ffn = FeedForward(d_model, d_ff, dropout)

    def forward(self, x, return_attn=False):
        attn_out, attn_weights = self.attn(self.ln1(x), return_attn=return_attn)
        x = x + attn_out
        x = x + self.ffn(self.ln2(x))
        return x, attn_weights


class MiniTransformerLM(nn.Module):
    def __init__(
        self,
        vocab_size=2048,
        max_seq_len=192,
        d_model=256,
        n_heads=4,
        n_layers=4,
        d_ff=1024,
        dropout=0.1,
    ):
        super().__init__()
        self.config = {
            "vocab_size": vocab_size,
            "max_seq_len": max_seq_len,
            "d_model": d_model,
            "n_heads": n_heads,
            "n_layers": n_layers,
            "d_ff": d_ff,
            "dropout": dropout,
        }
        self.max_seq_len = max_seq_len

        self.token_emb = nn.Embedding(vocab_size, d_model)
        self.pos_emb = nn.Embedding(max_seq_len, d_model)
        self.emb_dropout = nn.Dropout(dropout)

        self.blocks = nn.ModuleList([
            TransformerBlock(d_model, n_heads, d_ff, max_seq_len, dropout)
            for _ in range(n_layers)
        ])

        self.ln_f = nn.LayerNorm(d_model)
        self.lm_head = nn.Linear(d_model, vocab_size, bias=False)

        # Weight tying: share token embedding weights with output projection
        self.lm_head.weight = self.token_emb.weight

        # Clean GPT-style initialization (keeps initial loss right near ln(vocab_size))
        self.apply(self._init_weights)

    def _init_weights(self, module):
        if isinstance(module, (nn.Linear, nn.Embedding)):
            nn.init.normal_(module.weight, mean=0.0, std=0.02)

    def forward(self, idx, targets=None, return_attn=False):
        B, T = idx.shape
        assert T <= self.max_seq_len, f"Sequence length {T} exceeds max_seq_len={self.max_seq_len}"

        # 1. Embed token IDs and positions, then sum -> (B, T, d_model)
        pos = torch.arange(0, T, dtype=torch.long, device=idx.device)  # (T,)
        x = self.emb_dropout(self.token_emb(idx) + self.pos_emb(pos))  # (B, T, C)

        # 2. Pass through all N TransformerBlocks (capture last layer's attention if requested)
        last_attn = None
        for i, block in enumerate(self.blocks):
            need_attn = return_attn and (i == len(self.blocks) - 1)
            x, attn = block(x, return_attn=need_attn)
            if need_attn:
                last_attn = attn

        # 3. Final LayerNorm -> vocabulary logits (B, T, vocab_size)
        logits = self.lm_head(self.ln_f(x))

        # 4. Compute masked Cross-Entropy loss only when targets are provided
        loss = None
        if targets is not None:
            loss = F.cross_entropy(
                logits.reshape(-1, logits.size(-1)),
                targets.reshape(-1),
                ignore_index=-100,
            )

        return logits, loss, last_attn
