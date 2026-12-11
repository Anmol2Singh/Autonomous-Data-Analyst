export interface HealthStatus {
  status: string;
  sandbox_mode: string;
  docker_available: boolean;
  fast_model: string;
  reasoning_model: string;
}

export interface DatasetListItem {
  dataset_id: string;
  file_name: string;
  file_format: string;
  size_bytes: number;
  is_sample: boolean;
}

export interface ColumnProfile {
  name: string;
  dtype: string;
  null_pct: number;
  distinct_count: number;
  min_val?: string | number | null;
  max_val?: string | number | null;
  mean_val?: number | null;
  std_val?: number | null;
}

export interface DatasetProfile {
  dataset_id: string;
  file_name: string;
  file_format: string;
  row_count: number;
  column_count: number;
  table_name?: string | null;
  available_tables: string[];
  columns: ColumnProfile[];
  profile_time_ms: number;
}

export interface PipelineEvent {
  stage: string;
  status: "info" | "success" | "warning" | "error";
  message: string;
  data: Record<string, unknown>;
  timestamp_ms: number;
}

export interface VerifiedInsight {
  statement: string;
  provenance_keys: string[];
  verified_values: Record<string, unknown>;
}

export interface ExecutiveBriefData {
  headline: string;
  summary: string;
  unverified_keys_filtered: number;
  insights: VerifiedInsight[];
}

export interface PlotlyFigure {
  data: Record<string, unknown>[];
  layout?: Record<string, unknown>;
}

export interface ReadinessDimension {
  name: string;
  score: number;
  status: "pass" | "warn" | "fail";
  detail: string;
  affected_columns: string[];
}

export interface ReadinessReport {
  dataset_id: string;
  overall_score: number;
  grade: string;
  agent_ready: boolean;
  row_count: number;
  column_count: number;
  duplicate_rows: number;
  missing_cells: number;
  dimensions: ReadinessDimension[];
  recommendations: string[];
}

export interface PreparationResult {
  source_dataset_id: string;
  prepared_dataset_id: string;
  actions_taken: string[];
  score_before: number;
  score_after: number;
  rows_before: number;
  rows_after: number;
}

export interface ProactiveInsight {
  id: string;
  dataset_id: string;
  title: string;
  category: string;
  severity: "high" | "medium" | "low";
  explanation: string;
  evidence: Record<string, unknown>;
  recommended_query: string;
  detected_at: string;
}

export interface MonitorScanResult {
  dataset_id: string;
  scanned_at: string;
  row_count: number;
  anomaly_count: number;
  health_status: "healthy" | "attention" | "critical";
  insights: ProactiveInsight[];
}

export interface WatchRule {
  id: string;
  dataset_id: string;
  name: string;
  interval_seconds: number;
  min_severity: string;
  readiness_threshold: number;
  enabled: boolean;
  webhook_url?: string | null;
  last_run_at?: string | null;
  last_status?: string | null;
}

export interface MonitorAlert {
  id: string;
  watch_id: string;
  dataset_id: string;
  severity: string;
  title: string;
  message: string;
  triggered_at: string;
  acknowledged: boolean;
}

export interface WorkflowIntegration {
  id: string;
  name: string;
  channel: "webhook" | "slack" | "teams" | "discord";
  target_url: string;
  trigger_on: string[];
  enabled: boolean;
  created_at: string;
}

export interface WorkflowDelivery {
  id: string;
  integration_id: string;
  integration_name: string;
  event_type: string;
  status_code?: number | null;
  success: boolean;
  detail: string;
  dispatched_at: string;
}

export type ReportFormat = "pdf" | "xlsx" | "both" | "html" | "zip";
export type ReportType =
  | "comprehensive"
  | "executive_summary"
  | "data_quality"
  | "predictive"
  | "technical_audit"
  | "custom_query";

export interface ReportExportConfig {
  dataset_id: string;
  query: string;
  table_name?: string | null;
  report_name: string;
  format: ReportFormat;
  report_type: ReportType;
  scope: "current" | "full_dataset" | "selected" | "conversation";
  sections: string[];
  mask_sensitive_data: boolean;
  verified_only: boolean;
  include_branding: boolean;
  include_raw_data: boolean;
  include_technical_appendix: boolean;
  include_execution_logs: boolean;
  page_size: "A4" | "Letter";
  orientation: "portrait" | "landscape";
  currency: string;
  organization_name: string;
  oversight_status?: string;
  reviewer_note?: string;
  session_brief?: Record<string, unknown> | null;
  session_provenance?: Record<string, unknown> | null;
  session_chart?: Record<string, unknown> | null;
  session_code?: string | null;
  session_events?: Record<string, unknown>[] | null;
}

export interface SectionCoverageItem {
  section_id: string;
  title: string;
  status: string;
  reason: string;
  metric_ids: string[];
  chart_ids: string[];
}

export interface ReportPreviewResponse {
  report_name: string;
  report_type: string;
  format: string;
  scope: string;
  dataset_id: string;
  dataset_hash: string;
  row_count: number;
  column_count: number;
  masked_columns: string[];
  sections: SectionCoverageItem[];
  chart_count: number;
  estimated_pdf_pages: number;
  estimated_excel_sheets: number;
  warnings: string[];
}

export interface ArtifactFileRecord {
  format: string;
  filename: string;
  size_bytes: number;
  sha256: string;
  status: "completed" | "failed";
  error?: string | null;
}

export interface ReportJobRecord {
  report_id: string;
  snapshot_id: string;
  report_name: string;
  report_type: string;
  format: string;
  scope: string;
  dataset_id: string;
  report_version: number;
  status: "queued" | "rendering" | "completed" | "partial" | "failed";
  created_at: string;
  completed_at?: string | null;
  validation_status: string;
  artifacts: Record<string, ArtifactFileRecord>;
  warnings: string[];
  error?: string | null;
}
