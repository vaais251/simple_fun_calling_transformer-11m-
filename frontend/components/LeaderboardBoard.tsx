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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-600">
            <RefreshCw className="h-3.5 w-3.5" />
            ISR (60s) + Live Human-Feedback Arena
          </span>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Model Benchmark Leaderboard</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Compare <strong className="text-emerald-700">Tera (11M)</strong> vs{" "}
            <strong className="text-amber-700">Luna (3M)</strong> across parameters, 3,000-row
            benchmark accuracy, and live user{" "}
            <span className="font-medium text-emerald-700">True</span>/
            <span className="font-medium text-rose-600">False</span> votes that dynamically move
            model ranks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              live
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-700"
            }`}
          >
            {live ? "Live MongoDB Standings" : "Offline Build Fallback"}
          </span>
          <button
            type="button"
            onClick={syncLive}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:text-slate-900 disabled:opacity-60"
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            Test &amp; Vote <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Live Ranked Standings Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Live Model Standings</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Ranked by Combined Score (40% 3,000-row benchmark accuracy + 60% live user True/False
              accuracy; defaults to benchmark accuracy before votes are cast).
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-3 pr-4">Rank</th>
                <th className="py-3 pr-4">Model</th>
                <th className="py-3 pr-4">Parameters</th>
                <th className="py-3 pr-4">Benchmark Acc</th>
                <th className="py-3 pr-4">User Votes (T / F)</th>
                <th className="py-3 pr-4">Human Acc</th>
                <th className="py-3 text-right">Rank Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.models.map((entry, idx) => {
                const fb = entry.human_feedback;
                const rank = fb?.rank ?? idx + 1;
                const delta = fb?.rank_delta ?? 0;
                const benchAcc = entry.benchmark_3000?.overall?.answer_acc ?? 0;
                const rankScore = fb?.rank_score ?? benchAcc;
                return (
                  <tr
                    key={entry.model_version}
                    className={rank === 1 ? "bg-emerald-50/50" : "hover:bg-slate-50"}
                  >
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                            rank === 1
                              ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          #{rank}
                        </span>
                        {delta > 0 ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                            <ArrowUp className="h-3 w-3" />+{delta}
                          </span>
                        ) : delta < 0 ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-800">
                            <ArrowDown className="h-3 w-3" />
                            {delta}
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-slate-400">
                            <Minus className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-2">
                        {rank === 1 && <Trophy className="h-4 w-4 text-amber-500" />}
                        <span className="font-bold text-slate-900">
                          {getModelDisplayName(entry.model_version)}
                        </span>
                      </div>
                      <span className="block font-mono text-[11px] text-slate-500">
                        {entry.architecture?.n_layers}L / {entry.architecture?.n_heads}H / d=
                        {entry.architecture?.d_model}
                      </span>
                    </td>
                    <td className="py-4 pr-4 font-mono text-xs font-semibold text-sky-700">
                      {(entry.param_count / 1e6).toFixed(2)}M
                    </td>
                    <td className="py-4 pr-4 font-mono text-xs font-semibold text-slate-800">
                      {benchAcc.toFixed(2)}%
                    </td>
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          {fb?.true_votes ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-rose-700 ring-1 ring-rose-200">
                          <XCircle className="h-3 w-3" />
                          {fb?.false_votes ?? 0}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 pr-4 font-mono text-xs text-slate-600">
                      {fb?.human_accuracy !== null && fb?.human_accuracy !== undefined
                        ? `${fb.human_accuracy.toFixed(1)}% (${fb.total_votes})`
                        : "No votes yet"}
                    </td>
                    <td className="py-4 text-right">
                      <span className="rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-sm font-bold text-emerald-700 ring-1 ring-slate-200">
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
              className={`rounded-2xl border p-6 shadow-sm ${
                isLeader
                  ? "border-emerald-300 bg-emerald-50/40"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    {isLeader && <Trophy className="h-4 w-4 text-amber-500" />}
                    <h2 className="text-lg font-bold text-slate-900">
                      {getModelDisplayName(entry.model_version)}
                    </h2>
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-500">
                    {entry.label} · {(entry.param_count / 1e6).toFixed(2)}M params ·{" "}
                    {entry.architecture?.n_layers}L/{entry.architecture?.n_heads}H/d=
                    {entry.architecture?.d_model}
                  </p>
                </div>
                {data.active_version === entry.model_version && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    DEFAULT
                  </span>
                )}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">Answer Acc (3k)</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    {entry.benchmark_3000?.overall?.answer_acc?.toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">Exact Call</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {entry.benchmark_3000?.overall?.exact_call_acc?.toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">Macro F1</p>
                  <p className="mt-1 text-lg font-bold text-sky-700">
                    {(entry.classification_metrics.f1_macro * 100).toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">OvR Macro AUC</p>
                  <p className="mt-1 text-lg font-bold text-indigo-700">
                    {entry.macro_auc?.toFixed(4)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {v2 && v1 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Per-Category Unseen Answer Accuracy Delta (Luna 3M → Tera 11M)
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Official 3,000-row held-out evaluation split across all 7 tool-routing categories.
              </p>
            </div>
            <Link
              href="/metrics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Deep Charts &amp; ROC <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-3 pr-4">Category</th>
                  <th className="py-3 pr-4">Luna (3M) Acc</th>
                  <th className="py-3 pr-4">Tera (11M) Acc</th>
                  <th className="py-3 pr-4">Tera Exact Call</th>
                  <th className="py-3">Improvement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((cat) => {
                  const s1 = v1.benchmark_3000?.by_category?.[cat];
                  const s2 = v2.benchmark_3000?.by_category?.[cat];
                  const delta = (s2?.answer_acc ?? 0) - (s1?.answer_acc ?? 0);
                  return (
                    <tr key={cat} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-800">
                        {cat}
                      </td>
                      <td className="py-3 pr-4 text-slate-500">
                        {s1 ? `${s1.answer_acc.toFixed(2)}%` : "—"}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-slate-900">
                        {s2 ? `${s2.answer_acc.toFixed(2)}%` : "—"}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        {s2 ? `${s2.exact_call_acc.toFixed(2)}%` : "—"}
                      </td>
                      <td
                        className={`py-3 font-mono text-xs font-semibold ${
                          delta >= 0 ? "text-emerald-700" : "text-rose-600"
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
