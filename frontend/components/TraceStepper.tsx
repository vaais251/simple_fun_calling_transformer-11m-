import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Sparkles, Terminal, Wrench } from "lucide-react";
import { getModelDisplayName } from "@/lib/models";
import type { PredictResponse } from "@/lib/types";

export function TraceStepper({ result }: { result: PredictResponse }) {
  const confidencePct = Math.round(result.confidence * 1000) / 10;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <Sparkles className="h-3.5 w-3.5" />
          Category: {result.predicted_category}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">
          Confidence: {confidencePct.toFixed(1)}%
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
          <Clock className="h-3.5 w-3.5 text-slate-500" />
          {result.latency_ms} ms
        </span>
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
          {getModelDisplayName(result.model_version)}
        </span>
        {result.ood_flag ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            OOD Warning (z={result.ood_zscore})
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600">
            In-Distribution (z={result.ood_zscore})
          </span>
        )}
      </div>

      <ol className="relative space-y-3 border-l border-slate-200 pl-5">
        <li className="relative">
          <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 ring-4 ring-white">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
          </span>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              &lt;usr&gt; Prompt
            </p>
            <p className="mt-1 text-sm text-slate-900">{result.prompt}</p>
          </div>
        </li>

        {result.steps.map((step, idx) => (
          <li key={`${step.call}-${idx}`} className="relative space-y-2">
            <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-sky-100 ring-4 ring-white">
              <Wrench className="h-2.5 w-2.5 text-sky-600" />
            </span>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                  Step {idx + 1} · &lt;call&gt; Tool Invocation
                </p>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    step.ok
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {step.ok ? "VALID SYNTAX" : "TOOL ERROR"}
                </span>
              </div>
              <code className="mt-1.5 block font-mono text-xs text-sky-950">{step.call}</code>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                <Terminal className="h-3 w-3" />
                &lt;obs&gt; Python Sandbox Observation
              </p>
              <code className="mt-1 block font-mono text-xs text-indigo-950">{step.obs}</code>
            </div>
          </li>
        ))}

        <li className="relative">
          <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-100 ring-4 ring-white">
            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
          </span>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              &lt;ans&gt; Final Answer
            </p>
            <p className="mt-1 text-base font-medium text-emerald-950">{result.final_answer}</p>
          </div>
        </li>
      </ol>
    </div>
  );
}
