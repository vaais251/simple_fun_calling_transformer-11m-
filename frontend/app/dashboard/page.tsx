"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  Loader2,
  Search,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { AttentionHeatmap } from "@/components/AttentionHeatmap";
import { Card } from "@/components/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/Loader";
import { TokenProbabilityVisualizer } from "@/components/TokenProbabilityVisualizer";
import { TraceStepper } from "@/components/TraceStepper";
import { useApi } from "@/hooks/useApi";
import { API_BASE_URL, useRequireAuth } from "@/hooks/useAuth";
import { getModelDisplayName, MODEL_LIST, type ModelVersionId } from "@/lib/models";
import type { HealthResponse, PredictionRecord, PredictResponse } from "@/lib/types";

const EXAMPLE_PROMPTS = [
  { label: "Math Calc", prompt: "Calculate (420 - 85) * 3." },
  {
    label: "Compound Interest",
    prompt: "If 5000 compounds yearly at 7.5% for 10 years, how much do I end up with?",
  },
  { label: "Stock Price", prompt: "What is the current price of AAPL?" },
  {
    label: "2-Step Shares",
    prompt: "What will 15 shares of Apple cost in total?",
  },
  {
    label: "Stats Series",
    prompt: "Compute the mean, median, and standard deviation for 18, 42, 65, 91, 24.",
  },
  {
    label: "Out-of-Scope",
    prompt: "Give me travel tips for visiting Islamabad.",
  },
];

const CATEGORIES = [
  "all",
  "calc",
  "compound_interest",
  "lookup_price",
  "multi_step",
  "no_tool",
  "pct_change",
  "stats",
];

export default function DashboardPage() {
  const { user, loading: authLoading } = useRequireAuth(false);
  const { request } = useApi();

  const [prompt, setPrompt] = useState("");
  const [selectedModel, setSelectedModel] = useState<ModelVersionId>("v2_11.5M");
  const [returnAttn, setReturnAttn] = useState(true);
  const [predicting, setPredicting] = useState(false);
  const [predictError, setPredictError] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<PredictResponse | null>(null);

  const [history, setHistory] = useState<PredictionRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState("");
  const [votingId, setVotingId] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    if (!user) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const params = new URLSearchParams();
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      if (bookmarkedOnly) params.set("bookmarked", "true");
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      params.set("limit", "30");
      const data = await request<PredictionRecord[]>(`/api/predictions?${params.toString()}`);
      setHistory(data);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to load prediction history.");
    } finally {
      setHistoryLoading(false);
    }
  }, [user, categoryFilter, bookmarkedOnly, searchQuery, request]);

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/health`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: HealthResponse | null) => {
        if (data?.active_model === "v1_3.7M" || data?.active_model === "v2_11.5M") {
          setSelectedModel(data.active_model);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      fetchHistory();
    }
  }, [user, fetchHistory]);

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    setPredictError(null);
    const trimmed = prompt.trim();
    if (!trimmed) {
      setPredictError("Please enter a prompt before running the agent.");
      return;
    }

    setPredicting(true);
    try {
      const res = await request<PredictResponse>("/api/predict", {
        method: "POST",
        body: JSON.stringify({
          prompt: trimmed,
          return_attn: returnAttn,
          model_version: selectedModel,
        }),
      });
      setLatestResult(res);
      await fetchHistory();
    } catch (err) {
      setPredictError(err instanceof Error ? err.message : "Inference request failed.");
    } finally {
      setPredicting(false);
    }
  };

  const handleToggleBookmark = async (rec: PredictionRecord) => {
    try {
      const updated = await request<PredictionRecord>(`/api/predictions/${rec.id}`, {
        method: "PUT",
        body: JSON.stringify({ bookmarked: !rec.bookmarked }),
      });
      setHistory((prev) => prev.map((item) => (item.id === rec.id ? updated : item)));
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to update bookmark.");
    }
  };

  const handleSaveNote = async (id: string) => {
    try {
      const updated = await request<PredictionRecord>(`/api/predictions/${id}`, {
        method: "PUT",
        body: JSON.stringify({ note: editNote }),
      });
      setHistory((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setEditingId(null);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to save note.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await request(`/api/predictions/${id}`, { method: "DELETE" });
      setHistory((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to delete prediction.");
    }
  };

  const handleVerdict = async (id: string, verdict: "true" | "false") => {
    setVotingId(id);
    try {
      const updated = await request<PredictionRecord>(`/api/predictions/${id}`, {
        method: "PUT",
        body: JSON.stringify({ user_verdict: verdict }),
      });
      setHistory((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setLatestResult((prev) => (prev && prev.id === id ? { ...prev, user_verdict: verdict } : prev));
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to record verdict.");
    } finally {
      setVotingId(null);
    }
  };

  if (authLoading || !user) {
    return <LoadingState message="Checking authentication..." />;
  }

  return (
    <div className="space-y-8 pb-8">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
          Protected Workspace (CSR)
        </span>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">Live FinAgent Inference Studio</h1>
        <p className="mt-1 text-sm text-slate-600">
          Run prompts through your from-scratch Transformer, inspect causal attention heads, and
          manage saved MongoDB traces.
        </p>
      </div>

      <Card
        title="Run Tool-Calling Prompt"
        subtitle="Switch freely between Tera (11M) and Luna (3M) to compare accuracy, speed, and attention heads."
        action={
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            {MODEL_LIST.map((m) => {
              const active = selectedModel === m.version;
              return (
                <button
                  key={m.version}
                  type="button"
                  onClick={() => setSelectedModel(m.version)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "text-slate-600 hover:bg-white hover:text-slate-900"
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
        }
      >
        <form onSubmit={handlePredict} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_PROMPTS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => setPrompt(chip.prompt)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800"
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., What will 15 shares of Apple cost in total?"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <button
              type="submit"
              disabled={predicting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {predicting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {predicting ? "Running..." : "Run Agent"}
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={returnAttn}
              onChange={(e) => setReturnAttn(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
            />
            <Eye className="h-3.5 w-3.5 text-emerald-600" />
            Extract last-layer causal self-attention weights (all heads)
          </label>

          {predictError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {predictError}
            </div>
          )}
        </form>
      </Card>

      {latestResult && (
        <div className="space-y-6">
          {latestResult.prompt_tokens && latestResult.token_trace && (
            <Card
              title="Next-Token Probability Animator (Top 5)"
              subtitle="Pause anytime or adjust speed to watch the next 5 token probabilities at each step."
            >
              <TokenProbabilityVisualizer
                promptTokens={latestResult.prompt_tokens}
                tokenTrace={latestResult.token_trace}
                modelVersion={latestResult.model_version}
                architecture={latestResult.architecture}
                finalAnswer={latestResult.final_answer}
                confidence={latestResult.confidence}
                autoPlay={true}
              />
            </Card>
          )}

          <Card
            title="Live Execution Trace"
            subtitle="Step-by-step autoregressive generation paused at </call> for deterministic Python execution."
          >
            <TraceStepper result={latestResult} />

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Grade {getModelDisplayName(latestResult.model_version)}&apos;s answer for the Live
                  Leaderboard
                </p>
                <p className="text-[11px] text-slate-500">
                  Marking True increases this model&apos;s live ranking; marking False decreases it.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={votingId === latestResult.id}
                  onClick={() => handleVerdict(latestResult.id, "true")}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    latestResult.user_verdict === "true"
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  True (Correct)
                </button>
                <button
                  type="button"
                  disabled={votingId === latestResult.id}
                  onClick={() => handleVerdict(latestResult.id, "false")}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    latestResult.user_verdict === "false"
                      ? "border-rose-600 bg-rose-600 text-white"
                      : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  }`}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  False (Wrong)
                </button>
                {latestResult.user_verdict && (
                  <Link
                    href="/leaderboard"
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    See Rank
                  </Link>
                )}
              </div>
            </div>
          </Card>

          {latestResult.tokens && latestResult.attention_matrix && (
            <Card
              title="Last-Layer Causal Self-Attention Heatmap"
              subtitle="Switch between attention heads and hover any cell to inspect token-to-token attention."
            >
              <AttentionHeatmap
                tokens={latestResult.tokens}
                attentionMatrix={latestResult.attention_matrix}
              />
            </Card>
          )}
        </div>
      )}

      <Card
        title="Saved Prediction History (MongoDB CRUD)"
        subtitle="Filter by tool category, bookmark important runs, annotate notes, or delete records."
        action={
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            {history.length} saved
          </span>
        }
      >
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts, answers, or notes..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "all" ? "All Categories" : cat}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setBookmarkedOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              bookmarkedOnly
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Bookmarked
          </button>
        </div>

        {historyLoading ? (
          <LoadingState message="Loading your saved predictions..." />
        ) : historyError ? (
          <ErrorState message={historyError} onRetry={fetchHistory} />
        ) : history.length === 0 ? (
          <EmptyState
            title="No saved predictions yet"
            description="Run a prompt above to persist your first Transformer trace into MongoDB."
          />
        ) : (
          <div className="space-y-3">
            {history.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-slate-300 hover:bg-white"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                        {rec.predicted_category}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {getModelDisplayName(rec.model_version)} · {(rec.confidence * 100).toFixed(1)}% conf ·{" "}
                        {rec.latency_ms}ms
                      </span>
                      {rec.ood_flag && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          OOD
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-900">{rec.prompt}</p>
                    <p className="text-xs font-medium text-emerald-700">{rec.final_answer}</p>
                    {rec.steps.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rec.steps.map((s, idx) => (
                          <code
                            key={`${rec.id}-step-${idx}`}
                            className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] text-sky-800"
                          >
                            {s.call} → {s.obs}
                          </code>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={votingId === rec.id}
                      onClick={() => handleVerdict(rec.id, "true")}
                      title="Mark True (Correct)"
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                        rec.user_verdict === "true"
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-emerald-400 hover:text-emerald-700"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      True
                    </button>
                    <button
                      type="button"
                      disabled={votingId === rec.id}
                      onClick={() => handleVerdict(rec.id, "false")}
                      title="Mark False (Wrong)"
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                        rec.user_verdict === "false"
                          ? "border-rose-600 bg-rose-600 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-rose-400 hover:text-rose-700"
                      }`}
                    >
                      <XCircle className="h-3 w-3" />
                      False
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(rec)}
                      title="Toggle bookmark"
                      className={`rounded-lg border p-1.5 transition ${
                        rec.bookmarked
                          ? "border-amber-300 bg-amber-50 text-amber-600"
                          : "border-slate-200 bg-white text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(rec.id);
                        setEditNote(rec.note || "");
                      }}
                      title="Edit note"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:text-slate-900"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(rec.id)}
                      title="Delete record"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:border-rose-300 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {editingId === rec.id ? (
                  <div className="mt-3 flex items-center gap-2 border-t border-slate-200 pt-3">
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="Add an engineering note..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveNote(rec.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : rec.note ? (
                  <p className="mt-2.5 border-t border-slate-200 pt-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Note:</span> {rec.note}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
