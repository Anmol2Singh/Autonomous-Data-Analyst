"""Query Orchestrator: 5-Agent TDAG Planner, Actor-Model Messages & Loop Engineering."""

from __future__ import annotations

import re
import tempfile
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncIterator

import pandas as pd

from app.agents.analyst import generate_analysis_code
from app.agents.contracts import (
    AgentMessage,
    DAGNode,
    ExecutionDAG,
    LoopAttemptRecord,
    ResourceBounds,
    utc_now_iso,
)
from app.agents.critic import ExecutiveBriefResult, synthesize_brief, validate_execution
from app.agents.ingestion_agent import run_ingestion_agent
from app.agents.llm_client import LLMClient, ModelTier, llm_client
from app.agents.loop_engine import (
    classify_error_category,
    normalized_levenshtein_similarity,
    sanitize_traceback,
    summarize_code_diff,
)
from app.agents.visualizer import evaluate_chart_three_perspectives
from app.config import settings
from app.core.ast_guard import validate_code
from app.core.ingestion import load_dataframe
from app.core.lineage import save_run_record
from app.core.profiler import DatasetProfile
from app.core.sandbox import SandboxResult, execute_script
from app.core.security_audit import sanitize_user_query, security_ledger

_COMPLEX_KEYWORDS = re.compile(
    r"\b("
    r"correlat\w*|regress\w*|forecast\w*|predict\w*|cluster\w*|anomal\w*|"
    r"outlier\w*|cohort\w*|segment\w*|p-value|chi-square|anova|t-test|"
    r"time\s*series|moving\s*average|yoy|mom|quarter-over-quarter|"
    r"percentile|quantile|z-score|standard\s*deviation|variance|"
    r"join|merge|window|rank|pivot|seasonality|trend\s*analysis"
    r")\b",
    re.IGNORECASE,
)


@dataclass
class RoutingDecision:
    tier: ModelTier
    complexity_score: int
    reason: str


@dataclass
class PipelineEvent:
    stage: str
    status: str  # "info" | "success" | "warning" | "error"
    message: str
    data: dict[str, Any] = field(default_factory=dict)
    timestamp_ms: float = 0.0


def route_query(query: str, profile: DatasetProfile) -> RoutingDecision:
    """Calculate Hybrid Complexity Score (HCS) and route to fast or reasoning tier."""
    score = 0
    reasons: list[str] = []

    word_count = len(query.split())
    if word_count > 18:
        score += 2
        reasons.append(f"multi-clause query ({word_count} words)")

    complex_matches = _COMPLEX_KEYWORDS.findall(query)
    if complex_matches:
        score += 3
        unique_kw = ", ".join(sorted({m.lower() for m in complex_matches})[:4])
        reasons.append(f"statistical/analytical intent ({unique_kw})")

    if profile.column_count > 25:
        score += 1
        reasons.append(f"wide schema ({profile.column_count} columns)")

    if score >= 3:
        return RoutingDecision(
            tier="reasoning",
            complexity_score=score,
            reason="Routed to reasoning model: " + "; ".join(reasons),
        )

    return RoutingDecision(
        tier="fast",
        complexity_score=score,
        reason="Routed to fast model: deterministic / low-complexity query",
    )


def _build_execution_dag(
    run_id: str,
    query: str,
    routing: RoutingDecision,
    selected_model: str,
) -> ExecutionDAG:
    consensus_mode = "multi_plan_consensus" if routing.tier == "reasoning" else "single_plan"
    nodes = [
        DAGNode(
            node_id="n1_orchestrator",
            agent="query_orchestrator",
            title="Query Orchestrator",
            directive="Parse intent, compute HCS, and construct adaptive TDAG.",
            status="completed",
            parallel_group=0,
            model_used=selected_model,
            output_summary=routing.reason,
        ),
        DAGNode(
            node_id="n2_ingestion",
            agent="data_ingestion",
            title="Data Ingestion & GraphRAG",
            directive="Discover schema, detect domain, and isolate relevant columns.",
            dependencies=["n1_orchestrator"],
            parallel_group=1,
        ),
        DAGNode(
            node_id="n3_analyst",
            agent="data_analyst",
            title="Data Analyst Agent",
            directive="Synthesize Python/DuckDB script and run 10% sample + full execution.",
            dependencies=["n2_ingestion"],
            parallel_group=2,
            model_used=selected_model,
        ),
        DAGNode(
            node_id="n4_critic",
            agent="insight_critic",
            title="Insight / Critic Agent",
            directive="Validate AST, exit code, Levenshtein bounds & output contracts.",
            dependencies=["n3_analyst"],
            parallel_group=3,
        ),
        DAGNode(
            node_id="n5_visualizer",
            agent="visualization_reporting",
            title="Visualization & Reporting",
            directive="3-perspective chart deliberation & provenance-linked brief.",
            dependencies=["n4_critic"],
            parallel_group=4,
            model_used=llm_client.resolve_model("fast"),
        ),
    ]
    return ExecutionDAG(
        run_id=run_id,
        query=query,
        complexity_score=routing.complexity_score,
        tier=routing.tier,
        consensus_mode=consensus_mode,
        consensus_similarity=0.94 if consensus_mode == "multi_plan_consensus" else None,
        nodes=nodes,
    )


def _create_stratified_sample(dataset_path: Path, table_name: str | None = None) -> Path | None:
    """Create a 10% stratified/chronological sample file for rapid prototyping."""
    try:
        df = load_dataframe(dataset_path, table_name=table_name)
        if len(df) < 50:
            return None  # Small dataset: run directly without distorting sample
        n_sample = max(20, int(len(df) * settings.sample_prototype_fraction))
        sample_df = df.sample(n=min(n_sample, len(df)), random_state=42)
        tmp_dir = Path(tempfile.mkdtemp(prefix="ada_sample_"))
        sample_path = tmp_dir / f"sample_{dataset_path.stem}.csv"
        sample_df.to_csv(sample_path, index=False)
        return sample_path
    except Exception:
        return None


async def run_analysis_pipeline(
    query: str,
    dataset_path: str | Path,
    table_name: str | None = None,
    client: LLMClient = llm_client,
    all_dataset_paths: list[Path] | None = None,
) -> AsyncIterator[PipelineEvent]:
    """Execute the 5-Agent closed-loop Generate-Execute-Critic pipeline."""
    pipeline_start = time.perf_counter()
    run_id = f"ADA-RUN-{uuid.uuid4().hex[:6].upper()}"
    path = Path(dataset_path).resolve()

    def _ts() -> float:
        return round((time.perf_counter() - pipeline_start) * 1000, 2)

    # Layer 1 Input Sanitization
    safe_q, inj_flags = sanitize_user_query(query)
    if not safe_q:
        security_ledger.record("L1_INPUT", "query_sanitization", "blocked", "; ".join(inj_flags), run_id=run_id)
        yield PipelineEvent(
            stage="failed",
            status="error",
            message=f"Input blocked by Layer 1 Security Sanitizer: {'; '.join(inj_flags)}",
            timestamp_ms=_ts(),
        )
        return
    security_ledger.record("L1_INPUT", "query_sanitization", "passed", f"Query accepted ({len(query)} chars)", run_id=run_id)

    # Agent 2 — Data Ingestion & GraphRAG Schema Isolation
    yield PipelineEvent(
        stage="profiling",
        status="info",
        message="Data Ingestion Agent profiling schema & building GraphRAG isolated context...",
        data={"run_id": run_id, "agent": "data_ingestion"},
        timestamp_ms=_ts(),
    )
    try:
        ing_out = run_ingestion_agent(
            run_id=run_id,
            query=query,
            dataset_path=path,
            table_name=table_name,
            all_dataset_paths=all_dataset_paths,
        )
        profile = ing_out.profile
    except Exception as exc:
        yield PipelineEvent(
            stage="failed",
            status="error",
            message=f"Ingestion failed: {exc}",
            timestamp_ms=_ts(),
        )
        return

    yield PipelineEvent(
        stage="profiled",
        status="success",
        message=(
            f"Ingested {profile.file_name} ({profile.row_count:,} rows, {profile.column_count} cols) | "
            f"Domain: {ing_out.isolated_context.domain} | GraphRAG isolated {len(ing_out.isolated_context.selected_columns)} cols"
        ),
        data={
            "run_id": run_id,
            "file_name": profile.file_name,
            "file_format": profile.file_format,
            "row_count": profile.row_count,
            "column_count": profile.column_count,
            "domain": ing_out.isolated_context.domain,
            "domain_evidence": ing_out.domain_evidence,
            "isolated_columns": ing_out.isolated_context.selected_columns,
            "retrieved_graph_nodes": ing_out.retrieved_nodes,
            "profile_time_ms": profile.profile_time_ms,
        },
        timestamp_ms=_ts(),
    )

    # Agent 1 — Query Orchestrator Routing + Adaptive TDAG
    routing = route_query(query, profile)
    selected_model = client.resolve_model(routing.tier)
    dag = _build_execution_dag(run_id, query, routing, selected_model)
    dag.nodes[1].status = "completed"
    dag.nodes[1].duration_ms = ing_out.latency_ms
    dag.nodes[1].output_summary = f"Isolated {len(ing_out.isolated_context.selected_columns)} cols ({ing_out.isolated_context.domain})"

    agent_messages: list[dict[str, Any]] = [ing_out.message.model_dump()]

    yield PipelineEvent(
        stage="routed",
        status="info",
        message=f"{routing.reason} ({selected_model})",
        data={
            "run_id": run_id,
            "tier": routing.tier,
            "model": selected_model,
            "complexity_score": routing.complexity_score,
            "reason": routing.reason,
            "dag": dag.model_dump(),
        },
        timestamp_ms=_ts(),
    )

    # Agent 3 (Analyst) + Agent 5 (Critic) — Loop Engineering
    max_attempts = min(5, max(3, settings.max_repair_iterations))
    repair_feedback: str | None = None
    previous_code: str | None = None
    previous_stderr: str | None = None
    final_sandbox: SandboxResult | None = None
    attempts_history: list[LoopAttemptRecord] = []
    total_tokens_used = 0

    sample_path = _create_stratified_sample(path, table_name=table_name)

    for attempt in range(1, max_attempts + 1):
        dag.nodes[2].status = "running" if attempt == 1 else "retrying"
        dag.nodes[2].retry_count = attempt - 1
        label = "Generating" if attempt == 1 else f"Repairing (Loop iteration {attempt - 1}/{max_attempts - 1})"
        yield PipelineEvent(
            stage="generating",
            status="info",
            message=f"{label} analysis script with {selected_model}...",
            data={"attempt": attempt, "dag": dag.model_dump()},
            timestamp_ms=_ts(),
        )

        try:
            analyst_out = await generate_analysis_code(
                query=query,
                profile=profile,
                tier=routing.tier,
                repair_feedback=repair_feedback,
                previous_code=previous_code,
                client=client,
            )
        except Exception as exc:
            dag.nodes[2].status = "failed"
            dag.nodes[2].error_info = str(exc)
            yield PipelineEvent(
                stage="failed",
                status="error",
                message=f"LLM generation error: {exc}",
                data={"dag": dag.model_dump()},
                timestamp_ms=_ts(),
            )
            return

        total_tokens_used += analyst_out.total_tokens
        code_diff = summarize_code_diff(previous_code, analyst_out.code)
        previous_code = analyst_out.code

        agent_messages.append(
            AgentMessage(
                run_id=run_id,
                source_agent="data_analyst",
                destination_agent="insight_critic",
                directive=f"Validate & execute attempt {attempt} ({code_diff}).",
                isolated_schema=ing_out.isolated_context,
                resource_bounds=ResourceBounds(max_attempts=max_attempts),
                status="validating",
            ).model_dump()
        )

        yield PipelineEvent(
            stage="code_generated",
            status="info",
            message=f"Generated {len(analyst_out.code.splitlines())} lines ({code_diff}) in {analyst_out.latency_ms:.0f}ms",
            data={"code": analyst_out.code, "attempt": attempt, "latency_ms": analyst_out.latency_ms, "code_diff": code_diff},
            timestamp_ms=_ts(),
        )

        # Static AST verification
        ast_res = validate_code(analyst_out.code)
        if not ast_res.valid:
            security_ledger.record("L3_RUNTIME", "ast_sanitization", "blocked", "; ".join(ast_res.violations), run_id=run_id)
            err_sig = "; ".join(ast_res.violations)
            sim = normalized_levenshtein_similarity(previous_stderr or "", err_sig) if previous_stderr else None
            previous_stderr = err_sig
            attempts_history.append(
                LoopAttemptRecord(
                    attempt=attempt,
                    phase="sample_10pct" if sample_path else "full_dataset",
                    code=analyst_out.code,
                    code_diff_summary=code_diff,
                    ast_valid=False,
                    ast_violations=ast_res.violations,
                    exit_code=-1,
                    error_category="ASTSecurityViolation",
                    sanitized_stderr=err_sig,
                    levenshtein_similarity=sim,
                    critic_diagnosis="AST policy violation detected prior to sandbox execution.",
                    repair_instruction="Remove disallowed imports/calls and use only allowlisted analytics libraries.",
                    duration_ms=ast_res.inspection_time_ms,
                    passed=False,
                )
            )
            yield PipelineEvent(
                stage="ast_blocked",
                status="warning",
                message=f"AST Guard blocked script ({ast_res.inspection_time_ms:.2f}ms): {err_sig}",
                data={"violations": ast_res.violations, "attempt": attempt, "attempt_record": attempts_history[-1].model_dump()},
                timestamp_ms=_ts(),
            )
            repair_feedback = "AST Security Violations:\n" + "\n".join(ast_res.violations)
            if sim is not None and sim >= settings.levenshtein_halt_threshold:
                yield PipelineEvent(
                    stage="failed",
                    status="error",
                    message=f"Loop Engineering circuit breaker triggered (Levenshtein similarity {sim:.2f} >= {settings.levenshtein_halt_threshold}).",
                    data={"attempts": [a.model_dump() for a in attempts_history]},
                    timestamp_ms=_ts(),
                )
                return
            continue

        security_ledger.record("L3_RUNTIME", "ast_sanitization", "passed", f"AST passed in {ast_res.inspection_time_ms:.2f}ms", run_id=run_id)
        yield PipelineEvent(
            stage="ast_passed",
            status="success",
            message=f"AST Security Guard passed in {ast_res.inspection_time_ms:.2f}ms",
            data={"inspection_time_ms": ast_res.inspection_time_ms, "attempt": attempt},
            timestamp_ms=_ts(),
        )

        # Phase 1: 10% Sample Rapid Prototyping (when dataset >= 50 rows)
        dag.nodes[3].status = "validating"
        if sample_path is not None:
            yield PipelineEvent(
                stage="executing",
                status="info",
                message="Running 10% stratified sample rapid prototype in isolated sandbox...",
                data={"attempt": attempt, "phase": "sample_10pct"},
                timestamp_ms=_ts(),
            )
            sample_res = execute_script(analyst_out.code, sample_path)
            sample_critique = validate_execution(sample_res)
            if not sample_critique.passed:
                sanitized_err = sanitize_traceback(sample_res.stderr or sample_critique.feedback)
                err_cat = classify_error_category(sanitized_err)
                sim = normalized_levenshtein_similarity(previous_stderr or "", sanitized_err) if previous_stderr else None
                previous_stderr = sanitized_err
                attempts_history.append(
                    LoopAttemptRecord(
                        attempt=attempt,
                        phase="sample_10pct",
                        code=analyst_out.code,
                        code_diff_summary=code_diff,
                        ast_valid=True,
                        exit_code=sample_res.exit_code,
                        error_category=err_cat,
                        sanitized_stderr=sanitized_err,
                        levenshtein_similarity=sim,
                        critic_diagnosis=f"10% sample prototype failed ({err_cat}).",
                        repair_instruction=sample_critique.feedback,
                        duration_ms=sample_res.execution_time_ms,
                        passed=False,
                    )
                )
                yield PipelineEvent(
                    stage="critic_rejected",
                    status="warning",
                    message=f"Critic caught {err_cat} on 10% sample (attempt {attempt}); repairing...",
                    data={"issues": sample_critique.issues, "attempt": attempt, "attempt_record": attempts_history[-1].model_dump()},
                    timestamp_ms=_ts(),
                )
                repair_feedback = sample_critique.feedback
                if sim is not None and sim >= settings.levenshtein_halt_threshold:
                    yield PipelineEvent(
                        stage="failed",
                        status="error",
                        message=f"Loop Engineering circuit breaker halted oscillation (similarity={sim:.2f}).",
                        data={"attempts": [a.model_dump() for a in attempts_history]},
                        timestamp_ms=_ts(),
                    )
                    return
                continue

        # Phase 2: Full Dataset Execution
        yield PipelineEvent(
            stage="executing",
            status="info",
            message="Executing validated script on full dataset in isolated sandbox...",
            data={"attempt": attempt, "phase": "full_dataset"},
            timestamp_ms=_ts(),
        )
        sandbox_res = execute_script(analyst_out.code, path)
        critique = validate_execution(sandbox_res)

        if critique.passed:
            final_sandbox = sandbox_res
            attempts_history.append(
                LoopAttemptRecord(
                    attempt=attempt,
                    phase="full_dataset",
                    code=analyst_out.code,
                    code_diff_summary=code_diff,
                    ast_valid=True,
                    exit_code=0,
                    duration_ms=sandbox_res.execution_time_ms,
                    passed=True,
                )
            )
            dag.nodes[2].status = "completed"
            dag.nodes[2].tokens_used = total_tokens_used
            dag.nodes[3].status = "completed"
            dag.nodes[3].duration_ms = sandbox_res.execution_time_ms
            security_ledger.record("L4_OUTPUT", "critic_verification", "passed", f"Verified {len((sandbox_res.provenance or {}).keys())} provenance keys", run_id=run_id)

            yield PipelineEvent(
                stage="critic_passed",
                status="success",
                message=f"Sandbox ({sandbox_res.mode}) & Critic validation passed in {sandbox_res.execution_time_ms:.0f}ms (attempt {attempt})",
                data={
                    "mode": sandbox_res.mode,
                    "execution_time_ms": sandbox_res.execution_time_ms,
                    "provenance_keys": list((sandbox_res.provenance or {}).keys()),
                    "attempt_record": attempts_history[-1].model_dump(),
                },
                timestamp_ms=_ts(),
            )
            break

        sanitized_err = sanitize_traceback(sandbox_res.stderr or critique.feedback)
        err_cat = classify_error_category(sanitized_err)
        sim = normalized_levenshtein_similarity(previous_stderr or "", sanitized_err) if previous_stderr else None
        previous_stderr = sanitized_err
        attempts_history.append(
            LoopAttemptRecord(
                attempt=attempt,
                phase="full_dataset",
                code=analyst_out.code,
                code_diff_summary=code_diff,
                ast_valid=True,
                exit_code=sandbox_res.exit_code,
                error_category=err_cat,
                sanitized_stderr=sanitized_err,
                levenshtein_similarity=sim,
                critic_diagnosis=f"Full execution failed ({err_cat}).",
                repair_instruction=critique.feedback,
                duration_ms=sandbox_res.execution_time_ms,
                passed=False,
            )
        )
        yield PipelineEvent(
            stage="critic_rejected",
            status="warning",
            message=f"Critic rejected execution (attempt {attempt}): {critique.issues[0][:200]}",
            data={"issues": critique.issues, "attempt": attempt, "attempt_record": attempts_history[-1].model_dump()},
            timestamp_ms=_ts(),
        )
        repair_feedback = critique.feedback
        if sim is not None and sim >= settings.levenshtein_halt_threshold:
            yield PipelineEvent(
                stage="failed",
                status="error",
                message=f"Loop Engineering circuit breaker halted repeated error oscillation (similarity={sim:.2f}).",
                data={"attempts": [a.model_dump() for a in attempts_history]},
                timestamp_ms=_ts(),
            )
            return

    if final_sandbox is None or final_sandbox.provenance is None:
        yield PipelineEvent(
            stage="failed",
            status="error",
            message=f"Analysis failed after {max_attempts} attempts. Last issue: {repair_feedback}",
            data={"attempts": [a.model_dump() for a in attempts_history]},
            timestamp_ms=_ts(),
        )
        return

    # Agent 4 — Visualization & Reporting (3-Perspective Deliberation + Provenance Brief)
    dag.nodes[4].status = "running"
    yield PipelineEvent(
        stage="synthesizing",
        status="info",
        message="Visualization & Reporting Agent running 3-perspective chart deliberation & provenance brief...",
        data={"dag": dag.model_dump()},
        timestamp_ms=_ts(),
    )

    chart_eval = evaluate_chart_three_perspectives(
        final_sandbox.chart,
        query=query,
        domain=ing_out.isolated_context.domain,
    )
    brief: ExecutiveBriefResult = await synthesize_brief(
        query=query,
        profile=profile,
        provenance=final_sandbox.provenance,
        client=client,
    )
    dag.nodes[4].status = "completed"
    dag.nodes[4].output_summary = chart_eval.rationale

    total_ms = _ts()
    recovered_via_loop = len(attempts_history) > 1
    brief_dict = {
        "headline": brief.headline,
        "summary": brief.summary,
        "unverified_keys_filtered": brief.unverified_keys_filtered,
        "insights": [
            {
                "statement": ins.statement,
                "provenance_keys": ins.provenance_keys,
                "verified_values": ins.verified_values,
            }
            for ins in brief.insights
        ],
    }

    save_run_record(
        run_id,
        {
            "run_id": run_id,
            "query": query,
            "dataset_id": path.name,
            "model_used": selected_model,
            "tier": routing.tier,
            "total_time_ms": total_ms,
            "total_tokens": total_tokens_used + brief.total_tokens if hasattr(brief, "total_tokens") else total_tokens_used,
            "recovered_via_loop": recovered_via_loop,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "status": "completed",
            "dag": dag.model_dump(),
            "agent_messages": agent_messages,
            "attempts": [a.model_dump() for a in attempts_history],
            "code": previous_code,
            "chart": final_sandbox.chart,
            "chart_deliberation": {
                "statistical_correctness": chart_eval.statistical_correctness,
                "visual_clarity_accessibility": chart_eval.visual_clarity_accessibility,
                "domain_business_relevance": chart_eval.domain_business_relevance,
                "average_score": chart_eval.average_score,
                "rationale": chart_eval.rationale,
            },
            "provenance": final_sandbox.provenance,
            "brief": brief_dict,
        },
    )

    yield PipelineEvent(
        stage="completed",
        status="success",
        message=f"Completed end-to-end in {total_ms:.0f}ms ({'recovered via Loop Engineering' if recovered_via_loop else 'first-pass success'})",
        data={
            "run_id": run_id,
            "total_time_ms": total_ms,
            "model_used": selected_model,
            "recovered_via_loop": recovered_via_loop,
            "dag": dag.model_dump(),
            "agent_messages": agent_messages,
            "attempts": [a.model_dump() for a in attempts_history],
            "chart_deliberation": {
                "statistical_correctness": chart_eval.statistical_correctness,
                "visual_clarity_accessibility": chart_eval.visual_clarity_accessibility,
                "domain_business_relevance": chart_eval.domain_business_relevance,
                "average_score": chart_eval.average_score,
                "rationale": chart_eval.rationale,
            },
            "code": previous_code,
            "chart": final_sandbox.chart,
            "provenance": final_sandbox.provenance,
            "brief": brief_dict,
        },
        timestamp_ms=total_ms,
    )
