"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Cpu, Loader2, RefreshCw, Shield, Trash2 } from "lucide-react";
import { Card } from "@/components/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/Loader";
import { useApi } from "@/hooks/useApi";
import { useRequireAuth } from "@/hooks/useAuth";
import { getModelDisplayName, MODEL_LIST } from "@/lib/models";
import type { HealthResponse, PredictionRecord, User } from "@/lib/types";

interface AdminLogsResponse {
  total: number;
  limit: number;
  skip: number;
  logs: PredictionRecord[];
}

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

export default function AdminPage() {
  const { user, loading: authLoading } = useRequireAuth(true);
  const { request } = useApi();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<PredictionRecord[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [logCategory, setLogCategory] = useState("all");
  const [logEmail, setLogEmail] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [switchingVersion, setSwitchingVersion] = useState<string | null>(null);
  const [swapBanner, setSwapBanner] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    setLoading(true);
    setError(null);
    try {
      const logParams = new URLSearchParams({ limit: "40" });
      if (logCategory !== "all") logParams.set("category", logCategory);
      if (logEmail.trim()) logParams.set("user_email", logEmail.trim());

      const [healthData, usersData, logsData] = await Promise.all([
        request<HealthResponse>("/api/health"),
        request<User[]>("/api/admin/users"),
        request<AdminLogsResponse>(`/api/admin/logs?${logParams.toString()}`),
      ]);
      setHealth(healthData);
      setUsers(usersData);
      setLogs(logsData.logs);
      setTotalLogs(logsData.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin dashboard.");
    } finally {
      setLoading(false);
    }
  }, [user, logCategory, logEmail, request]);

  useEffect(() => {
    if (user?.role === "admin") {
      loadAll();
    }
  }, [user, loadAll]);

  const handleHotSwap = async (version: "v2_11.5M" | "v1_3.7M") => {
    setSwitchingVersion(version);
    setSwapBanner(null);
    setError(null);
    try {
      const res = await request<{ message: string }>("/api/admin/model/reload", {
        method: "POST",
        body: JSON.stringify({ version }),
      });
      setSwapBanner(res.message);
      const healthData = await request<HealthResponse>("/api/health");
      setHealth(healthData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Model reload failed.");
    } finally {
      setSwitchingVersion(null);
    }
  };

  const handleRoleToggle = async (target: User) => {
    const nextRole = target.role === "admin" ? "user" : "admin";
    try {
      const updated = await request<User>(`/api/admin/users/${target.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: nextRole }),
      });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user role.");
    }
  };

  const handleDeleteUser = async (target: User) => {
    try {
      await request(`/api/admin/users/${target.id}`, { method: "DELETE" });
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete user.");
    }
  };

  if (authLoading || !user || user.role !== "admin") {
    return <LoadingState message="Verifying admin privileges..." />;
  }

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Shield className="h-3.5 w-3.5" />
            Admin Control Plane (RBAC Protected)
          </span>
          <h1 className="mt-1 text-3xl font-bold text-white">System &amp; Model Administration</h1>
          <p className="mt-1 text-sm text-slate-400">
            Hot-swap live Transformer checkpoints, manage user roles, and audit global inference
            logs.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Data
        </button>
      </div>

      {error && <ErrorState message={error} onRetry={loadAll} />}

      {loading && !health ? (
        <LoadingState message="Loading admin panels..." />
      ) : (
        <>
          <Card
            title="Live Model Hot-Swap"
            subtitle="Switch the active PyTorch checkpoint in memory with zero server restart."
            action={
              health && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-semibold text-emerald-300">
                  <Cpu className="h-3.5 w-3.5" />
                  Active: {getModelDisplayName(health.active_model)} ({(health.param_count / 1e6).toFixed(2)}M ·{" "}
                  {health.device})
                </span>
              )
            }
          >
            <div className="space-y-4">
              {swapBanner && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-2.5 text-xs font-medium text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  {swapBanner}
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                {MODEL_LIST.map((item) => {
                  const isActive = health?.active_model === item.version;
                  const isBusy = switchingVersion === item.version;
                  return (
                    <div
                      key={item.version}
                      className={`flex flex-col justify-between rounded-xl border p-4 ${
                        isActive
                          ? "border-emerald-500/50 bg-emerald-950/20"
                          : "border-slate-800 bg-slate-950/70"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-white">{item.fullLabel}</h3>
                          {isActive && (
                            <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              DEFAULT
                            </span>
                          )}
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-slate-400">
                          {item.arch} · {item.params} params · {item.accuracy} unseen acc
                        </p>
                        <p className="mt-1.5 text-xs text-slate-400">{item.description}</p>
                      </div>

                      <button
                        type="button"
                        disabled={isActive || switchingVersion !== null}
                        onClick={() => handleHotSwap(item.version)}
                        className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {isActive ? "Currently Default" : `Set Default to ${item.name}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          <Card
            title="User Management"
            subtitle="Promote or demote RBAC roles and remove accounts (self-deletion is blocked)."
          >
            {users.length === 0 ? (
              <EmptyState title="No users found" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                      <th className="py-2.5 pr-4">Email</th>
                      <th className="py-2.5 pr-4">Role</th>
                      <th className="py-2.5 pr-4">Created</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {users.map((u) => {
                      const isSelf = u.id === user.id;
                      return (
                        <tr key={u.id}>
                          <td className="py-3 pr-4 font-medium text-slate-100">
                            {u.email}{" "}
                            {isSelf && (
                              <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                YOU
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                u.role === "admin"
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="py-3 pr-4 font-mono text-xs text-slate-400">
                            {u.created_at.slice(0, 19).replace("T", " ")}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleRoleToggle(u)}
                                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {u.role === "admin" ? "Demote to User" : "Promote to Admin"}
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleDeleteUser(u)}
                                title="Delete user"
                                className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Global Prediction Audit Logs"
            subtitle={`Showing ${logs.length} of ${totalLogs} inference runs across all accounts`}
          >
            <div className="mb-4 flex flex-wrap gap-3">
              <input
                type="text"
                value={logEmail}
                onChange={(e) => setLogEmail(e.target.value)}
                placeholder="Filter by user email..."
                className="flex-1 min-w-[200px] rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-emerald-500"
              />
              <select
                value={logCategory}
                onChange={(e) => setLogCategory(e.target.value)}
                aria-label="Filter logs by category"
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-emerald-500"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === "all" ? "All Categories" : cat}
                  </option>
                ))}
              </select>
            </div>

            {logs.length === 0 ? (
              <EmptyState
                title="No prediction logs match"
                description="Inference traces from users will appear here automatically."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 uppercase tracking-wider text-slate-400">
                      <th className="py-2.5 pr-3">User</th>
                      <th className="py-2.5 pr-3">Model</th>
                      <th className="py-2.5 pr-3">Category</th>
                      <th className="py-2.5 pr-3">Prompt</th>
                      <th className="py-2.5 pr-3">Confidence</th>
                      <th className="py-2.5">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {logs.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 pr-3 text-slate-300">{entry.user_email}</td>
                        <td className="py-2.5 pr-3 font-mono text-emerald-300">
                          {getModelDisplayName(entry.model_version)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-cyan-300">
                          {entry.predicted_category}
                        </td>
                        <td className="max-w-xs truncate py-2.5 pr-3 text-slate-200">
                          {entry.prompt}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">
                          {(entry.confidence * 100).toFixed(1)}%
                        </td>
                        <td className="py-2.5 font-mono text-slate-400">{entry.latency_ms}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
