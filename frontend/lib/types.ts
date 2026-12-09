export type UserRole = "user" | "admin";

export interface User {
  id: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface ToolStep {
  call: string;
  obs: string;
  ok: boolean;
}

export interface PredictResponse {
  id: string;
  prompt: string;
  model_version: string;
  predicted_category: string;
  steps: ToolStep[];
  final_answer: string;
  confidence: number;
  ood_flag: boolean;
  ood_zscore: number;
  latency_ms: number;
  raw_text: string;
  tokens?: string[] | null;
  attention_matrix?: number[][][] | null;
  user_verdict?: "true" | "false" | null;
  created_at: string;
}

export interface PredictionRecord {
  id: string;
  user_id: string;
  user_email: string;
  prompt: string;
  predicted_category: string;
  steps: ToolStep[];
  final_answer: string;
  confidence: number;
  ood_flag: boolean;
  ood_zscore: number;
  model_version: string;
  latency_ms: number;
  note: string;
  tags: string[];
  bookmarked: boolean;
  user_verdict?: "true" | "false" | null;
  created_at: string;
}

export interface PerClassMetric {
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface RocPoint {
  fpr: number;
  tpr: number;
}

export interface TrainingEpoch {
  epoch: number;
  train_loss: number;
  val_loss: number;
  lr: number;
  time_sec: number;
}

export interface ModelMetricsDoc {
  model_version: string;
  label: string;
  param_count: number;
  architecture: Record<string, number>;
  evaluated_at: string;
  eval_sample_size: number;
  classification_metrics: {
    accuracy: number;
    precision_macro: number;
    recall_macro: number;
    f1_macro: number;
    per_class: Record<string, PerClassMetric>;
  };
  confusion_matrix: {
    labels: string[];
    matrix: number[][];
  };
  roc_curves: {
    macro_auc: number;
    classes: Record<string, { auc: number; points: RocPoint[] }>;
  };
  benchmark_3000: {
    total_samples: number;
    overall: {
      tool_selection_acc: number;
      exact_call_acc: number;
      syntax_validity: number;
      answer_acc: number;
    };
    by_category: Record<
      string,
      {
        count: number;
        tool_selection_acc: number;
        exact_call_acc: number;
        answer_acc: number;
      }
    >;
  };
  training_history: TrainingEpoch[];
}

export interface CleaningSummary {
  cleaned_at: string;
  before_total: number;
  after_total: number;
  before_by_split: Record<string, number>;
  after_by_split: Record<string, number>;
  nulls_removed: number;
  numeric_imputed: number;
  duplicates_removed: number;
  normalized_rows: number;
  outliers_removed: number;
  iqr_bounds: Record<string, { q1: number; q3: number; low: number; high: number }>;
}

export interface MetricsApiResponse {
  metrics: ModelMetricsDoc;
  active_version: string;
  available_versions: string[];
  cleaning_summary: CleaningSummary | null;
}

export interface HumanFeedbackStats {
  true_votes: number;
  false_votes: number;
  total_votes: number;
  human_accuracy: number | null;
  rank_score: number;
  rank: number;
  rank_delta: number;
}

export interface LeaderboardEntry {
  model_version: string;
  label: string;
  param_count: number;
  architecture: Record<string, number>;
  evaluated_at: string;
  eval_sample_size: number;
  classification_metrics: {
    accuracy: number;
    precision_macro: number;
    recall_macro: number;
    f1_macro: number;
  };
  macro_auc: number;
  benchmark_3000: ModelMetricsDoc["benchmark_3000"];
  human_feedback?: HumanFeedbackStats;
}

export interface LeaderboardResponse {
  active_version: string;
  models: LeaderboardEntry[];
}

export interface HealthResponse {
  status: string;
  active_model: string;
  model_name?: string;
  model_label: string;
  param_count: number;
  architecture: Record<string, number>;
  device: string;
  available_versions: string[];
}
