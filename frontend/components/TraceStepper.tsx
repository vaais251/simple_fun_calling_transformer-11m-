import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Sparkles, Terminal, Wrench } from "lucide-react";
import { getModelDisplayName } from "@/lib/models";
import type { PredictResponse } from "@/lib/types";

export function TraceStepper({ result }: { result: PredictResponse }) {
  const confidencePct = Math.round(result.confidence * 1000) / 10;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          <Sparkles className="h-3.5 w-3.5" />
          Category: {result.predicted_category}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300">
          Confidence: {confidencePct.toFixed(1)}%
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-medium text-slate-300">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          {result.latency_ms} ms
        </span>
        <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-semibold text-slate-200">
          {getModelDisplayName(result.model_version)}
        </span>
        {result.ood_flag ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            OOD Warning (z={result.ood_zscore})
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-400">
            In-Distribution (z={result.ood_zscore})
          </span>
        )}
      </div>

      <ol className="relative space-y-3 border-l border-slate-800 pl-5">
        <li className="relative">
          <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-800 ring-4 ring-slate-950">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
          </span>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              &lt;usr&gt; Prompt
            </p>
            <p className="mt-1 text-sm text-slate-100">{result.prompt}</p>
          </div>
        </li>

        {result.steps.map((step, idx) => (
          <li key={`${step.call}-${idx}`} className="relative space-y-2">
            <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500/20 ring-4 ring-slate-950">
              <Wrench className="h-2.5 w-2.5 text-cyan-400" />
            </span>
            <div className="rounded-xl border border-cyan-900/60 bg-cyan-950/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                  Step {idx + 1} · &lt;call&gt; Tool Invocation
                </p>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    step.ok
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {step.ok ? "VALID SYNTAX" : "TOOL ERROR"}
                </span>
              </div>
              <code className="mt-1.5 block font-mono text-xs text-cyan-200">{step.call}</code>
            </div>
            <div className="rounded-xl border border-indigo-900/60 bg-indigo-950/20 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                <Terminal className="h-3 w-3" />
                &lt;obs&gt; Python Sandbox Observation
              </p>
              <code className="mt-1 block font-mono text-xs text-indigo-200">{step.obs}</code>
            </div>
          </li>
        ))}

        <li className="relative">
          <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/20 ring-4 ring-slate-950">
            <CheckCircle2 className="h-3 w-3 text-emerald-400" />
          </span>
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              &lt;ans&gt; Final Answer
            </p>
            <p className="mt-1 text-base font-medium text-emerald-100">{result.final_answer}</p>
          </div>
        </li>
      </ol>
    </div>
  );
}
