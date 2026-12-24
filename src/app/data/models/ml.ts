// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** Domain-agnostic types for fbmcp-ml primitives accessed via fbmcp-c (/api/v1/ml/*). */

export type MlResultStatus = 'ok' | 'insufficient_data';

export interface MlStatus {
  configured: boolean;
  reachable: boolean;
  version: string | null;
}

// --- Primitive 1: Anomaly Detection ---

export type MlAnomalyMethod = 'auto' | 'stl_mad' | 'ewma' | 'isolation_forest';
export type MlAnomalyDirection = 'high' | 'low' | 'normal';

export interface MlTimeSeriesPoint {
  ts: string;
  value?: number;
  metrics?: Record<string, number>;
  entity_id?: string;
}

export interface MlAnomalyDetectRequest {
  points: MlTimeSeriesPoint[];
  method?: MlAnomalyMethod;
  seasonal_period?: number;
  sensitivity?: number;
  ewma_alpha?: number;
  contamination?: number;
  min_points?: number;
  evaluate_last_n?: number;
}

export interface MlFeatureDeviation {
  feature: string;
  value: number;
  z_score: number;
}

export interface MlAnomalyPointResult {
  ts: string;
  value: number | null;
  expected: number | null;
  lower: number | null;
  upper: number | null;
  seasonal: number | null;
  trend: number | null;
  score: number;
  is_anomaly: boolean;
  direction: MlAnomalyDirection;
  top_features: MlFeatureDeviation[];
}

export interface MlEntityAnomalyResult {
  entity_id: string;
  status: MlResultStatus;
  reason: string | null;
  method_used: MlAnomalyMethod | null;
  seasonal_period_used: number | null;
  total_points: number;
  anomaly_count: number;
  points: MlAnomalyPointResult[];
}

export interface MlAnomalyDetectResponse {
  status: MlResultStatus;
  entities: MlEntityAnomalyResult[];
}

// --- Primitive 2: Dimension Attribution & Lift ---

export interface MlDimensionSlice {
  dimensions: Record<string, string>;
  value: number;
}

export interface MlAttributionExplainRequest {
  baseline: MlDimensionSlice[];
  current: MlDimensionSlice[];
  baseline_scale?: number;
  max_combination_size?: number;
  min_support?: number;
  top_k?: number;
  deduplicate_redundant?: boolean;
}

export interface MlAttributionDriver {
  dimensions: Record<string, string>;
  combination_size: number;
  baseline_value: number;
  current_value: number;
  delta: number;
  delta_share: number;
  baseline_share: number;
  current_share: number;
  lift: number | null;
  share_lift: number | null;
  is_new: boolean;
  score: number;
}

export interface MlAttributionExplainResponse {
  status: MlResultStatus;
  reason: string | null;
  baseline_total: number;
  current_total: number;
  total_delta: number;
  relative_change: number | null;
  drivers: MlAttributionDriver[];
}

// --- Primitive 3: Supervised Entity Risk / Propensity Scoring ---

export type MlModelAlgorithm = 'auto' | 'logistic' | 'gbdt';
export type MlRiskBand = 'low' | 'medium' | 'high';
export type MlFeatureValue = number | string | boolean | null;

export interface MlTrainingRow {
  entity_id: string;
  ts: string;
  features: Record<string, MlFeatureValue>;
  label: 0 | 1;
}

export interface MlModelTrainRequest {
  model_id: string;
  rows: MlTrainingRow[];
  algorithm?: MlModelAlgorithm;
  validation_fraction?: number;
  min_rows?: number;
  min_positives?: number;
  min_auc?: number;
  metadata?: Record<string, unknown>;
}

export interface MlModelMetrics {
  roc_auc: number;
  pr_auc: number;
  brier_score: number;
  positive_rate_train: number;
  positive_rate_val: number;
  train_rows: number;
  val_rows: number;
}

export interface MlFeatureStat {
  name: string;
  kind: 'numeric' | 'categorical';
  importance: number;
  mean: number | null;
  std: number | null;
  median: number | null;
  top_categories: Record<string, number> | null;
}

export interface MlModelSummary {
  model_id: string;
  version: number;
  algorithm_used: MlModelAlgorithm;
  trained_at: string;
  schema_hash: string;
  feature_names: string[];
  metrics: MlModelMetrics;
  feature_stats: MlFeatureStat[];
  metadata: Record<string, unknown>;
}

export interface MlModelTrainResponse {
  status: MlResultStatus;
  reason: string | null;
  model: MlModelSummary | null;
}

export interface MlScoringRow {
  entity_id: string;
  features: Record<string, MlFeatureValue>;
}

export interface MlModelScoreRequest {
  rows: MlScoringRow[];
  top_reasons?: number;
  high_threshold?: number;
  medium_threshold?: number;
}

export interface MlFeatureContribution {
  feature: string;
  value: MlFeatureValue;
  impact: number;
}

export interface MlEntityScoreResult {
  entity_id: string;
  score: number;
  risk_band: MlRiskBand;
  reasons: MlFeatureContribution[];
}

export interface MlModelScoreResponse {
  status: MlResultStatus;
  model_id: string;
  version: number;
  schema_warnings: string[];
  scores: MlEntityScoreResult[];
}

export interface MlDriftCheckRequest {
  rows: MlScoringRow[];
  z_threshold?: number;
  tvd_threshold?: number;
}

export interface MlFeatureDrift {
  feature: string;
  kind: 'numeric' | 'categorical';
  metric_name: string;
  drift_value: number;
  is_drifted: boolean;
}

export interface MlDriftCheckResponse {
  status: MlResultStatus;
  reason: string | null;
  model_id: string;
  version: number;
  sample_size: number;
  drifted_feature_count: number;
  overall_drifted: boolean;
  features: MlFeatureDrift[];
}

// --- Primitive 4: Sequence & Precursor Mining ---

export interface MlSequenceEvent {
  entity_id: string;
  ts: string;
  event_type: string;
}

export interface MlPrecursorMineRequest {
  events: MlSequenceEvent[];
  target_event_type: string;
  lookback_seconds?: number;
  max_sequence_length?: number;
  min_target_occurrences?: number;
  min_pattern_support?: number;
  min_lift?: number;
  top_k?: number;
  recent_events?: MlSequenceEvent[];
}

export interface MlPrecursorPattern {
  sequence: string[];
  target_occurrences: number;
  baseline_occurrences: number;
  target_rate: number;
  baseline_rate: number;
  lift: number;
  confidence: number;
  median_lead_seconds: number;
}

export interface MlEntityEarlyWarning {
  entity_id: string;
  warning_score: number;
  matched_patterns: string[][];
  estimated_lead_seconds: number | null;
}

export interface MlPrecursorMineResponse {
  status: MlResultStatus;
  reason: string | null;
  target_event_type: string;
  target_windows: number;
  baseline_windows: number;
  patterns: MlPrecursorPattern[];
  warnings: MlEntityEarlyWarning[];
}

// --- Primitive 5: Time-Series & Pace Forecasting ---

export type MlForecastMethod = 'auto' | 'ets' | 'theta' | 'linear';

export interface MlForecastPointInput {
  ts: string;
  value: number;
  entity_id?: string;
}

export interface MlForecastPredictRequest {
  points: MlForecastPointInput[];
  horizon?: number;
  method?: MlForecastMethod;
  seasonal_period?: number;
  non_negative?: boolean;
  min_points?: number;
}

export interface MlForecastStep {
  ts: string;
  p10: number;
  p50: number;
  p90: number;
}

export interface MlEntityForecastResult {
  entity_id: string;
  status: MlResultStatus;
  reason: string | null;
  method_used: MlForecastMethod | null;
  seasonal_period_used: number | null;
  history_points: number;
  backtest_mae: number | null;
  backtest_mape: number | null;
  forecast: MlForecastStep[];
}

export interface MlForecastPredictResponse {
  status: MlResultStatus;
  entities: MlEntityForecastResult[];
}

export interface MlHistoricalPacePoint {
  target_id: string;
  lead_offset: number;
  value: number;
}

export interface MlCurrentPacePoint {
  target_id: string;
  lead_offset: number;
  current_value: number;
}

export interface MlPaceForecastRequest {
  history: MlHistoricalPacePoint[];
  current: MlCurrentPacePoint[];
  min_history_targets?: number;
}

export interface MlPaceTargetForecast {
  target_id: string;
  status: MlResultStatus;
  reason: string | null;
  lead_offset: number;
  current_value: number;
  projected_p10: number | null;
  projected_p50: number | null;
  projected_p90: number | null;
  typical_completion_ratio: number | null;
  matched_history_count: number;
}

export interface MlPaceForecastResponse {
  status: MlResultStatus;
  targets: MlPaceTargetForecast[];
}
