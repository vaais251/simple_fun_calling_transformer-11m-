import Link from "next/link";
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, Workflow } from "lucide-react";

const PIPELINE_STAGES = [
  {
    stage: "Stage 1 · pipeline/gather.py",
    title: "Data Gathering & Pydantic Validation",
    detail:
      "Fetches live BTC/ETH spot quotes from Binance's public API (4s timeout with automatic local snapshot fallback), validates all 36,000 finance & math trajectories through RawTrajectoryRecord, logs rejected rows, and persists raw records to disk and MongoDB.",
  },
  {
    stage: "Stage 2 · pipeline/clean.py",
    title: "Cleaning, Deduplication & IQR Outlier Filtering",
    detail:
      "Drops null/malformed critical fields, imputes missing numeric telemetry deterministically, removes exact (split, prompt) duplicates, filters extreme prompt lengths via Tukey's 1.5×IQR bounds on char_len and token_len, and logs before/after summaries.",
  },
  {
    stage: "Stage 3 · pipeline/features.py",
    title: "Train-Only Feature Engineering",
    detail:
      "Fits 3 leak-free artifacts strictly on the training split: verifies the custom Digit-Split Byte-Level BPE tokenizer (tokenizer.json), saves LabelEncoder + OneHotEncoder across 7 categories (label_encoders.joblib), and fits a 5-feature StandardScaler (telemetry_scaler.joblib) for real-time OOD detection.",
  },
  {
    stage: "Stage 4 · pipeline/model.py",
    title: "Model Registry & CPU Inference Service",
    detail:
      "Loads the PyTorch MiniTransformerLM once during FastAPI lifespan startup, computes geometric-mean softmax confidence and OOD z-scores per prompt, extracts optional causal self-attention matrices, and supports live admin hot-swapping between v2_11.5M and v1_3.7M.",
  },
  {
    stage: "Stage 5 · pipeline/evaluate.py",
    title: "Evaluation, Confusion Matrix & OvR ROC Curves",
    detail:
      "Evaluates both v2_11.5M and v1_3.7M on unseen held-out test rows, extracts genuine 7-class decision probabilities from Transformer logits, computes scikit-learn Accuracy, Precision, Recall, Macro F1, 7×7 Confusion Matrix, and One-vs-Rest ROC/AUC curves, and persists versioned reports to MongoDB.",
  },
];

export default function DocsPage() {
  return (
    <div className="space-y-10 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="max-w-3xl">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            Static Documentation (SSG)
          </span>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">
            Model Architecture &amp; ML Pipeline Documentation
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Complete technical blueprint of the from-scratch FinAgent Mini-Transformer, custom
            tokenization protocol, selective loss masking, and v1 → v2 error-driven scaling study.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          Try Live Agent <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-emerald-600">
            <Layers className="h-5 w-5" />
            <h2 className="text-lg font-semibold text-slate-900">1. Digit-Split Byte-Level BPE</h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-600">
            Standard BPE merges arbitrary multi-digit chunks like{" "}
            <code className="font-mono text-amber-700">&quot;228&quot;</code> or{" "}
            <code className="font-mono text-amber-700">&quot;9145&quot;</code>, harming numerical
            copying inside tool arguments. FinAgent enforces{" "}
            <code className="font-mono text-emerald-700">Digits(individual_digits=True)</code>{" "}
            before Byte-Level BPE so every digit (<code className="font-mono">0–9</code>) stays an
            atomic token, while locking 10 protocol tokens into fixed IDs 0–9:
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-sky-800">
            0:&lt;pad&gt; · 1:&lt;unk&gt; · 2:&lt;usr&gt; · 3:&lt;call&gt; · 4:&lt;/call&gt; ·
            5:&lt;obs&gt; · 6:&lt;/obs&gt; · 7:&lt;ans&gt; · 8:&lt;/ans&gt; · 9:&lt;eos&gt;
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-sky-600">
            <ShieldCheck className="h-5 w-5" />
            <h2 className="text-lg font-semibold text-slate-900">2. Selective -100 Loss Masking</h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-600">
            During autoregressive training, Cross-Entropy loss is masked with{" "}
            <code className="font-mono text-amber-700">ignore_index=-100</code> across{" "}
            <code className="font-mono text-slate-800">&lt;usr&gt;</code> prompts,{" "}
            <code className="font-mono text-indigo-700">&lt;obs&gt;...&lt;/obs&gt;</code> Python tool
            outputs, and <code className="font-mono">&lt;pad&gt;</code> tokens. Gradient capacity
            focuses 100% on generating accurate{" "}
            <code className="font-mono text-sky-700">&lt;call&gt;...&lt;/call&gt;</code> invocations
            and grounded{" "}
            <code className="font-mono text-emerald-700">&lt;ans&gt;...&lt;/ans&gt;&lt;eos&gt;</code>{" "}
            responses.
          </p>
          <p className="text-xs text-slate-500">
            Architecture (v2): 6 Pre-LN Transformer blocks · 6 causal self-attention heads · d_model=384 ·
            d_ff=1536 · max_seq_len=192 · weight-tied token embeddings &amp; LM head · 11.49M parameters.
          </p>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-emerald-600">
          <CheckCircle2 className="h-5 w-5" />
          <h2 className="text-lg font-semibold text-slate-900">
            3. Error-Driven Iteration: Luna (3M) → Tera (11M)
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-slate-600">
          Diagnostic evaluation of the v1 baseline (4 layers, 4 heads, d_model=256, 3.72M params) on
          3,000 unseen test prompts revealed two bottlenecks: (1) low refusal accuracy on out-of-scope{" "}
          <code className="font-mono">no_tool</code> prompts (13.57%, hallucinating{" "}
          <code className="font-mono">lookup_price(BTC)</code>), and (2) digit-copying drift on long{" "}
          <code className="font-mono">stats()</code> lists (62.83%) and{" "}
          <code className="font-mono">calc()</code> expressions (74.41%). Scaling depth &amp; width
          (6L/6H/d=384) with dropout=0.15 and balanced training data lifted unseen answer accuracy
          from <strong className="text-amber-700">77.47%</strong> to{" "}
          <strong className="text-emerald-700">97.50%</strong> (+20.03 points) and{" "}
          <code className="font-mono">no_tool</code> accuracy to{" "}
          <strong className="text-emerald-700">100.0%</strong>.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4">Model Version</th>
                <th className="py-2.5 pr-4">Architecture</th>
                <th className="py-2.5 pr-4">Parameters</th>
                <th className="py-2.5 pr-4">Tool Selection</th>
                <th className="py-2.5 pr-4">Exact Call</th>
                <th className="py-2.5 pr-4">Syntax Validity</th>
                <th className="py-2.5">Unseen Answer Acc</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td className="py-3 pr-4 font-semibold text-amber-700">
                  Luna (3M) <span className="font-mono text-xs text-slate-400">v1_3.7M</span>
                </td>
                <td className="py-3 pr-4">4L / 4H / d=256 / ff=1024</td>
                <td className="py-3 pr-4">3.72M</td>
                <td className="py-3 pr-4">77.83%</td>
                <td className="py-3 pr-4">71.37%</td>
                <td className="py-3 pr-4">94.49%</td>
                <td className="py-3 font-semibold text-amber-700">77.47%</td>
              </tr>
              <tr className="bg-emerald-50/50">
                <td className="py-3 pr-4 font-semibold text-emerald-700">
                  Tera (11M) <span className="font-mono text-xs text-slate-400">v2_11.5M</span>
                </td>
                <td className="py-3 pr-4">6L / 6H / d=384 / ff=1536</td>
                <td className="py-3 pr-4">11.49M</td>
                <td className="py-3 pr-4">98.00%</td>
                <td className="py-3 pr-4">97.73%</td>
                <td className="py-3 pr-4">99.24%</td>
                <td className="py-3 font-bold text-emerald-700">97.50%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2 text-sky-600">
          <Workflow className="h-5 w-5" />
          <h2 className="text-lg font-semibold text-slate-900">4. 5-Stage Backend ML Pipeline</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PIPELINE_STAGES.map((item) => (
            <div
              key={item.stage}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <span className="font-mono text-[11px] font-semibold text-emerald-700">
                {item.stage}
              </span>
              <h3 className="mt-1 text-base font-semibold text-slate-900">{item.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
