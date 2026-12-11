"""Data Analyst Agent: synthesizes compliant Pandas/DuckDB + Plotly code (FR-003)."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.agents.llm_client import LLMClient, ModelTier, llm_client
from app.core.profiler import DatasetProfile

_ANALYST_SYSTEM_PROMPT = """You are the Data Analyst Agent in an enterprise Autonomous Data Analyst system.
Your job is to write a single, clean, self-contained Python script that answers the user's analytical query.

STRICT EXECUTION RULES:
1. Allowed imports ONLY: pandas, numpy, polars, duckdb, scipy, statsmodels, plotly, sklearn, json, math.
2. NEVER import os, sys, subprocess, socket, requests, pathlib, io, or builtins. NEVER call open(), eval(), exec(), getattr(), or __dunder__ attributes.
3. The dataset path is already injected into your global scope as `DATA_PATH` (a string).
   - For CSV: `pd.read_csv(DATA_PATH)` or `duckdb.sql(f"SELECT * FROM read_csv_auto('{DATA_PATH}')")`
   - For Parquet: `pd.read_parquet(DATA_PATH)` or `duckdb.sql(f"SELECT * FROM read_parquet('{DATA_PATH}')")`
   - For SQLite: use `duckdb.connect()` -> `con.execute("INSTALL sqlite; LOAD sqlite;")` or `con.execute(f"ATTACH '{DATA_PATH}' AS db (TYPE SQLITE, READ_ONLY)")` and query the target table.
4. You MUST call `save_provenance(metrics_dict)` with a flat or cleanly nested Python dict of ALL computed numerical/categorical answers (e.g. `{"total_revenue": 125000.5, "top_region": "North", "row_count": 1200}`). Convert numpy/pandas scalars to native Python `int`, `float`, `str`.
5. You MUST create an interactive Plotly figure (`plotly.express` or `plotly.graph_objects`) and call `save_chart(fig)`.
   - Style the figure for a dark enterprise dashboard: `fig.update_layout(template="plotly_dark", paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(15,23,42,0.4)")`.
6. Output ONLY a single ```python ... ``` code block. No prose outside the code block."""


@dataclass
class AnalystOutput:
    code: str
    model: str
    latency_ms: float
    total_tokens: int


def extract_python_code(raw_text: str) -> str:
    """Extract Python code from markdown fences or return stripped text."""
    match = re.search(r"```(?:python)?\s*\n(.*?)```", raw_text, re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return raw_text.strip()


async def generate_analysis_code(
    query: str,
    profile: DatasetProfile,
    tier: ModelTier,
    repair_feedback: str | None = None,
    previous_code: str | None = None,
    client: LLMClient = llm_client,
) -> AnalystOutput:
    """Generate or repair a Pandas/DuckDB + Plotly analysis script."""
    user_parts = [
        f"USER QUERY:\n{query}",
        f"\nDATASET PROFILE:\n{profile.prompt_summary}",
    ]
    if profile.table_name:
        user_parts.append(f"\nSQLITE TARGET TABLE: {profile.table_name}")

    if repair_feedback and previous_code:
        user_parts.append(
            f"\nPREVIOUS SCRIPT FAILED VALIDATION/EXECUTION:\n```python\n{previous_code}\n```"
            f"\nCRITIC FEEDBACK TO FIX:\n{repair_feedback}\n"
            "Fix the script and output the corrected ```python ... ``` block."
        )

    response = await client.complete(
        system_prompt=_ANALYST_SYSTEM_PROMPT,
        user_prompt="\n".join(user_parts),
        tier=tier,
        temperature=0.1,
        max_tokens=4096,
    )

    code = extract_python_code(response.content)
    return AnalystOutput(
        code=code,
        model=response.model,
        latency_ms=response.latency_ms,
        total_tokens=response.total_tokens,
    )
