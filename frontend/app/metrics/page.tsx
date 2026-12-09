"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "@/components/ChartCard";
import { Card } from "@/components/Card";
import { ErrorState, LoadingState } from "@/components/Loader";
import { useApi } from "@/hooks/useApi";
import { useRequireAuth } from "@/hooks/useAuth";
import { getModelDisplayName, MODEL_LIST } from "@/lib/models";
import type { MetricsApiResponse, RocPoint } from "@/lib/types";

const CLASS_COLORS: Record<string, string> = {
  calc: "#34d399",
  compound_interest: "#38bdf8",
  lookup_price: "#a78bfa",
  multi_step: "#f59e0b",
  no_tool: "#fb7185",
  pct_change: "#2dd4bf",
  stats: "#f472b6",
};

function interpolateTpr(points: RocPoint[], targetFpr: number): number {
  if (!points.length) return 0;
  if (targetFpr <= points[0].fpr) return points[0].tpr;
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    if (targetFpr <= p1.fpr) {
      if (p1.fpr === p0.fpr) return p1.tpr;
      const ratio = (targetFpr - p0.fpr) / (p1.fpr - p0.fpr);
      return Number((p0.tpr + ratio * (p1.tpr - p0.tpr)).toFixed(4));
    }
  }
  return points[points.length - 1].tpr;
}

export default function MetricsPage() {
  const { user, loading: authLoading } = useRequireAuth(false);
  const { request } = useApi();

  const [selectedVersion, setSelectedVersion] = useState("v2_11.5M");
  const [barView, setBarView] = useState<"overall" | "per_class">("overall");
  const [payload, setPayload] = useState<MetricsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const data = await request<MetricsApiResponse>(
        `/api/metrics?version=${encodeURIComponent(selectedVersion)}`
      );
      setPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evaluation metrics.");
    } finally {
      setLoading(false);
    }
  }, [user, selectedVersion, request]);

  useEffect(() => {
    if (user) {
      loadMetrics();
    }
  }, [user, loadMetrics]);

  const barData = useMemo<Array<Record<string, string | number>>>(() => {
    if (!payload) return [];
    const cm = payload.metrics.classification_metrics;
    if (barView === "overall") {
      return [
        { name: "Accuracy", score: Number((cm.accuracy * 100).toFixed(2)) },
        { name: "Precision (Macro)", score: Number((cm.precision_macro * 100).toFixed(2)) },
        { name: "Recall (Macro)", score: Number((cm.recall_macro * 100).toFixed(2)) },
        { name: "F1-Score (Macro)", score: Number((cm.f1_macro * 100).toFixed(2)) },
      ];
    }
    return Object.entries(cm.per_class).map(([cat, vals]) => ({
      name: cat,
      precision: Number((vals.precision * 100).toFixed(2)),
      recall: Number((vals.recall * 100).toFixed(2)),
      f1: Number((vals.f1 * 100).toFixed(2)),
    }));
  }, [payload, barView]);

  const rocSeries = useMemo(() => {
    if (!payload) return [];
    const classes = payload.metrics.roc_curves.classes;
    const fprSet = new Set<number>([0, 0.02, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 1]);
    Object.values(classes).forEach((entry) => {
      entry.points.forEach((pt) => fprSet.add(Number(pt.fpr.toFixed(4))));
    });
    const sortedFprs = Array.from(fprSet).sort((a, b) => a - b);
    return sortedFprs.map((fpr) => {
      const row: Record<string, number> = { fpr, baseline: fpr };
      Object.entries(classes).forEach(([cat, entry]) => {
        row[cat] = interpolateTpr(entry.points, fpr);
      });
      return row;
    });
  }, [payload]);

  const maxMatrixVal = useMemo(() => {
    if (!payload) return 1;
    let m = 1;
    for (const row of payload.metrics.confusion_matrix.matrix) {
      for (const cell of row) {
        if (cell > m) m = cell;
      }
    }
    return m;
  }, [payload]);

  if (authLoading || !user) {
    return <LoadingState message="Checking authentication..." />;
  }

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
            Live Evaluation Analytics (CSR · MongoDB)
          </span>
          <h1 className="mt-1 text-3xl font-bold text-white">Model Metrics &amp; Diagnostics</h1>
          <p className="mt-1 text-sm text-slate-400">
            Interactive Confusion Matrix, One-vs-Rest ROC curves, per-class F1 breakdown, and
            training loss curves persisted in MongoDB.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-1">
          {MODEL_LIST.map((m) => (
            <button
              key={m.version}
              type="button"
              onClick={() => setSelectedVersion(m.version)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                selectedVersion === m.version
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingState message={`Fetching MongoDB metrics for ${getModelDisplayName(selectedVersion)}...`} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadMetrics} />
      ) : payload ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-4">
              <p className="text-xs text-slate-400">Unseen Answer Acc (3k)</p>
              <p className="mt-1.5 text-2xl font-bold text-emerald-300">
                {payload.metrics.benchmark_3000.overall.answer_acc.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs text-slate-400">Tool Selection Acc</p>
              <p className="mt-1.5 text-2xl font-bold text-white">
                {payload.metrics.benchmark_3000.overall.tool_selection_acc.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs text-slate-400">Exact Call Acc</p>
              <p className="mt-1.5 text-2xl font-bold text-white">
                {payload.metrics.benchmark_3000.overall.exact_call_acc.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs text-slate-400">Syntax Validity</p>
              <p className="mt-1.5 text-2xl font-bold text-cyan-300">
                {payload.metrics.benchmark_3000.overall.syntax_validity.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs text-slate-400">
                Macro F1 ({payload.metrics.eval_sample_size} rows)
              </p>
              <p className="mt-1.5 text-2xl font-bold text-indigo-300">
                {(payload.metrics.classification_metrics.f1_macro * 100).toFixed(2)}%
              </p>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* 1. Metrics Bar Chart */}
            <ChartCard
              title="Classification Metrics"
              description="7-class tool-routing Accuracy, Precision, Recall, and F1-Score (%)"
              action={
                <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setBarView("overall")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      barView === "overall" ? "bg-emerald-500 text-slate-950" : "text-slate-400"
                    }`}
                  >
                    Overall
                  </button>
                  <button
                    type="button"
                    onClick={() => setBarView("per_class")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      barView === "per_class" ? "bg-emerald-500 text-slate-950" : "text-slate-400"
                    }`}
                  >
                    Per-Class
                  </button>
                </div>
              }
            >
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 10, right: 16, left: -10, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "#94a3b8", fontSize: 11 }}
                      interval={0}
                      angle={barView === "per_class" ? -20 : 0}
                      textAnchor={barView === "per_class" ? "end" : "middle"}
                    />
                    <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                    />
                    {barView === "overall" ? (
                      <Bar dataKey="score" name="Score (%)" fill="#10b981" radius={[6, 6, 0, 0]} />
                    ) : (
                      <>
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                        <Bar dataKey="precision" name="Precision %" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="recall" name="Recall %" fill="#a78bfa" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="f1" name="F1 %" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            {/* 2. 7x7 Confusion Matrix Heatmap Grid */}
            <ChartCard
              title="7×7 Confusion Matrix"
              description="Rows = True Category · Columns = Predicted Category (held-out unseen split)"
            >
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-1 text-center text-[11px]">
                  <thead>
                    <tr>
                      <th className="p-1 text-left font-mono text-[10px] text-slate-500">
                        True \ Pred
                      </th>
                      {payload.metrics.confusion_matrix.labels.map((lbl) => (
                        <th
                          key={`col-${lbl}`}
                          className="p-1 font-mono text-[10px] font-medium text-slate-400"
                        >
                          {lbl.slice(0, 7)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {payload.metrics.confusion_matrix.matrix.map((row, rIdx) => {
                      const trueLabel = payload.metrics.confusion_matrix.labels[rIdx];
                      return (
                        <tr key={`row-${trueLabel}`}>
                          <td className="pr-2 text-left font-mono text-[10px] font-semibold text-slate-300">
                            {trueLabel}
                          </td>
                          {row.map((val, cIdx) => {
                            const intensity = val / maxMatrixVal;
                            const isDiag = rIdx === cIdx;
                            const bg =
                              val === 0
                                ? "rgba(15, 23, 42, 0.7)"
                                : isDiag
                                  ? `rgba(16, 185, 129, ${(0.2 + intensity * 0.75).toFixed(2)})`
                                  : `rgba(244, 63, 94, ${(0.2 + intensity * 0.7).toFixed(2)})`;
                            return (
                              <td
                                key={`cell-${rIdx}-${cIdx}`}
                                style={{ backgroundColor: bg }}
                                title={`True: ${trueLabel}, Pred: ${payload.metrics.confusion_matrix.labels[cIdx]} -> ${val}`}
                                className="rounded-md py-2 font-mono font-semibold text-white"
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </ChartCard>

            {/* 3. One-vs-Rest ROC Curves */}
            <ChartCard
              title="One-vs-Rest (OvR) ROC Curves"
              description={`Macro AUC = ${payload.metrics.roc_curves.macro_auc.toFixed(4)} · Derived from Transformer decision softmax logits`}
            >
              <div className="h-[310px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rocSeries} margin={{ top: 10, right: 16, left: -10, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="fpr"
                      type="number"
                      domain={[0, 1]}
                      tick={{ fill: "#94a3b8", fontSize: 11 }}
                      label={{ value: "False Positive Rate", position: "insideBottom", offset: -4, fill: "#64748b", fontSize: 11 }}
                    />
                    <YAxis
                      domain={[0, 1]}
                      tick={{ fill: "#94a3b8", fontSize: 11 }}
                      label={{ value: "TPR", angle: -90, position: "insideLeft", fill: "#64748b", fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: "10px",
                        fontSize: "11px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <ReferenceLine
                      segment={[
                        { x: 0, y: 0 },
                        { x: 1, y: 1 },
                      ]}
                      stroke="#475569"
                      strokeDasharray="4 4"
                    />
                    {Object.entries(payload.metrics.roc_curves.classes).map(([cat, entry]) => (
                      <Line
                        key={cat}
                        type="monotone"
                        dataKey={cat}
                        name={`${cat} (AUC ${entry.auc.toFixed(3)})`}
                        stroke={CLASS_COLORS[cat] || "#34d399"}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            {/* 4. Training & Validation Loss Curve */}
            <ChartCard
              title="Training & Validation Loss Curve"
              description={`Epoch-by-epoch masked Cross-Entropy convergence for ${payload.metrics.label}`}
            >
              <div className="h-[310px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={payload.metrics.training_history}
                    margin={{ top: 10, right: 16, left: -10, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="epoch" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Line
                      type="monotone"
                      dataKey="train_loss"
                      name="Train Loss"
                      stroke="#38bdf8"
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="val_loss"
                      name="Validation Loss"
                      stroke="#10b981"
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>

          {payload.cleaning_summary && (
            <Card
              title="Stage 2 Data Cleaning Telemetry"
              subtitle="Live summary loaded from data/processed/cleaning_summary.json"
            >
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <p className="text-slate-400">Rows Before → After</p>
                  <p className="mt-1 font-mono text-base font-bold text-white">
                    {payload.cleaning_summary.before_total.toLocaleString()} →{" "}
                    <span className="text-emerald-400">
                      {payload.cleaning_summary.after_total.toLocaleString()}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <p className="text-slate-400">Duplicates Removed</p>
                  <p className="mt-1 font-mono text-base font-bold text-cyan-300">
                    {payload.cleaning_summary.duplicates_removed.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <p className="text-slate-400">IQR Outliers Removed</p>
                  <p className="mt-1 font-mono text-base font-bold text-amber-300">
                    {payload.cleaning_summary.outliers_removed.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <p className="text-slate-400">IQR char_len Bounds</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-200">
                    [{payload.cleaning_summary.iqr_bounds.char_len?.low},{" "}
                    {payload.cleaning_summary.iqr_bounds.char_len?.high}]
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <p className="text-slate-400">IQR token_len Bounds</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-200">
                    [{payload.cleaning_summary.iqr_bounds.token_len?.low},{" "}
                    {payload.cleaning_summary.iqr_bounds.token_len?.high}]
                  </p>
                </div>
              </div>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}
