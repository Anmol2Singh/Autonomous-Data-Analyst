"""Automated Data Readiness & Preparation Engine (FR: Automated Data Readiness)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.core.ingestion import load_dataframe


def _load_dataframe(path: Path, table_name: str | None = None) -> pd.DataFrame:
    return load_dataframe(path, table_name=table_name)


@dataclass
class ReadinessDimension:
    name: str
    score: float
    status: str  # "pass" | "warn" | "fail"
    detail: str
    affected_columns: list[str] = field(default_factory=list)


@dataclass
class ReadinessReport:
    dataset_id: str
    overall_score: float
    grade: str
    agent_ready: bool
    row_count: int
    column_count: int
    duplicate_rows: int
    missing_cells: int
    dimensions: list[ReadinessDimension] = field(default_factory=list)
    recommendations: list[str] = field(default_factory=list)
    can_auto_prepare: bool = True


@dataclass
class PreparationResult:
    source_dataset_id: str
    prepared_dataset_id: str
    prepared_path: str
    actions_taken: list[str]
    score_before: float
    score_after: float
    rows_before: int
    rows_after: int





def _to_snake_case(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9]+", "_", str(name).strip())
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s)
    s = re.sub(r"_+", "_", s).strip("_").lower()
    return s or "col"


def assess_data_readiness(
    dataset_path: str | Path,
    table_name: str | None = None,
) -> ReadinessReport:
    """Assess dataset readiness across 5 quality dimensions (0-100 score)."""
    path = Path(dataset_path).resolve()
    df = _load_dataframe(path, table_name=table_name)
    rows, cols = df.shape
    total_cells = max(rows * cols, 1)

    dimensions: list[ReadinessDimension] = []
    recommendations: list[str] = []

    # 1. Completeness
    missing_cells = int(df.isna().sum().sum())
    missing_pct = (missing_cells / total_cells) * 100
    cols_with_nulls = [str(c) for c in df.columns if df[c].isna().any()]
    comp_score = max(0.0, round(100.0 - missing_pct * 2.5, 1))
    comp_status = "pass" if comp_score >= 90 else ("warn" if comp_score >= 70 else "fail")
    dimensions.append(
        ReadinessDimension(
            name="Completeness",
            score=comp_score,
            status=comp_status,
            detail=f"{missing_cells} missing cells ({missing_pct:.2f}% of total).",
            affected_columns=cols_with_nulls,
        )
    )
    if cols_with_nulls:
        recommendations.append(
            f"Impute or flag missing values in: {', '.join(cols_with_nulls[:5])}."
        )

    # 2. Uniqueness
    dup_rows = int(df.duplicated().sum()) if rows > 0 else 0
    dup_pct = (dup_rows / max(rows, 1)) * 100
    uniq_score = max(0.0, round(100.0 - dup_pct * 3.0, 1))
    uniq_status = "pass" if uniq_score >= 95 else ("warn" if uniq_score >= 80 else "fail")
    dimensions.append(
        ReadinessDimension(
            name="Uniqueness",
            score=uniq_score,
            status=uniq_status,
            detail=f"{dup_rows} exact duplicate rows ({dup_pct:.2f}%).",
        )
    )
    if dup_rows > 0:
        recommendations.append(f"Deduplicate {dup_rows} repeated rows before modeling.")

    # 3. Schema Hygiene
    messy_cols = [
        str(c)
        for c in df.columns
        if str(c) != _to_snake_case(str(c))
    ]
    const_cols = [
        str(c)
        for c in df.columns
        if rows > 1 and df[c].nunique(dropna=True) <= 1
    ]
    hygiene_penalty = len(messy_cols) * 4.0 + len(const_cols) * 8.0
    hygiene_score = max(0.0, round(100.0 - min(hygiene_penalty, 60.0), 1))
    hygiene_status = "pass" if hygiene_score >= 90 else ("warn" if hygiene_score >= 70 else "fail")
    dimensions.append(
        ReadinessDimension(
            name="Schema Hygiene",
            score=hygiene_score,
            status=hygiene_status,
            detail=f"{len(messy_cols)} non-snake_case column names; {len(const_cols)} constant columns.",
            affected_columns=sorted(set(messy_cols + const_cols)),
        )
    )
    if messy_cols:
        recommendations.append(
            f"Standardize column names to snake_case ({', '.join(messy_cols[:4])})."
        )

    # 4. Type Consistency (detect dates/numbers stored as strings)
    coerce_candidates: list[str] = []
    for col in df.select_dtypes(include=["object", "string"]).columns:
        sample = df[col].dropna().astype(str).str.strip()
        if sample.empty:
            continue
        # Check numeric strings
        numeric_ratio = pd.to_numeric(sample, errors="coerce").notna().mean()
        if numeric_ratio >= 0.85:
            coerce_candidates.append(str(col))
            continue
        # Check date-like strings
        if any(kw in str(col).lower() for kw in ("date", "time", "created", "updated", "day")):
            parsed_ratio = pd.to_datetime(sample, errors="coerce").notna().mean()
            if parsed_ratio >= 0.8:
                coerce_candidates.append(str(col))

    type_score = max(0.0, round(100.0 - len(coerce_candidates) * 12.0, 1))
    type_status = "pass" if type_score >= 90 else ("warn" if type_score >= 70 else "fail")
    dimensions.append(
        ReadinessDimension(
            name="Type Consistency",
            score=type_score,
            status=type_status,
            detail=f"{len(coerce_candidates)} text columns look like dates or numbers needing type casting.",
            affected_columns=coerce_candidates,
        )
    )
    if coerce_candidates:
        recommendations.append(
            f"Cast string-encoded columns to native types: {', '.join(coerce_candidates[:4])}."
        )

    # 5. Outlier Load
    numeric_df = df.select_dtypes(include=[np.number])
    outlier_cols: list[str] = []
    total_num_vals = 0
    total_outliers = 0
    for col in numeric_df.columns:
        series = numeric_df[col].dropna()
        if len(series) < 8:
            continue
        q1, q3 = series.quantile(0.25), series.quantile(0.75)
        iqr = q3 - q1
        if iqr <= 0:
            continue
        mask = (series < q1 - 2.5 * iqr) | (series > q3 + 2.5 * iqr)
        cnt = int(mask.sum())
        total_num_vals += len(series)
        total_outliers += cnt
        if cnt > 0:
            outlier_cols.append(str(col))

    outlier_pct = (total_outliers / max(total_num_vals, 1)) * 100
    outlier_score = max(0.0, round(100.0 - outlier_pct * 4.0, 1))
    outlier_status = "pass" if outlier_score >= 88 else ("warn" if outlier_score >= 70 else "fail")
    dimensions.append(
        ReadinessDimension(
            name="Outlier Stability",
            score=outlier_score,
            status=outlier_status,
            detail=f"{total_outliers} extreme statistical outliers ({outlier_pct:.2f}% of numeric values).",
            affected_columns=outlier_cols,
        )
    )
    if outlier_cols:
        recommendations.append(
            f"Inspect extreme outliers in: {', '.join(outlier_cols[:4])}."
        )

    overall = round(
        sum(d.score for d in dimensions) / len(dimensions),
        1,
    )
    grade = "A" if overall >= 90 else ("B" if overall >= 80 else ("C" if overall >= 65 else "D"))
    if not recommendations:
        recommendations.append("Dataset is clean and AI-agent ready for autonomous analysis.")

    return ReadinessReport(
        dataset_id=path.name,
        overall_score=overall,
        grade=grade,
        agent_ready=overall >= 75.0,
        row_count=rows,
        column_count=cols,
        duplicate_rows=dup_rows,
        missing_cells=missing_cells,
        dimensions=dimensions,
        recommendations=recommendations,
    )


def auto_prepare_dataset(
    dataset_path: str | Path,
    output_dir: str | Path,
    table_name: str | None = None,
) -> PreparationResult:
    """Clean and standardize a dataset into an AI-ready copy without mutating the source."""
    src = Path(dataset_path).resolve()
    before_report = assess_data_readiness(src, table_name=table_name)
    df = _load_dataframe(src, table_name=table_name)
    rows_before = len(df)
    actions: list[str] = []

    # 1. Standardize column names
    new_cols: dict[Any, str] = {}
    seen: dict[str, int] = {}
    renamed_count = 0
    for col in df.columns:
        base = _to_snake_case(str(col))
        if base != str(col):
            renamed_count += 1
        if base in seen:
            seen[base] += 1
            base = f"{base}_{seen[base]}"
        else:
            seen[base] = 0
        new_cols[col] = base
    if renamed_count:
        df = df.rename(columns=new_cols)
        actions.append(f"Standardized {renamed_count} column names to snake_case.")

    # 2. Trim string whitespace
    trimmed = 0
    for col in df.select_dtypes(include=["object", "string"]).columns:
        df[col] = df[col].apply(lambda v: v.strip() if isinstance(v, str) else v)
        trimmed += 1
    if trimmed:
        actions.append(f"Trimmed whitespace across {trimmed} text columns.")

    # 3. Drop exact duplicates
    dup_count = int(df.duplicated().sum())
    if dup_count > 0:
        df = df.drop_duplicates().reset_index(drop=True)
        actions.append(f"Removed {dup_count} exact duplicate rows.")

    # 4. Cast numeric-like & date-like string columns
    cast_cols: list[str] = []
    for col in df.select_dtypes(include=["object", "string"]).columns:
        sample = df[col].dropna().astype(str)
        if sample.empty:
            continue
        num_series = pd.to_numeric(sample, errors="coerce")
        if num_series.notna().mean() >= 0.85:
            df[col] = pd.to_numeric(df[col], errors="coerce")
            cast_cols.append(str(col))
            continue
        if any(kw in str(col).lower() for kw in ("date", "time", "created", "updated", "day")):
            dt_series = pd.to_datetime(sample, errors="coerce")
            if dt_series.notna().mean() >= 0.8:
                df[col] = pd.to_datetime(df[col], errors="coerce").dt.strftime("%Y-%m-%d")
                cast_cols.append(str(col))
    if cast_cols:
        actions.append(f"Normalized data types for: {', '.join(cast_cols)}.")

    # 5. Impute missing values
    imputed_cols: list[str] = []
    for col in df.columns:
        if df[col].isna().any():
            if pd.api.types.is_numeric_dtype(df[col]):
                median_val = df[col].median()
                df[col] = df[col].fillna(0 if pd.isna(median_val) else median_val)
            else:
                df[col] = df[col].fillna("Unknown")
            imputed_cols.append(str(col))
    if imputed_cols:
        actions.append(f"Imputed missing values in: {', '.join(imputed_cols)}.")

    if not actions:
        actions.append("Dataset already clean; exported standardized snapshot.")

    out_dir = Path(output_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = src.stem.replace("_prepared", "")
    prepared_name = f"{stem}_prepared.csv"
    prepared_path = out_dir / prepared_name
    df.to_csv(prepared_path, index=False)

    after_report = assess_data_readiness(prepared_path)

    return PreparationResult(
        source_dataset_id=src.name,
        prepared_dataset_id=prepared_name,
        prepared_path=str(prepared_path),
        actions_taken=actions,
        score_before=before_report.overall_score,
        score_after=after_report.overall_score,
        rows_before=rows_before,
        rows_after=len(df),
    )
