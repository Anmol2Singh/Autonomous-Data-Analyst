"""Pydantic schemas for FastAPI v1 endpoints."""

from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    sandbox_mode: str
    docker_available: bool
    fast_model: str
    reasoning_model: str


class ColumnProfileSchema(BaseModel):
    name: str
    dtype: str
    null_pct: float
    distinct_count: int
    min_val: Any = None
    max_val: Any = None
    mean_val: float | None = None
    std_val: float | None = None


class DatasetProfileResponse(BaseModel):
    dataset_id: str
    file_name: str
    file_format: str
    row_count: int
    column_count: int
    table_name: str | None = None
    available_tables: list[str] = Field(default_factory=list)
    columns: list[ColumnProfileSchema] = Field(default_factory=list)
    profile_time_ms: float


class DatasetListItem(BaseModel):
    dataset_id: str
    file_name: str
    file_format: str
    size_bytes: int
    is_sample: bool = False


class AnalyzeRequest(BaseModel):
    dataset_id: str = Field(..., min_length=1)
    query: str = Field(..., min_length=2, max_length=2000)
    table_name: str | None = None


class CreateWatchRequest(BaseModel):
    dataset_id: str
    name: str = Field(..., min_length=2, max_length=120)
    interval_seconds: int = Field(default=300, ge=15, le=86400)
    min_severity: str = Field(default="medium")
    readiness_threshold: float = Field(default=80.0, ge=0.0, le=100.0)
    webhook_url: str | None = None


class CreateWorkflowRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    channel: str = Field(default="webhook")  # webhook | slack | teams | discord
    target_url: str = Field(..., min_length=8)
    trigger_on: list[str] = Field(
        default_factory=lambda: ["anomaly_detected", "readiness_low", "insight_approved"]
    )


class DispatchWorkflowRequest(BaseModel):
    event_type: str = Field(default="insight_approved")
    title: str
    payload: dict[str, Any] = Field(default_factory=dict)


class ExportPdfRequest(BaseModel):
    dataset_id: str
    query: str
    brief: dict[str, Any]
    provenance: dict[str, Any] = Field(default_factory=dict)
    chart: dict[str, Any] | None = None
    readiness: dict[str, Any] | None = None
    anomalies: list[dict[str, Any]] | None = None
    oversight_status: str = "pending_review"
    reviewer_note: str = ""
