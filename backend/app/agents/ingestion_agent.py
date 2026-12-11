"""Agent 2 — Data Ingestion Agent (Schema Discovery, GraphRAG Grounding & Isolation)."""

from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path

from app.agents.contracts import AgentMessage, IsolatedSchemaContext, ResourceBounds
from app.core.graphrag import detect_domain_with_evidence, knowledge_graph
from app.core.ingestion import dataset_catalog
from app.core.profiler import DatasetProfile, profile_dataset
from app.core.security_audit import security_ledger


@dataclass
class IngestionOutput:
    profile: DatasetProfile
    isolated_context: IsolatedSchemaContext
    retrieved_nodes: list[str]
    domain_evidence: list[str]
    message: AgentMessage
    latency_ms: float


def run_ingestion_agent(
    run_id: str,
    query: str,
    dataset_path: str | Path,
    table_name: str | None = None,
    all_dataset_paths: list[Path] | None = None,
) -> IngestionOutput:
    """Discover schema, build/query GraphRAG, enforce Schema Isolation, and emit typed AgentMessage."""
    start = time.perf_counter()
    path = Path(dataset_path).resolve()
    profile = profile_dataset(path, table_name=table_name)

    col_names = [c.name for c in profile.columns]
    detected_domain, domain_evidence = detect_domain_with_evidence(col_names)

    # Respect manual domain override if set in Dataset Catalog
    cat_entry = dataset_catalog.entries.get(path.name)
    effective_domain = (
        cat_entry.domain_override if (cat_entry and cat_entry.domain_override) else detected_domain
    )
    dataset_catalog.mark_analyzed(path.name, domain=effective_domain)

    # Build/refresh Knowledge Graph across available datasets for multi-table GraphRAG
    paths_for_kg = all_dataset_paths if all_dataset_paths else [path]
    knowledge_graph.build_from_paths(paths_for_kg)
    isolated_ctx, retrieved_nodes = knowledge_graph.retrieve_isolated_context(
        query=query,
        dataset_id=path.name,
    )
    isolated_ctx.domain = effective_domain

    security_ledger.record(
        layer="L2_ACCESS",
        action="schema_isolation",
        outcome="passed",
        detail=f"Isolated {len(isolated_ctx.selected_columns)}/{profile.column_count} cols for {path.name} (domain={effective_domain})",
        run_id=run_id,
    )

    msg = AgentMessage(
        run_id=run_id,
        source_agent="data_ingestion",
        destination_agent="data_analyst",
        directive=f"Analyze query using isolated schema for {path.name} (domain: {effective_domain}).",
        isolated_schema=isolated_ctx,
        input_artifacts=[path.name],
        resource_bounds=ResourceBounds(),
        expected_output_schema={"provenance": "dict", "chart": "plotly_json"},
        status="completed",
    )

    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    return IngestionOutput(
        profile=profile,
        isolated_context=isolated_ctx,
        retrieved_nodes=retrieved_nodes,
        domain_evidence=domain_evidence,
        message=msg,
        latency_ms=elapsed_ms,
    )
