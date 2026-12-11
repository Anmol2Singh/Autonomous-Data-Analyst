"""Zero-shot DuckDB data profiler with zero raw-data leakage (FR-001, Section 3.3)."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import duckdb

MAX_PROMPT_CHARS = 3600  # ~900 tokens, safely under 1.2k token budget


@dataclass
class ColumnProfile:
    name: str
    dtype: str
    null_pct: float
    distinct_count: int
    min_val: Any = None
    max_val: Any = None
    mean_val: float | None = None
    std_val: float | None = None


@dataclass
class DatasetProfile:
    file_name: str
    file_format: str
    row_count: int
    column_count: int
    table_name: str | None = None
    available_tables: list[str] = field(default_factory=list)
    columns: list[ColumnProfile] = field(default_factory=list)
    profile_time_ms: float = 0.0
    prompt_summary: str = ""


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _build_relation_sql(path: Path, table_name: str | None = None) -> tuple[str, str, str | None, list[str]]:
    """Return (file_format, from_clause_sql, resolved_table_name, available_tables)."""
    suffix = path.suffix.lower()
    escaped_path = str(path).replace("'", "''")

    if suffix == ".csv":
        return "csv", f"read_csv_auto('{escaped_path}', sample_size=20480)", None, []
    if suffix in {".parquet", ".pq"}:
        return "parquet", f"read_parquet('{escaped_path}')", None, []
    if suffix in {".sqlite", ".db", ".sqlite3"}:
        con = duckdb.connect(":memory:")
        try:
            con.execute("INSTALL sqlite; LOAD sqlite;")
        except Exception:
            pass
        con.execute(f"ATTACH '{escaped_path}' AS src_db (TYPE SQLITE, READ_ONLY);")
        tables_rows = con.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"
        ).fetchall()
        con.close()
        tables = [r[0] for r in tables_rows]
        if not tables:
            raise ValueError(f"No tables found in SQLite database: {path.name}")
        chosen = table_name if table_name in tables else tables[0]
        return "sqlite", f"src_db.{_quote_ident(chosen)}", chosen, tables

    return suffix.lstrip("."), "__df_table__", None, []


def profile_dataset(
    dataset_path: str | Path,
    table_name: str | None = None,
) -> DatasetProfile:
    """Extract schema & statistical profile via DuckDB without exposing raw rows."""
    start = time.perf_counter()
    path = Path(dataset_path).resolve()
    if not path.exists():
        raise FileNotFoundError(f"Dataset not found: {path}")

    file_format, from_sql, resolved_table, available_tables = _build_relation_sql(
        path, table_name=table_name
    )

    con = duckdb.connect(":memory:")
    try:
        if file_format == "sqlite":
            try:
                con.execute("INSTALL sqlite; LOAD sqlite;")
            except Exception:
                pass
            escaped_path = str(path).replace("'", "''")
            con.execute(f"ATTACH '{escaped_path}' AS src_db (TYPE SQLITE, READ_ONLY);")
        elif from_sql == "__df_table__":
            from app.core.ingestion import load_dataframe
            loaded_df = load_dataframe(path, table_name=table_name)
            con.register("__df_table__", loaded_df)

        # Use DuckDB SUMMARIZE for fast single-pass statistical profiling
        summarize_rows = con.execute(f"SUMMARIZE SELECT * FROM {from_sql}").fetchall()
        desc = con.description or []
        col_idx = {d[0]: i for i, d in enumerate(desc)}

        row_count = 0
        columns: list[ColumnProfile] = []

        for row in summarize_rows:
            c_name = str(row[col_idx["column_name"]])
            c_type = str(row[col_idx["column_type"]])
            c_count = int(row[col_idx["count"]] or 0)
            if c_count > row_count:
                row_count = c_count

            null_pct_raw = row[col_idx["null_percentage"]]
            if isinstance(null_pct_raw, str):
                null_pct = float(null_pct_raw.rstrip("%"))
            elif null_pct_raw is not None:
                null_pct = float(null_pct_raw)
            else:
                null_pct = 0.0

            approx_unique = int(row[col_idx["approx_unique"]] or 0)

            is_numeric = any(
                t in c_type.upper()
                for t in ("INT", "FLOAT", "DOUBLE", "DECIMAL", "NUMERIC", "BIGINT", "HUGEINT")
            )
            is_temporal = any(t in c_type.upper() for t in ("DATE", "TIME", "TIMESTAMP"))

            # Zero raw-data leakage: only emit min/max/mean/std for numeric/temporal columns
            min_val = row[col_idx["min"]] if (is_numeric or is_temporal) else None
            max_val = row[col_idx["max"]] if (is_numeric or is_temporal) else None
            avg_raw = row[col_idx["avg"]] if is_numeric else None
            std_raw = row[col_idx["std"]] if is_numeric else None

            mean_val = round(float(avg_raw), 4) if avg_raw is not None else None
            std_val = round(float(std_raw), 4) if std_raw is not None else None

            columns.append(
                ColumnProfile(
                    name=c_name,
                    dtype=c_type,
                    null_pct=round(null_pct, 2),
                    distinct_count=approx_unique,
                    min_val=min_val,
                    max_val=max_val,
                    mean_val=mean_val,
                    std_val=std_val,
                )
            )
    finally:
        con.close()

    elapsed_ms = (time.perf_counter() - start) * 1000
    profile = DatasetProfile(
        file_name=path.name,
        file_format=file_format,
        row_count=row_count,
        column_count=len(columns),
        table_name=resolved_table,
        available_tables=available_tables,
        columns=columns,
        profile_time_ms=round(elapsed_ms, 2),
    )
    profile.prompt_summary = format_profile_for_prompt(profile)
    return profile


def format_profile_for_prompt(profile: DatasetProfile) -> str:
    """Format DatasetProfile into a token-efficient (< 1.2k tokens) prompt string."""
    header = (
        f"Dataset: {profile.file_name} | Format: {profile.file_format} | "
        f"Rows: {profile.row_count:,} | Columns: {profile.column_count}"
    )
    if profile.table_name:
        header += f" | Table: {profile.table_name}"

    lines = [header, "Schema (zero-raw-data statistical profile):"]
    for col in profile.columns:
        parts = [f"- {col.name} ({col.dtype})", f"nulls={col.null_pct}%", f"distinct~={col.distinct_count}"]
        if col.min_val is not None or col.max_val is not None:
            parts.append(f"range=[{col.min_val}, {col.max_val}]")
        if col.mean_val is not None:
            parts.append(f"mean={col.mean_val}")
        if col.std_val is not None:
            parts.append(f"std={col.std_val}")
        line = " | ".join(parts)
        if sum(len(l) + 1 for l in lines) + len(line) > MAX_PROMPT_CHARS:
            remaining = profile.column_count - (len(lines) - 2)
            lines.append(f"... ({remaining} additional columns omitted to fit token budget)")
            break
        lines.append(line)

    return "\n".join(lines)
