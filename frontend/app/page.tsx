import Link from "next/link";
import { ArrowRight, BookOpen, Cpu, Database, Lock, Sparkles, Trophy, Wrench } from "lucide-react";

const TOOLS = [
  {
    name: "calc(expr)",
    desc: "Safe AST arithmetic evaluator supporting +, -, *, /, and exponentiation with exact rounding.",
  },
  {
    name: "compound_interest(P, r, t)",
    desc: "Annual compound growth modeling for multi-year portfolio projections.",
  },
  {
    name: "pct_change(old, new)",
    desc: "Signed percentage return and relative asset move calculations.",
  },
  {
    name: "lookup_price(ticker)",
    desc: "Deterministic price oracle across 15 equities and crypto assets (AAPL, BTC, NVDA, ETH...).",
  },
  {
    name: "stats(x1, x2, ...)",
    desc: "Computes mean, median, and population standard deviation over arbitrary numeric series.",
  },
];

const HIGHLIGHTS = [
  { label: "Tera (11M) Accuracy", value: "97.50%", sub: "3,000 held-out prompts" },
  { label: "Two Live Models", value: "Tera · Luna", sub: "11.49M Scaled & 3.72M Compact" },
  { label: "Syntax Validity", value: "99.24%", sub: "Valid structured <call> tags" },
  { label: "Tool Selection Acc", value: "98.00%", sub: "Across 7 routing categories" },
];

export default function HomePage() {
  return (
    <div className="space-y-14 pb-8">
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-slate-900/60 px-6 py-12 sm:px-12 sm:py-16">
        <div className="max-w-3xl space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Zero Pretrained Weights · Custom BPE · PyTorch + FastAPI + MongoDB
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
            From-Scratch Mini-Transformer{" "}
            <span className="bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
              Tool-Calling Agent
            </span>
          </h1>
          <p className="text-base leading-relaxed text-slate-300 sm:text-lg">
            FinAgent Studio trains a 11.49M-parameter decoder-only Transformer completely from
            scratch to decompose finance &amp; quantitative prompts into deterministic Python tool
            invocations (<code className="font-mono text-emerald-300">&lt;call&gt;</code> →{" "}
            <code className="font-mono text-indigo-300">&lt;obs&gt;</code> →{" "}
            <code className="font-mono text-cyan-300">&lt;ans&gt;</code>), backed by a full
            5-stage ML pipeline and live self-attention inspection.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              Open Live Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/leaderboard"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/70 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
            >
              <Trophy className="h-4 w-4 text-amber-400" />
              Compare Tera (11M) vs Luna (3M)
            </Link>
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-5 py-3 text-sm font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
            >
              <BookOpen className="h-4 w-4 text-cyan-400" />
              Architecture Docs
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HIGHLIGHTS.map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-slate-800/90 bg-slate-900/65 p-5"
          >
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {stat.label}
            </p>
            <p className="mt-2 text-3xl font-bold text-white">{stat.value}</p>
            <p className="mt-1 text-xs text-emerald-400">{stat.sub}</p>
          </div>
        ))}
      </section>

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">5 Deterministic Finance &amp; Math Tools</h2>
            <p className="mt-1 text-sm text-slate-400">
              The model emits structured tool calls paused at{" "}
              <code className="font-mono text-cyan-300">&lt;/call&gt;</code>, executes Python
              safely, and resumes generation from injected observations.
            </p>
          </div>
          <Link
            href="/docs"
            className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
          >
            Read protocol details →
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((tool) => (
            <div
              key={tool.name}
              className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-emerald-500/40"
            >
              <div className="flex items-center gap-2 text-emerald-300">
                <Wrench className="h-4 w-4" />
                <code className="font-mono text-sm font-semibold">{tool.name}</code>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-400">{tool.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <Cpu className="h-6 w-6 text-emerald-400" />
          <h3 className="mt-3 text-base font-semibold text-white">Live Interpretability</h3>
          <p className="mt-1.5 text-sm text-slate-400">
            Inspect token-by-token confidence, OOD telemetry z-scores, and interactive last-layer
            causal attention heatmaps across all 6 attention heads.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <Database className="h-6 w-6 text-cyan-400" />
          <h3 className="mt-3 text-base font-semibold text-white">5-Stage ML Pipeline</h3>
          <p className="mt-1.5 text-sm text-slate-400">
            Live Binance quote gathering, IQR outlier cleaning, train-only scikit-learn feature
            engineering, live v1/v2 model switching, and MongoDB-backed ROC &amp; Confusion Matrix
            evaluation.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <Lock className="h-6 w-6 text-amber-400" />
          <h3 className="mt-3 text-base font-semibold text-white">OAuth2, JWT &amp; RBAC</h3>
          <p className="mt-1.5 text-sm text-slate-400">
            Bcrypt-salted passwords, HS256 JWT tokens, full user prediction CRUD history, and an
            admin console for user roles, global logs, and zero-downtime model hot-swapping.
          </p>
        </div>
      </section>
    </div>
  );
}
