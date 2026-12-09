import { LeaderboardBoard } from "@/components/LeaderboardBoard";
import type { LeaderboardEntry, LeaderboardResponse } from "@/lib/types";

export const revalidate = 60;

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

const FALLBACK_MODELS: LeaderboardEntry[] = [
  {
    model_version: "v2_11.5M",
    label: "Tera (11M) — Scaled Transformer",
    param_count: 11486976,
    architecture: { n_layers: 6, n_heads: 6, d_model: 384, d_ff: 1536, max_seq_len: 192 },
    evaluated_at: "Snapshot fallback (backend offline)",
    eval_sample_size: 350,
    classification_metrics: {
      accuracy: 0.9857,
      precision_macro: 0.9857,
      recall_macro: 0.9857,
      f1_macro: 0.9857,
    },
    macro_auc: 0.9719,
    benchmark_3000: {
      total_samples: 3000,
      overall: {
        tool_selection_acc: 98.0,
        exact_call_acc: 97.73,
        syntax_validity: 99.24,
        answer_acc: 97.5,
      },
      by_category: {
        calc: { count: 503, tool_selection_acc: 100.0, exact_call_acc: 100.0, answer_acc: 100.0 },
        compound_interest: { count: 437, tool_selection_acc: 100.0, exact_call_acc: 100.0, answer_acc: 98.63 },
        lookup_price: { count: 444, tool_selection_acc: 100.0, exact_call_acc: 100.0, answer_acc: 100.0 },
        multi_step: { count: 455, tool_selection_acc: 86.81, exact_call_acc: 86.81, answer_acc: 86.59 },
        no_tool: { count: 352, tool_selection_acc: 100.0, exact_call_acc: 100.0, answer_acc: 100.0 },
        pct_change: { count: 443, tool_selection_acc: 100.0, exact_call_acc: 100.0, answer_acc: 100.0 },
        stats: { count: 366, tool_selection_acc: 100.0, exact_call_acc: 97.81, answer_acc: 97.81 },
      },
    },
    human_feedback: {
      true_votes: 0,
      false_votes: 0,
      total_votes: 0,
      human_accuracy: null,
      rank_score: 97.5,
      rank: 1,
      rank_delta: 0,
    },
  },
  {
    model_version: "v1_3.7M",
    label: "Luna (3M) — Baseline Transformer",
    param_count: 3721984,
    architecture: { n_layers: 4, n_heads: 4, d_model: 256, d_ff: 1024, max_seq_len: 192 },
    evaluated_at: "Snapshot fallback (backend offline)",
    eval_sample_size: 350,
    classification_metrics: {
      accuracy: 0.8429,
      precision_macro: 0.85,
      recall_macro: 0.8429,
      f1_macro: 0.8446,
    },
    macro_auc: 0.9578,
    benchmark_3000: {
      total_samples: 3000,
      overall: {
        tool_selection_acc: 77.83,
        exact_call_acc: 71.37,
        syntax_validity: 94.49,
        answer_acc: 77.47,
      },
      by_category: {
        calc: { count: 547, tool_selection_acc: 82.63, exact_call_acc: 79.16, answer_acc: 74.41 },
        compound_interest: { count: 538, tool_selection_acc: 100.0, exact_call_acc: 98.14, answer_acc: 84.94 },
        lookup_price: { count: 380, tool_selection_acc: 10.0, exact_call_acc: 10.0, answer_acc: 100.0 },
        multi_step: { count: 485, tool_selection_acc: 100.0, exact_call_acc: 96.29, answer_acc: 86.6 },
        no_tool: { count: 258, tool_selection_acc: 13.57, exact_call_acc: 13.57, answer_acc: 13.57 },
        pct_change: { count: 453, tool_selection_acc: 98.9, exact_call_acc: 90.73, answer_acc: 90.95 },
        stats: { count: 339, tool_selection_acc: 100.0, exact_call_acc: 67.55, answer_acc: 62.83 },
      },
    },
    human_feedback: {
      true_votes: 0,
      false_votes: 0,
      total_votes: 0,
      human_accuracy: null,
      rank_score: 77.47,
      rank: 2,
      rank_delta: 0,
    },
  },
];

async function fetchLeaderboard(): Promise<{
  data: LeaderboardResponse;
  live: boolean;
}> {
  try {
    const resp = await fetch(`${API_URL}/api/leaderboard`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const parsed: LeaderboardResponse = await resp.json();
    if (!parsed.models?.length) throw new Error("Empty leaderboard");
    return { data: parsed, live: true };
  } catch {
    return {
      data: { active_version: "v2_11.5M", models: FALLBACK_MODELS },
      live: false,
    };
  }
}

export default async function LeaderboardPage() {
  const { data, live } = await fetchLeaderboard();
  return <LeaderboardBoard initialData={data} initialLive={live} />;
}
