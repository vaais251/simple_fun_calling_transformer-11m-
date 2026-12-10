"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { TokenProbabilityVisualizer } from "@/components/TokenProbabilityVisualizer";
import { API_BASE_URL } from "@/hooks/useAuth";
import { MODEL_LIST, type ModelVersionId } from "@/lib/models";
import type { VisualizeResponse } from "@/lib/types";

const PRESET_PROMPTS = [
  {
    label: "15 Shares of Apple",
    prompt: "What will 15 shares of Apple cost in total?",
  },
  {
    label: "Compound Interest",
    prompt: "If 5000 compounds yearly at 7.5% for 10 years, how much do I end up with?",
  },
  {
    label: "Math Calc",
    prompt: "Calculate (420 - 85) * 3.",
  },
  {
    label: "Stock Price",
    prompt: "What is the current price of NVDA?",
  },
  {
    label: "Out-of-Scope",
    prompt: "Give me travel tips for visiting Islamabad.",
  },
];

export default function VisualizerPage() {
  const [prompt, setPrompt] = useState(PRESET_PROMPTS[0].prompt);
  const [selectedModel, setSelectedModel] = useState<ModelVersionId>("v2_11.5M");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VisualizeResponse | null>(null);
  const didAutoRunRef = useRef(false);

  const runVisualization = useCallback(async (targetPrompt: string, modelVer: ModelVersionId) => {
    const trimmed = targetPrompt.trim();
    if (!trimmed) {
      setError("Please enter a prompt to visualize.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`${API_BASE_URL}/api/visualize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          model_version: modelVer,
          return_attn: false,
          return_token_trace: true,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.detail || `Visualization failed (${resp.status})`);
      }
      setResult(data as VisualizeResponse);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach backend server. Ensure FastAPI is running on port 8000."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (didAutoRunRef.current) return;
    didAutoRunRef.current = true;
    runVisualization(PRESET_PROMPTS[0].prompt, "v2_11.5M");
  }, [runVisualization]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVisualization(prompt, selectedModel);
  };

  const handleSelectChip = (chipPrompt: string) => {
    setPrompt(chipPrompt);
    runVisualization(chipPrompt, selectedModel);
  };

  const handleModelSwitch = (ver: ModelVersionId) => {
    setSelectedModel(ver);
    if (prompt.trim()) {
      runVisualization(prompt, ver);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10 text-slate-900">
      {/* Clean Light Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Next-Token Probability Visualizer
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Watch the model predict one token at a time with the top 5 probabilities. Pause anytime
            or slow down to inspect each step.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          {MODEL_LIST.map((m) => {
            const active = selectedModel === m.version;
            return (
              <button
                key={m.version}
                type="button"
                onClick={() => handleModelSwitch(m.version)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {m.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Prompt Input Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="flex flex-wrap gap-2">
            {PRESET_PROMPTS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleSelectChip(chip.prompt)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  prompt === chip.prompt
                    ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask a finance or math question..."
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {loading ? "Running..." : "Run"}
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
        </form>
      </div>

      {/* Main Visualizer */}
      {loading && !result ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white py-16 text-slate-600 shadow-sm">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          <p className="text-sm font-medium">Generating token probabilities...</p>
        </div>
      ) : result ? (
        <TokenProbabilityVisualizer
          promptTokens={result.prompt_tokens}
          tokenTrace={result.token_trace}
          modelVersion={result.model_version}
          architecture={result.architecture}
          finalAnswer={result.final_answer}
          confidence={result.confidence}
          autoPlay={true}
        />
      ) : null}
    </div>
  );
}
