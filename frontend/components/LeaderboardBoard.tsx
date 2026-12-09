"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Minus,
  RefreshCw,
  Trophy,
  XCircle,
} from "lucide-react";
import { API_BASE_URL } from "@/hooks/useAuth";
import { getModelDisplayName } from "@/lib/models";
import type { LeaderboardResponse } from "@/lib/types";

interface LeaderboardBoardProps {
  initialData: LeaderboardResponse;
  initialLive: boolean;
}

export function LeaderboardBoard({ initialData, initialLive }: LeaderboardBoardProps) {
  const [data, setData] = useState<LeaderboardResponse>(initialData);
  const [live, setLive] = useState<boolean>(initialLive);
  const [syncing, setSyncing] = useState<boolean>(false);

  const syncLive = useCallback(async () => {
    setSyncing(true);
    try {
      const resp = await fetch(`${API_BASE_URL}/api/leaderboard`, { cache: "no-store" });
      if (!resp.ok) return;
      const fresh: LeaderboardResponse = await resp.json();
      if (fresh.models?.length) {
        setData(fresh);
        setLive(true);
      }
    } catch {
      // Keep ISR snapshot if backend is momentarily unreachable
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    syncLive();
  }, [syncLive]);

  const v2 = data.models.find((m) => m.model_version === "v2_11.5M") || data.models[0];
  const v1 = data.models.find((m) => m.model_version === "v1_3.7M") || data.models[1];
  const categories = Object.keys(v2?.benchmark_3000?.by_category || {});

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <RefreshCw className="h-3.5 w-3.5" />
            ISR (60s) + Live Human-Feedback Arena
          </span>
          <h1 className="mt-1 text-3xl font-bold text-white">Model Benchmark Leaderboard</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Compare <strong className="text-emerald-300">Tera (11M)</strong> vs{" "}
            <strong className="text-amber-300">Luna (3M)</strong> across parameters, 3,000-row
            benchmark accuracy, and live user{" "}
            <span className="text-emerald-400 font-medium">True</span>/
            <span className="text-rose-400 font-medium">False</span> votes that dynamically move
            model ranks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              live
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
          >
            {live ? "Live MongoDB Standings" : "Offline Build Fallback"}
          </span>
          <button
            type="button"
            onClick={syncLive}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-60"
          >
            {syncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Sync Votes
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Test &amp; Vote <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Live Ranked Standings Table */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6 shadow-lg shadow-black/20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white">Live Model Standings</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Ranked by Combined Score (40% 3,000-row benchmark accuracy + 60% live user True/False
              accuracy; defaults to benchmark accuracy before votes are cast).
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">Rank</th>
                <th className="py-3 pr-4">Model</th>
                <th className="py-3 pr-4">Parameters</th>
                <th className="py-3 pr-4">Benchmark Acc</th>
                <th className="py-3 pr-4">User Votes (T / F)</th>
                <th className="py-3 pr-4">Human Acc</th>
                <th className="py-3 text-right">Rank Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.models.map((entry, idx) => {
                const fb = entry.human_feedback;
                const rank = fb?.rank ?? idx + 1;
                const delta = fb?.rank_delta ?? 0;
                const benchAcc = entry.benchmark_3000?.overall?.answer_acc ?? 0;
                const rankScore = fb?.rank_score ?? benchAcc;
                return (
                  <tr
                    key={entry.model_version}
                    className={rank === 1 ? "bg-emerald-500/5" : "hover:bg-slate-800/30"}
                  >
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                            rank === 1
                              ? "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          #{rank}
                        </span>
                        {delta > 0 ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                            <ArrowUp className="h-3 w-3" />+{delta}
                          </span>
                        ) : delta < 0 ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                            <ArrowDown className="h-3 w-3" />
                            {delta}
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-slate-600">
                            <Minus className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-2">
                        {rank === 1 && <Trophy className="h-4 w-4 text-amber-400" />}
                        <span className="font-bold text-white">
                          {getModelDisplayName(entry.model_version)}
                        </span>
                      </div>
                      <span className="block font-mono text-[11px] text-slate-400">
                        {entry.architecture?.n_layers}L / {entry.architecture?.n_heads}H / d=
                        {entry.architecture?.d_model}
                      </span>
                    </td>
                    <td className="py-4 pr-4 font-mono text-xs font-semibold text-cyan-300">
                      {(entry.param_count / 1e6).toFixed(2)}M
                    </td>
                    <td className="py-4 pr-4 font-mono text-xs font-semibold text-slate-200">
                      {benchAcc.toFixed(2)}%
                    </td>
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {fb?.true_votes ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-rose-300">
                          <XCircle className="h-3 w-3" />
                          {fb?.false_votes ?? 0}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 pr-4 font-mono text-xs text-slate-300">
                      {fb?.human_accuracy !== null && fb?.human_accuracy !== undefined
                        ? `${fb.human_accuracy.toFixed(1)}% (${fb.total_votes})`
                        : "No votes yet"}
                    </td>
                    <td className="py-4 text-right">
                      <span className="rounded-lg bg-slate-950 px-3 py-1.5 font-mono text-sm font-bold text-emerald-300 ring-1 ring-slate-800">
                        {rankScore.toFixed(2)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detailed Model Cards */}
      <section className="grid gap-5 md:grid-cols-2">
        {data.models.map((entry, idx) => {
          const isLeader = (entry.human_feedback?.rank ?? idx + 1) === 1;
          return (
            <div
              key={entry.model_version}
              className={`rounded-2xl border p-6 ${
                isLeader
                  ? "border-emerald-500/40 bg-emerald-950/15"
                  : "border-slate-800 bg-slate-900/70"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    {isLeader && <Trophy className="h-4 w-4 text-amber-400" />}
                    <h2 className="text-lg font-bold text-white">
                      {getModelDisplayName(entry.model_version)}
                    </h2>
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-400">
                    {entry.label} · {(entry.param_count / 1e6).toFixed(2)}M params ·{" "}
                    {entry.architecture?.n_layers}L/{entry.architecture?.n_heads}H/d=
                    {entry.architecture?.d_model}
                  </p>
                </div>
                {data.active_version === entry.model_version && (
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    DEFAULT
                  </span>
                )}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-[11px] text-slate-400">Answer Acc (3k)</p>
                  <p className="mt-1 text-lg font-bold text-emerald-300">
                    {entry.benchmark_3000?.overall?.answer_acc?.toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-[11px] text-slate-400">Exact Call</p>
                  <p className="mt-1 text-lg font-bold text-white">
                    {entry.benchmark_3000?.overall?.exact_call_acc?.toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-[11px] text-slate-400">Macro F1</p>
                  <p className="mt-1 text-lg font-bold text-cyan-300">
                    {(entry.classification_metrics.f1_macro * 100).toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <p className="text-[11px] text-slate-400">OvR Macro AUC</p>
                  <p className="mt-1 text-lg font-bold text-indigo-300">
                    {entry.macro_auc?.toFixed(4)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {v2 && v1 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Per-Category Unseen Answer Accuracy Delta (Luna 3M → Tera 11M)
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Official 3,000-row held-out evaluation split across all 7 tool-routing categories.
              </p>
            </div>
            <Link
              href="/metrics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
            >
              Deep Charts &amp; ROC <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-4">Category</th>
                  <th className="py-3 pr-4">Luna (3M) Acc</th>
                  <th className="py-3 pr-4">Tera (11M) Acc</th>
                  <th className="py-3 pr-4">Tera Exact Call</th>
                  <th className="py-3">Improvement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {categories.map((cat) => {
                  const s1 = v1.benchmark_3000?.by_category?.[cat];
                  const s2 = v2.benchmark_3000?.by_category?.[cat];
                  const delta = (s2?.answer_acc ?? 0) - (s1?.answer_acc ?? 0);
                  return (
                    <tr key={cat} className="hover:bg-slate-800/30">
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-200">
                        {cat}
                      </td>
                      <td className="py-3 pr-4 text-slate-400">
                        {s1 ? `${s1.answer_acc.toFixed(2)}%` : "—"}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-white">
                        {s2 ? `${s2.answer_acc.toFixed(2)}%` : "—"}
                      </td>
                      <td className="py-3 pr-4 text-slate-300">
                        {s2 ? `${s2.exact_call_acc.toFixed(2)}%` : "—"}
                      </td>
                      <td
                        className={`py-3 font-mono text-xs font-semibold ${
                          delta >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {delta >= 0 ? `+${delta.toFixed(2)}%` : `${delta.toFixed(2)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
