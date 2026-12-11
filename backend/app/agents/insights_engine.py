"""Two-Stage HL-G / LL-G Autonomous Insight & Dashboard Generator (Sections 13 & 14)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from app.core.graphrag import detect_domain_with_evidence
from app.core.profiler import profile_dataset
from app.reports.contracts import ReportExportConfig
from app.reports.snapshot_builder import build_analysis_snapshot


def generate_two_stage_dashboard(
    dataset_path: Path,
    table_name: str | None = None,
) -> dict[str, Any]:
    """Run HL-G -> LL-G -> Deterministic Verification -> Multi-Chart Dashboard."""
    profile = profile_dataset(dataset_path, table_name=table_name)
    cols = [c.name for c in profile.columns]
    domain, domain_evidence = detect_domain_with_evidence(cols)

    # Stage 1: HL-G (High-Level Generator) — broad domain-agnostic exploratory questions
    hlg_hypotheses = [
        {
            "id": "HLG-1",
            "question": f"What are the primary performance levels and key metric distributions in {profile.file_name}?",
            "objective": "Descriptive KPI & distribution baseline",
        },
        {
            "id": "HLG-2",
            "question": "Which segments or categories drive the largest share of outcomes, and is there concentration risk?",
            "objective": "Segmentation & Pareto concentration",
        },
        {
            "id": "HLG-3",
            "question": "Are there significant temporal shifts, correlations, or statistical anomalies requiring investigation?",
            "objective": "Trend, relationship & outlier diagnostics",
        },
    ]

    # Stage 2: LL-G (Low-Level Generator) + Deterministic Execution via Snapshot Builder
    cfg = ReportExportConfig(
        dataset_id=dataset_path.name,
        table_name=table_name,
        report_name=f"Autonomous Dashboard — {dataset_path.name}",
        format="both",
        report_type="comprehensive",
        scope="full_dataset",
    )
    snap = build_analysis_snapshot(dataset_path, cfg)

    llg_tasks = []
    for sec in snap.get("sections", []):
        if sec["section_id"] in {"kpi", "eda", "trend", "corr", "segment", "anomaly"}:
            llg_tasks.append(
                {
                    "task_id": f"LLG-{sec['section_id'].upper()}",
                    "section": sec["title"],
                    "feasible": sec["status"] == "completed",
                    "status": sec["status"],
                    "reason": sec.get("reason") or "Executed deterministically on verified schema",
                    "chart_ids": sec.get("chart_ids", []),
                    "metric_ids": sec.get("metric_ids", []),
                }
            )

    return {
        "dataset_id": dataset_path.name,
        "domain": domain,
        "domain_evidence": domain_evidence,
        "row_count": profile.row_count,
        "column_count": profile.column_count,
        "readiness_score": snap["data_quality"]["overall_score"],
        "hlg_hypotheses": hlg_hypotheses,
        "llg_tasks": llg_tasks,
        "kpis": snap["kpis"][:6],
        "charts": snap["charts"],
        "insights": snap["insights"],
        "recommendations": snap["recommendations"],
        "provenance": snap["provenance"],
        "executive_summary": snap["executive_summary"],
    }
