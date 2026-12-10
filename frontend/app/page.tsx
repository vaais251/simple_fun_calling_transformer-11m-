import Link from "next/link";
import { Activity, ArrowRight, BookOpen, Cpu, Database, Lock, Sparkles, Trophy, Wrench } from "lucide-react";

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
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white px-6 py-12 shadow-sm sm:px-12 sm:py-16">
        <div className="max-w-3xl space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700">
            <Sparkles className="h-3.5 w-3.5" />
            Zero Pretrained Weights · Custom BPE · PyTorch + FastAPI + MongoDB
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            From-Scratch Mini-Transformer{" "}
            <span className="bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">
              Tool-Calling Agent
            </span>
          </h1>
          <p className="text-base leading-relaxed text-slate-600 sm:text-lg">
            FinAgent Studio trains a 11.49M-parameter decoder-only Transformer completely from
            scratch to decompose finance &amp; quantitative prompts into deterministic Python tool
            invocations (<code className="font-mono text-emerald-700">&lt;call&gt;</code> →{" "}
            <code className="font-mono text-indigo-700">&lt;obs&gt;</code> →{" "}
            <code className="font-mono text-sky-700">&lt;ans&gt;</code>), backed by a full
            5-stage ML pipeline and live self-attention inspection.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/visualizer"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Activity className="h-4 w-4" />
              Token Probability Visualizer
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              Open Live Workspace
            </Link>
            <Link
              href="/leaderboard"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Trophy className="h-4 w-4 text-amber-500" />
              Compare Tera (11M) vs Luna (3M)
            </Link>
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-white"
            >
              <BookOpen className="h-4 w-4 text-sky-600" />
              Architecture Docs
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HIGHLIGHTS.map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {stat.label}
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">{stat.value}</p>
            <p className="mt-1 text-xs font-medium text-emerald-600">{stat.sub}</p>
          </div>
        ))}
      </section>

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">5 Deterministic Finance &amp; Math Tools</h2>
            <p className="mt-1 text-sm text-slate-600">
              The model emits structured tool calls paused at{" "}
              <code className="font-mono text-sky-700">&lt;/call&gt;</code>, executes Python
              safely, and resumes generation from injected observations.
            </p>
          </div>
          <Link
            href="/docs"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Read protocol details →
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((tool) => (
            <div
              key={tool.name}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300"
            >
              <div className="flex items-center gap-2 text-emerald-700">
                <Wrench className="h-4 w-4" />
                <code className="font-mono text-sm font-semibold">{tool.name}</code>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{tool.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Cpu className="h-6 w-6 text-emerald-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">Live Interpretability</h3>
          <p className="mt-1.5 text-sm text-slate-600">
            Inspect token-by-token probabilities, OOD telemetry z-scores, and interactive last-layer
            causal attention heatmaps across all 6 attention heads.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Database className="h-6 w-6 text-sky-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">5-Stage ML Pipeline</h3>
          <p className="mt-1.5 text-sm text-slate-600">
            Live Binance quote gathering, IQR outlier cleaning, train-only scikit-learn feature
            engineering, live v1/v2 model switching, and MongoDB-backed ROC &amp; Confusion Matrix
            evaluation.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Lock className="h-6 w-6 text-amber-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">OAuth2, JWT &amp; RBAC</h3>
          <p className="mt-1.5 text-sm text-slate-600">
            Bcrypt-salted passwords, HS256 JWT tokens, full user prediction CRUD history, and an
            admin console for user roles, global logs, and zero-downtime model hot-swapping.
          </p>
        </div>
      </section>
    </div>
  );
}
