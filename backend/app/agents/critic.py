"""Critic & Visualizer Agent: validation, repair feedback, and provenance-linked brief (FR-006, FR-007, FR-008)."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any

from app.agents.llm_client import LLMClient, llm_client
from app.core.profiler import DatasetProfile
from app.core.sandbox import SandboxResult


@dataclass
class CritiqueResult:
    passed: bool
    issues: list[str] = field(default_factory=list)
    feedback: str = ""


@dataclass
class VerifiedInsight:
    statement: str
    provenance_keys: list[str]
    verified_values: dict[str, Any]


@dataclass
class ExecutiveBriefResult:
    headline: str
    summary: str
    insights: list[VerifiedInsight]
    provenance: dict[str, Any]
    unverified_keys_filtered: int = 0
    model: str = ""
    latency_ms: float = 0.0


def validate_execution(sandbox_result: SandboxResult) -> CritiqueResult:
    """Validate sandbox exit code, provenance payload, and Plotly JSON schema."""
    issues: list[str] = []

    if sandbox_result.timed_out:
        issues.append(
            "Script timed out. Optimize your query using DuckDB SQL or vectorized Pandas operations and avoid expensive loops."
        )
    elif sandbox_result.ast_violations:
        issues.append(
            "AST security violations detected: " + "; ".join(sandbox_result.ast_violations)
        )
    elif not sandbox_result.success or sandbox_result.exit_code != 0:
        err_tail = (sandbox_result.stderr or "").strip()[-1200:]
        issues.append(f"Runtime error (exit code {sandbox_result.exit_code}):\n{err_tail}")

    if sandbox_result.success:
        if not sandbox_result.provenance or not isinstance(sandbox_result.provenance, dict):
            issues.append(
                "Missing or empty provenance.json. You MUST call `save_provenance({...})` with at least one computed metric."
            )
        if not _is_valid_plotly_schema(sandbox_result.chart):
            issues.append(
                "Missing or invalid Plotly chart.json. You MUST create a non-empty Plotly figure and call `save_chart(fig)`."
            )

    return CritiqueResult(
        passed=len(issues) == 0,
        issues=issues,
        feedback="\n".join(issues),
    )


def _is_valid_plotly_schema(chart: dict[str, Any] | None) -> bool:
    if not isinstance(chart, dict):
        return False
    data = chart.get("data")
    if not isinstance(data, list) or len(data) == 0:
        return False
    return True


_BRIEF_SYSTEM_PROMPT = """You are the Critic & Executive Visualizer Agent.
Your job is to synthesize a concise, accurate Executive Brief from verified computation results.

STRICT PROVENANCE RULES:
1. You may ONLY cite numbers and facts that appear in the provided `PROVENANCE_JSON`.
2. Every insight MUST reference the exact key(s) from `PROVENANCE_JSON` in `provenance_keys`.
3. Never invent, extrapolate, or round differently from the computed values.
4. Output ONLY valid JSON matching this schema:
{
  "headline": "Short 6-12 word executive title",
  "summary": "2-3 sentence executive synthesis referencing key findings",
  "insights": [
    {
      "statement": "Specific factual insight with exact number from provenance",
      "provenance_keys": ["exact_key_1"]
    }
  ]
}"""


def _extract_json_block(text: str) -> dict[str, Any]:
    match = re.search(r"```(?:json)?\s*\n(.*?)```", text, re.DOTALL | re.IGNORECASE)
    raw = match.group(1).strip() if match else text.strip()
    return json.loads(raw)


def _flatten_keys(d: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    """Allow referencing both top-level and dotted nested provenance keys."""
    flat: dict[str, Any] = {}
    for k, v in d.items():
        full_key = f"{prefix}.{k}" if prefix else str(k)
        flat[full_key] = v
        if isinstance(v, dict):
            flat.update(_flatten_keys(v, full_key))
    return flat


async def synthesize_brief(
    query: str,
    profile: DatasetProfile,
    provenance: dict[str, Any],
    client: LLMClient = llm_client,
) -> ExecutiveBriefResult:
    """Generate an Executive Brief with 100% programmatically verified provenance links."""
    user_prompt = (
        f"USER QUERY:\n{query}\n\n"
        f"DATASET: {profile.file_name} ({profile.row_count:,} rows, {profile.column_count} cols)\n\n"
        f"PROVENANCE_JSON:\n{json.dumps(provenance, indent=2, default=str)}"
    )

    response = await client.complete(
        system_prompt=_BRIEF_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        tier="fast",
        temperature=0.1,
        max_tokens=1024,
    )

    flat_prov = _flatten_keys(provenance)
    filtered_count = 0

    try:
        parsed = _extract_json_block(response.content)
    except Exception:
        # Fallback if LLM returned non-JSON text
        parsed = {
            "headline": f"Analysis Results for {profile.file_name}",
            "summary": response.content.strip()[:500],
            "insights": [
                {
                    "statement": f"Computed {k}: {v}",
                    "provenance_keys": [k],
                }
                for k, v in list(provenance.items())[:5]
            ],
        }

    verified_insights: list[VerifiedInsight] = []
    for item in parsed.get("insights", []):
        raw_keys = item.get("provenance_keys", [])
        valid_keys: list[str] = []
        verified_vals: dict[str, Any] = {}
        for key in raw_keys:
            if key in flat_prov:
                valid_keys.append(key)
                verified_vals[key] = flat_prov[key]
            else:
                filtered_count += 1

        verified_insights.append(
            VerifiedInsight(
                statement=str(item.get("statement", "")),
                provenance_keys=valid_keys,
                verified_values=verified_vals,
            )
        )

    return ExecutiveBriefResult(
        headline=str(parsed.get("headline", "Executive Analysis Brief")),
        summary=str(parsed.get("summary", "")),
        insights=verified_insights,
        provenance=provenance,
        unverified_keys_filtered=filtered_count,
        model=response.model,
        latency_ms=response.latency_ms,
    )
