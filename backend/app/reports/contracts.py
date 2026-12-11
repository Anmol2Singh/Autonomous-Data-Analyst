"""Shared versioned snapshot and export configuration contracts (Section 9)."""

from __future__ import annotations

import math
from typing import Any, Literal
from pydantic import BaseModel, Field

ReportFormat = Literal["pdf", "xlsx", "both", "html", "zip"]
ReportType = Literal[
    "comprehensive",
    "executive_summary",
    "data_quality",
    "predictive",
    "technical_audit",
    "custom_query",
]
ReportScope = Literal["current", "full_dataset", "selected", "conversation"]
SectionStatus = Literal[
    "completed",
    "not_applicable",
    "insufficient_data",
    "failed",
    "not_requested",
]


ALL_SECTION_IDS: list[str] = [
    "exec",
    "profile",
    "quality",
    "kpi",
    "eda",
    "trend",
    "corr",
    "segment",
    "anomaly",
    "forecast",
    "insights",
    "prov",
    "tech",
]


class ReportExportConfig(BaseModel):
    dataset_id: str = Field(..., min_length=1)
    query: str = Field(default="Comprehensive Autonomous Dataset Analysis")
    table_name: str | None = None
    report_name: str = Field(default="Comprehensive Data Analysis", min_length=2, max_length=140)
    format: ReportFormat = "both"
    report_type: ReportType = "comprehensive"
    scope: ReportScope = "current"
    sections: list[str] = Field(
        default_factory=lambda: [
            "exec",
            "profile",
            "quality",
            "kpi",
            "eda",
            "trend",
            "corr",
            "segment",
            "anomaly",
            "forecast",
            "insights",
            "prov",
        ]
    )
    mask_sensitive_data: bool = True
    verified_only: bool = True
    include_branding: bool = True
    include_raw_data: bool = False
    include_technical_appendix: bool = False
    include_execution_logs: bool = False
    page_size: Literal["A4", "Letter"] = "A4"
    orientation: Literal["portrait", "landscape"] = "portrait"
    theme: Literal["enterprise_navy", "modern", "minimal"] = "enterprise_navy"
    currency: str = "USD"
    organization_name: str = "ADA Enterprise Intelligence"
    confidentiality: str = "Confidential · Internal Business Use"
    decimal_precision: int = Field(default=2, ge=0, le=6)
    oversight_status: str = "pending_review"
    reviewer_note: str = ""
    # Optional frozen outputs from an active Analyst Studio session
    session_brief: dict[str, Any] | None = None
    session_provenance: dict[str, Any] | None = None
    session_chart: dict[str, Any] | None = None
    session_code: str | None = None
    session_events: list[dict[str, Any]] | None = None


class SectionCoverageItem(BaseModel):
    section_id: str
    title: str
    status: SectionStatus
    reason: str = ""
    metric_ids: list[str] = Field(default_factory=list)
    chart_ids: list[str] = Field(default_factory=list)
    source_run_ids: list[str] = Field(default_factory=list)


class MetricProvenanceEntry(BaseModel):
    metric_id: str
    name: str
    dataset_id: str
    dataset_hash: str
    source_columns: list[str] = Field(default_factory=list)
    run_id: str
    filters: str = "None (full dataset)"
    expression: str
    exact_value: Any
    formatted_value: str
    unit: str = ""
    precision: int = 2
    observation_count: int = 0
    validation_status: str = "verified"
    warnings: list[str] = Field(default_factory=list)


class ChartSpecEntry(BaseModel):
    chart_id: str
    title: str
    section_id: str
    chart_type: str
    source_columns: list[str] = Field(default_factory=list)
    observation_count: int = 0
    unit: str = ""
    interpretation: str = ""
    metric_ids: list[str] = Field(default_factory=list)
    plotly_spec: dict[str, Any]


class ReportPreviewResponse(BaseModel):
    report_name: str
    report_type: str
    format: str
    scope: str
    dataset_id: str
    dataset_hash: str
    row_count: int
    column_count: int
    masked_columns: list[str] = Field(default_factory=list)
    sections: list[SectionCoverageItem] = Field(default_factory=list)
    chart_count: int = 0
    estimated_pdf_pages: int = 0
    estimated_excel_sheets: int = 0
    warnings: list[str] = Field(default_factory=list)


class ArtifactFileRecord(BaseModel):
    format: str
    filename: str
    size_bytes: int
    sha256: str
    status: Literal["completed", "failed"] = "completed"
    error: str | None = None


class ReportJobRecord(BaseModel):
    report_id: str
    snapshot_id: str
    report_name: str
    report_type: str
    format: str
    scope: str
    dataset_id: str
    report_version: int = 1
    status: Literal["queued", "rendering", "completed", "partial", "failed"]
    created_at: str
    completed_at: str | None = None
    validation_status: str = "verified"
    artifacts: dict[str, ArtifactFileRecord] = Field(default_factory=dict)
    warnings: list[str] = Field(default_factory=list)
    error: str | None = None


def clean_finite(val: Any) -> Any:
    """Recursively convert numpy/pandas scalars and strip NaN/Infinity for strict JSON."""
    if val is None:
        return None
    if isinstance(val, dict):
        return {str(k): clean_finite(v) for k, v in val.items()}
    if isinstance(val, (list, tuple)):
        return [clean_finite(v) for v in val]
    if hasattr(val, "item"):
        return clean_finite(val.item())
    if isinstance(val, float):
        if math.isnan(val) or math.isinf(val):
            return None
        return val
    return val
