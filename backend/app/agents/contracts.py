"""Typed Actor-Model inter-agent communication contracts (Eq. 6, Section V-B)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

AgentRole = Literal[
    "query_orchestrator",
    "data_ingestion",
    "data_analyst",
    "visualization_reporting",
    "insight_critic",
]

AgentStatus = Literal[
    "waiting",
    "planning",
    "running",
    "validating",
    "retrying",
    "completed",
    "failed",
    "cancelled",
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ResourceBounds(BaseModel):
    memory_limit_mb: int = 2048
    timeout_seconds: int = 30
    max_attempts: int = Field(default=5, ge=1, le=5)
    forbidden_modules: list[str] = Field(
        default_factory=lambda: ["os", "sys", "subprocess", "socket", "requests", "urllib"]
    )


class IsolatedSchemaContext(BaseModel):
    dataset_id: str
    tables: list[str] = Field(default_factory=list)
    selected_columns: list[str] = Field(default_factory=list)
    column_types: dict[str, str] = Field(default_factory=dict)
    verified_joins: list[dict[str, Any]] = Field(default_factory=list)
    inferred_joins: list[dict[str, Any]] = Field(default_factory=list)
    domain: str = "general"


class AgentMessage(BaseModel):
    """Strict Pydantic Actor-Model payload: M_{i->j} = <TaskID, Phi, S_subset, C_exec, Psi_output>."""

    task_id: str = Field(default_factory=lambda: f"task_{uuid.uuid4().hex[:8]}")
    run_id: str
    parent_task_id: str | None = None
    source_agent: AgentRole
    destination_agent: AgentRole
    directive: str = Field(..., min_length=2)
    isolated_schema: IsolatedSchemaContext
    input_artifacts: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    resource_bounds: ResourceBounds = Field(default_factory=ResourceBounds)
    max_attempts: int = Field(default=5, ge=1, le=5)
    expected_output_schema: dict[str, str] = Field(default_factory=dict)
    status: AgentStatus = "waiting"
    validation_result: dict[str, Any] = Field(default_factory=dict)
    error_info: str | None = None
    started_at: str = Field(default_factory=utc_now_iso)
    completed_at: str | None = None


class DAGNode(BaseModel):
    node_id: str
    agent: AgentRole
    title: str
    directive: str
    dependencies: list[str] = Field(default_factory=list)
    status: AgentStatus = "waiting"
    parallel_group: int = 0
    started_at: str | None = None
    completed_at: str | None = None
    duration_ms: float = 0.0
    model_used: str | None = None
    tokens_used: int = 0
    retry_count: int = 0
    output_summary: str = ""
    error_info: str | None = None


class ExecutionDAG(BaseModel):
    run_id: str
    query: str
    complexity_score: int
    tier: Literal["fast", "reasoning"]
    consensus_mode: Literal["single_plan", "multi_plan_consensus"] = "single_plan"
    consensus_similarity: float | None = None
    aop_checks: dict[str, bool] = Field(
        default_factory=lambda: {"solvability": True, "completeness": True, "non_redundancy": True}
    )
    nodes: list[DAGNode] = Field(default_factory=list)


class LoopAttemptRecord(BaseModel):
    attempt: int
    phase: Literal["sample_10pct", "full_dataset"]
    code: str
    code_diff_summary: str = ""
    ast_valid: bool
    ast_violations: list[str] = Field(default_factory=list)
    sql_valid: bool = True
    sql_violations: list[str] = Field(default_factory=list)
    exit_code: int
    error_category: str | None = None
    sanitized_stderr: str = ""
    levenshtein_similarity: float | None = None
    critic_diagnosis: str = ""
    repair_instruction: str = ""
    duration_ms: float = 0.0
    passed: bool = False
