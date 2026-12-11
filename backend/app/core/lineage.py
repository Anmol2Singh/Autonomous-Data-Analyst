"""Bidirectional Chart-to-Source Data Lineage & Deterministic Run Replay (Sections 30-32)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from app.config import BACKEND_DIR
from app.core.ingestion import load_dataframe
from app.core.sandbox import execute_script

_RUNS_DIR = BACKEND_DIR / "tmp" / "runs"


def save_run_record(run_id: str, payload: dict[str, Any]) -> None:
    _RUNS_DIR.mkdir(parents=True, exist_ok=True)
    (_RUNS_DIR / f"{run_id}.json").write_text(
        json.dumps(payload, indent=2, default=str),
        encoding="utf-8",
    )


def list_runs(limit: int = 30) -> list[dict[str, Any]]:
    if not _RUNS_DIR.exists():
        return []
    files = sorted(_RUNS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)[:limit]
    out = []
    for f in files:
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
            out.append(
                {
                    "run_id": data.get("run_id"),
                    "query": data.get("query"),
                    "dataset_id": data.get("dataset_id"),
                    "model_used": data.get("model_used"),
                    "total_time_ms": data.get("total_time_ms"),
                    "attempts_count": len(data.get("attempts") or []),
                    "recovered_via_loop": data.get("recovered_via_loop", False),
                    "created_at": data.get("created_at"),
                    "status": data.get("status", "completed"),
                }
            )
        except Exception:
            pass
    return out


def get_run_record(run_id: str) -> dict[str, Any] | None:
    safe_id = "".join(c for c in run_id if c.isalnum() or c in ("_", "-"))
    path = _RUNS_DIR / f"{safe_id}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def trace_chart_element_to_records(
    dataset_path: Path,
    *,
    x_value: str | None = None,
    y_value: Any = None,
    chart: dict[str, Any] | None = None,
    table_name: str | None = None,
    limit: int = 25,
) -> dict[str, Any]:
    """Trace a clicked Plotly chart element back to contributing source rows (honest granularity)."""
    df = load_dataframe(dataset_path, table_name=table_name)
    if x_value is None or not str(x_value).strip():
        return {
            "granularity": "aggregate_only",
            "reason": "No discrete category/x-axis key supplied for row filtering.",
            "matching_row_count": len(df),
            "records": [],
        }

    x_str = str(x_value).strip()
    matched_col: str | None = None
    matched_df = pd.DataFrame()

    # Check categorical / string / date columns for exact or prefix match
    for col in df.columns:
        s_str = df[col].astype(str).str.strip()
        mask = s_str == x_str
        if mask.any():
            matched_col = str(col)
            matched_df = df[mask]
            break

    # Fallback: check month/period prefix (e.g., "2025-01" matching "2025-01-05")
    if matched_col is None and len(x_str) >= 6:
        for col in df.columns:
            s_str = df[col].astype(str).str.strip()
            mask = s_str.str.startswith(x_str)
            if mask.any():
                matched_col = str(col)
                matched_df = df[mask]
                break

    if matched_col is None:
        return {
            "granularity": "aggregate_only",
            "reason": f"Could not deterministically attribute '{x_str}' to a single source column (transformed/binned series).",
            "matching_row_count": 0,
            "records": [],
        }

    return {
        "granularity": "row_level",
        "filter_column": matched_col,
        "filter_value": x_str,
        "clicked_y_value": y_value,
        "matching_row_count": int(len(matched_df)),
        "records": matched_df.head(limit).fillna("").to_dict(orient="records"),
    }


def replay_run_deterministically(run_id: str, dataset_path: Path) -> dict[str, Any]:
    """Deterministically re-execute the recorded script without calling an LLM."""
    rec = get_run_record(run_id)
    if not rec or not rec.get("code"):
        raise ValueError(f"Run '{run_id}' has no recorded script to replay.")

    res = execute_script(rec["code"], dataset_path)
    orig_prov = rec.get("provenance") or {}
    new_prov = res.provenance or {}

    diffs = []
    for k in sorted(set(orig_prov.keys()) | set(new_prov.keys())):
        if orig_prov.get(k) != new_prov.get(k):
            diffs.append({"key": k, "original": orig_prov.get(k), "replayed": new_prov.get(k)})

    return {
        "run_id": run_id,
        "replay_mode": "deterministic_code_replay",
        "replayed_at": datetime.now(timezone.utc).isoformat(),
        "success": res.success,
        "execution_time_ms": round(res.execution_time_ms, 2),
        "provenance": new_prov,
        "chart": res.chart,
        "differences_from_original": diffs,
        "stderr": res.stderr if not res.success else "",
    }
