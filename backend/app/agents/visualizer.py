"""Agent 4 — Visualization & Reporting Agent (3-Perspective Chart Deliberation & Auto-Dashboards)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class ChartDeliberationScore:
    statistical_correctness: int  # 1-4
    visual_clarity_accessibility: int  # 1-4
    domain_business_relevance: int  # 1-4
    average_score: float
    rationale: str


def evaluate_chart_three_perspectives(
    chart: dict[str, Any] | None,
    query: str,
    domain: str = "general",
) -> ChartDeliberationScore:
    """Evaluate a Plotly chart across the 3 research-paper deliberation perspectives."""
    if not isinstance(chart, dict) or not chart.get("data"):
        return ChartDeliberationScore(
            statistical_correctness=1,
            visual_clarity_accessibility=1,
            domain_business_relevance=1,
            average_score=1.0,
            rationale="Missing or empty chart data traces.",
        )

    traces = chart.get("data") or []
    layout = chart.get("layout") or {}
    t_type = str(traces[0].get("type", "scatter")).lower()

    stat_score = 3
    if any(k in traces[0] for k in ("x", "y", "values", "z")):
        stat_score = 4
    if t_type == "pie" and len(traces[0].get("labels") or []) > 10:
        stat_score = 2  # Too many slices for pie

    clarity_score = 3
    has_title = bool(
        (isinstance(layout.get("title"), dict) and layout["title"].get("text"))
        or (isinstance(layout.get("title"), str) and layout["title"])
    )
    if has_title:
        clarity_score = 4

    domain_score = 3
    q_low = query.lower()
    if ("trend" in q_low or "month" in q_low or "time" in q_low) and t_type in {"scatter", "line"}:
        domain_score = 4
    elif ("compare" in q_low or "by " in q_low or "top" in q_low) and t_type == "bar":
        domain_score = 4
    elif ("correlat" in q_low or "distribut" in q_low) and t_type in {"heatmap", "scatter", "histogram", "box"}:
        domain_score = 4
    elif len(traces) >= 1:
        domain_score = 4

    avg = round((stat_score + clarity_score + domain_score) / 3.0, 2)
    return ChartDeliberationScore(
        statistical_correctness=stat_score,
        visual_clarity_accessibility=clarity_score,
        domain_business_relevance=domain_score,
        average_score=avg,
        rationale=(
            f"3-Perspective Deliberation ({domain}): type='{t_type}', "
            f"statistical={stat_score}/4, clarity={clarity_score}/4, relevance={domain_score}/4."
        ),
    )
