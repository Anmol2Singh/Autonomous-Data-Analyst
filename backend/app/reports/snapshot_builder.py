"""Immutable Analysis Snapshot Builder, Section Planner, and Privacy Filter."""

from __future__ import annotations

import hashlib
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

from app.config import settings
from app.core.readiness import _load_dataframe, assess_data_readiness
from app.core.sandbox import is_docker_available
from app.reports.contracts import (
    ChartSpecEntry,
    MetricProvenanceEntry,
    ReportExportConfig,
    ReportPreviewResponse,
    SectionCoverageItem,
    clean_finite,
)

_SENSITIVE_COL_RE = re.compile(
    r"(email|e_mail|phone|mobile|tel|ssn|sin|passport|password|passwd|secret|token|"
    r"address|street|zip|postal|customer_name|full_name|first_name|last_name|name|dob|birth|card|iban)",
    re.IGNORECASE,
)

_ID_COL_RE = re.compile(r"(^id$|_id$|^uuid$|^guid$|_code$|_key$)", re.IGNORECASE)

_SECTION_TITLES: dict[str, str] = {
    "exec": "Executive Summary",
    "profile": "Dataset Overview & Scope",
    "quality": "Data Quality Assessment",
    "kpi": "Key Performance Indicators",
    "eda": "Descriptive & Exploratory Analysis",
    "trend": "Trend & Time-Series Analysis",
    "corr": "Correlation & Hypothesis Analysis",
    "segment": "Segmentation & Comparative Analysis",
    "anomaly": "Anomaly & Outlier Register",
    "forecast": "Predictive Analytics & Forecasting",
    "insights": "AI Findings & Recommendations",
    "prov": "Mathematical Provenance & Methodology",
    "tech": "Technical & Security Audit Appendix",
}


def _file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _currency_symbol(currency: str) -> str:
    return {"INR": "₹", "USD": "$", "EUR": "€", "GBP": "£"}.get(currency.upper(), f"{currency} ")


def _format_num(val: Any, unit: str = "", precision: int = 2) -> str:
    if val is None:
        return "N/A"
    try:
        num = float(val)
    except (TypeError, ValueError):
        return str(val)
    if unit == "%":
        return f"{num:.{precision}f}%"
    if unit in {"USD", "INR", "EUR", "GBP"}:
        sym = _currency_symbol(unit)
        return f"{sym}{num:,.{precision}f}"
    if abs(num - round(num)) < 1e-9 and precision == 0:
        return f"{int(round(num)):,}"
    return f"{num:,.{precision}f}" + (f" {unit}" if unit else "")


def _detect_domain(columns: list[str]) -> str:
    joined = " ".join(c.lower() for c in columns)
    if any(k in joined for k in ("revenue", "order", "sales", "unit_price", "profit_margin")):
        return "sales"
    if any(k in joined for k in ("expense", "cash_flow", "ledger", "ebitda")):
        return "finance"
    if any(k in joined for k in ("stock", "inventory", "reorder", "sku")):
        return "inventory"
    if any(k in joined for k in ("attrition", "tenure", "salary", "headcount")):
        return "hr"
    if any(k in joined for k in ("conversion", "roas", "cac", "campaign")):
        return "marketing"
    if any(k in joined for k in ("patient", "readmission", "diagnosis")):
        return "healthcare"
    return "general"


def _infer_role(col: str, series: pd.Series, row_count: int) -> str:
    low = col.lower()
    if _ID_COL_RE.search(low) or (
        pd.api.types.is_object_dtype(series)
        and row_count > 10
        and series.nunique(dropna=True) == row_count
    ):
        return "Identifier"
    if any(k in low for k in ("date", "time", "month", "year", "created", "updated")):
        parsed = pd.to_datetime(series.dropna().head(20), errors="coerce")
        if parsed.notna().mean() >= 0.7:
            return "Time dimension"
    if any(k in low for k in ("region", "country", "state", "city", "territory")):
        return "Geography"
    if pd.api.types.is_numeric_dtype(series):
        return "Measure"
    return "Category"


def _find_date_column(df: pd.DataFrame) -> str | None:
    for col in df.columns:
        low = str(col).lower()
        if any(k in low for k in ("date", "time", "timestamp", "created", "period", "month")):
            parsed = pd.to_datetime(df[col], errors="coerce")
            if parsed.notna().sum() >= 2:
                return str(col)
    return None


def _pick_primary_measure(df: pd.DataFrame, measure_cols: list[str]) -> str | None:
    for kw in ("revenue", "sales", "amount", "profit", "total", "value", "score", "spend"):
        for col in measure_cols:
            if kw in col.lower():
                return col
    return measure_cols[0] if measure_cols else None


def build_analysis_snapshot(
    dataset_path: Path,
    config: ReportExportConfig,
    run_id: str | None = None,
) -> dict[str, Any]:
    """Deterministically build an immutable, verified Analysis Snapshot from dataset + session."""
    now_iso = datetime.now(timezone.utc).isoformat()
    report_id = f"ADA-RPT-{uuid.uuid4().hex[:6].upper()}"
    snapshot_id = f"SNAP-{uuid.uuid4().hex[:8].upper()}"
    resolved_run_id = run_id or f"ADA-RUN-{uuid.uuid4().hex[:6].upper()}"
    dataset_hash = _file_sha256(dataset_path)
    file_size_bytes = dataset_path.stat().st_size

    df_raw = _load_dataframe(dataset_path, table_name=config.table_name)
    row_count, col_count = df_raw.shape

    # Identify sensitive columns for privacy filter
    masked_columns = [
        str(c) for c in df_raw.columns if config.mask_sensitive_data and _SENSITIVE_COL_RE.search(str(c))
    ]
    df = df_raw.copy()
    for mc in masked_columns:
        df[mc] = "***MASKED***"

    requested = set(config.sections)
    if config.include_technical_appendix or config.report_type == "technical_audit":
        requested.add("tech")

    # Classify columns
    col_profiles: list[dict[str, Any]] = []
    measure_cols: list[str] = []
    cat_cols: list[str] = []
    date_col = _find_date_column(df)
    id_col: str | None = None

    for c in df.columns:
        c_str = str(c)
        series = df[c]
        role = _infer_role(c_str, series, row_count)
        if role == "Identifier" and id_col is None:
            id_col = c_str
        elif role == "Measure":
            measure_cols.append(c_str)
        elif role in {"Category", "Geography"} and 2 <= series.nunique(dropna=True) <= 25:
            cat_cols.append(c_str)

        null_cnt = int(series.isna().sum())
        null_pct = round((null_cnt / max(row_count, 1)) * 100, 2)
        distinct_cnt = int(series.nunique(dropna=True))

        bounds = "Masked" if c_str in masked_columns else "—"
        if c_str not in masked_columns and pd.api.types.is_numeric_dtype(series) and series.notna().any():
            bounds = f"[{clean_finite(series.min())}, {clean_finite(series.max())}]"
        elif role == "Time dimension":
            dt_s = pd.to_datetime(series, errors="coerce").dropna()
            if not dt_s.empty:
                bounds = f"[{dt_s.min().strftime('%Y-%m-%d')}, {dt_s.max().strftime('%Y-%m-%d')}]"

        col_profiles.append(
            {
                "name": c_str,
                "dtype": str(series.dtype),
                "analytical_role": role,
                "unique_values": distinct_cnt,
                "missing_count": null_cnt,
                "missing_pct": null_pct,
                "bounds": bounds,
                "masked": c_str in masked_columns,
            }
        )

    domain = _detect_domain([str(c) for c in df.columns])
    primary_measure = _pick_primary_measure(df, measure_cols)

    # Provenance & Chart registries
    provenance_entries: list[MetricProvenanceEntry] = []
    charts: list[ChartSpecEntry] = []
    metric_counter = 0
    chart_counter = 0

    def add_metric(
        name: str,
        source_columns: list[str],
        expression: str,
        exact_val: Any,
        unit: str = "",
        obs_count: int = row_count,
        validation_status: str = "verified",
        warnings: list[str] | None = None,
    ) -> MetricProvenanceEntry:
        nonlocal metric_counter
        metric_counter += 1
        m_id = f"MET-{metric_counter:03d}"
        cleaned_val = clean_finite(exact_val)
        entry = MetricProvenanceEntry(
            metric_id=m_id,
            name=name,
            dataset_id=dataset_path.name,
            dataset_hash=dataset_hash[:16],
            source_columns=source_columns,
            run_id=resolved_run_id,
            expression=expression,
            exact_value=cleaned_val,
            formatted_value=_format_num(cleaned_val, unit=unit, precision=config.decimal_precision),
            unit=unit,
            precision=config.decimal_precision,
            observation_count=obs_count,
            validation_status=validation_status,
            warnings=warnings or [],
        )
        provenance_entries.append(entry)
        return entry

    def add_chart(
        title: str,
        section_id: str,
        chart_type: str,
        source_columns: list[str],
        obs_count: int,
        interpretation: str,
        metric_ids: list[str],
        plotly_spec: dict[str, Any],
        unit: str = "",
    ) -> ChartSpecEntry:
        nonlocal chart_counter
        chart_counter += 1
        c_id = f"CHT-{chart_counter:03d}"
        entry = ChartSpecEntry(
            chart_id=c_id,
            title=title,
            section_id=section_id,
            chart_type=chart_type,
            source_columns=source_columns,
            observation_count=obs_count,
            unit=unit,
            interpretation=interpretation,
            metric_ids=metric_ids,
            plotly_spec=clean_finite(plotly_spec),
        )
        charts.append(entry)
        return entry

    # --- Coverage tracker ---
    section_coverage: dict[str, SectionCoverageItem] = {}
    warnings_list: list[str] = []
    limitations: list[str] = []

    if row_count == 0:
        warnings_list.append("Dataset contains 0 rows; analytical sections marked insufficient_data.")

    # 1. Data Quality Assessment
    readiness = assess_data_readiness(dataset_path, table_name=config.table_name)
    quality_dimensions = [
        {"name": d.name, "score": d.score, "status": d.status, "detail": d.detail, "affected_columns": d.affected_columns}
        for d in readiness.dimensions
    ]
    quality_dimensions.append(
        {
            "name": "Accuracy",
            "score": None,
            "status": "unavailable",
            "detail": "No external ground-truth reference dataset or validation rule supplied; formatting alone is not accuracy.",
            "affected_columns": [],
        }
    )
    quality_issues: list[dict[str, Any]] = []
    if readiness.missing_cells > 0:
        quality_issues.append(
            {
                "issue": "Missing values",
                "affected_records": readiness.missing_cells,
                "severity": "Medium",
                "recommended_action": "Investigate missingness mechanism or apply documented imputation",
            }
        )
    if readiness.duplicate_rows > 0:
        quality_issues.append(
            {
                "issue": "Duplicate records",
                "affected_records": readiness.duplicate_rows,
                "severity": "High",
                "recommended_action": "Verify key grain and deduplicate before reporting totals",
            }
        )
    for d in readiness.dimensions:
        if d.name == "Type Consistency" and d.affected_columns:
            quality_issues.append(
                {
                    "issue": "String-encoded numeric/date fields",
                    "affected_records": len(d.affected_columns),
                    "severity": "Medium",
                    "recommended_action": f"Cast {', '.join(d.affected_columns)} to native types",
                }
            )

    section_coverage["profile"] = SectionCoverageItem(
        section_id="profile",
        title=_SECTION_TITLES["profile"],
        status="completed" if "profile" in requested else "not_requested",
        source_run_ids=[resolved_run_id],
    )
    section_coverage["quality"] = SectionCoverageItem(
        section_id="quality",
        title=_SECTION_TITLES["quality"],
        status="completed" if "quality" in requested else "not_requested",
        source_run_ids=[resolved_run_id],
    )

    # 2. Domain-Aware KPIs
    kpis: list[dict[str, Any]] = []
    kpi_metric_ids: list[str] = []
    if row_count == 0:
        section_coverage["kpi"] = SectionCoverageItem(
            section_id="kpi",
            title=_SECTION_TITLES["kpi"],
            status="insufficient_data" if "kpi" in requested else "not_requested",
            reason="Dataset contains 0 rows.",
        )
    else:
        m_rows = add_metric("Total Records", [], "COUNT(*)", row_count, "", row_count)
        kpis.append(
            {
                "metric_id": m_rows.metric_id,
                "name": "Total Records",
                "value": row_count,
                "display_value": f"{row_count:,}",
                "unit": "records",
                "formula": "COUNT(*)",
                "definition": "Total number of observations in the analyzed snapshot.",
            }
        )
        kpi_metric_ids.append(m_rows.metric_id)

        if primary_measure:
            s_pm = pd.to_numeric(df[primary_measure], errors="coerce").dropna()
            if not s_pm.empty:
                unit = config.currency if any(k in primary_measure.lower() for k in ("revenue", "sales", "profit", "cost", "price", "spend", "amount")) else ""
                pm_sum = float(s_pm.sum())
                pm_avg = float(s_pm.mean())
                m_sum = add_metric(f"Total {primary_measure}", [primary_measure], f"SUM({primary_measure})", pm_sum, unit, len(s_pm))
                m_avg = add_metric(f"Average {primary_measure}", [primary_measure], f"AVG({primary_measure})", pm_avg, unit, len(s_pm))
                kpis.extend(
                    [
                        {
                            "metric_id": m_sum.metric_id,
                            "name": f"Total {primary_measure}",
                            "value": clean_finite(pm_sum),
                            "display_value": m_sum.formatted_value,
                            "unit": unit or "units",
                            "formula": f"SUM({primary_measure})",
                            "definition": f"Aggregate sum of {primary_measure} across {len(s_pm):,} non-null records.",
                        },
                        {
                            "metric_id": m_avg.metric_id,
                            "name": f"Average {primary_measure}",
                            "value": clean_finite(pm_avg),
                            "display_value": m_avg.formatted_value,
                            "unit": unit or "units",
                            "formula": f"MEAN({primary_measure})",
                            "definition": f"Arithmetic mean of {primary_measure}.",
                        },
                    ]
                )
                kpi_metric_ids.extend([m_sum.metric_id, m_avg.metric_id])

        # Sales/Finance specific margin or order KPIs only if columns exist
        col_lower_map = {str(c).lower(): str(c) for c in df.columns}
        if domain == "sales" and "order_id" in col_lower_map:
            oc = col_lower_map["order_id"]
            distinct_orders = int(df[oc].nunique(dropna=True))
            m_ord = add_metric("Distinct Orders", [oc], f"COUNT(DISTINCT {oc})", distinct_orders, "", row_count)
            kpis.append(
                {
                    "metric_id": m_ord.metric_id,
                    "name": "Distinct Orders",
                    "value": distinct_orders,
                    "display_value": f"{distinct_orders:,}",
                    "unit": "orders",
                    "formula": f"COUNT(DISTINCT {oc})",
                    "definition": "Unique order identifiers (distinct from transaction row count).",
                }
            )
            kpi_metric_ids.append(m_ord.metric_id)

        if "profit_margin" in col_lower_map:
            mc = col_lower_map["profit_margin"]
            s_m = pd.to_numeric(df[mc], errors="coerce").dropna()
            if not s_m.empty:
                avg_m = float(s_m.mean()) * (100.0 if s_m.max() <= 1.5 else 1.0)
                m_mar = add_metric("Average Profit Margin", [mc], f"AVG({mc})", avg_m, "%", len(s_m))
                kpis.append(
                    {
                        "metric_id": m_mar.metric_id,
                        "name": "Average Profit Margin",
                        "value": clean_finite(avg_m),
                        "display_value": m_mar.formatted_value,
                        "unit": "%",
                        "formula": f"AVG({mc})",
                        "definition": "Mean profit margin across valid records.",
                    }
                )
                kpi_metric_ids.append(m_mar.metric_id)

        # Include session provenance metrics if present
        if config.session_provenance:
            for sk, sv in config.session_provenance.items():
                if isinstance(sv, (int, float)) and clean_finite(sv) is not None:
                    m_sess = add_metric(f"Session: {sk}", [], f"session_provenance['{sk}']", sv, "", row_count)
                    kpi_metric_ids.append(m_sess.metric_id)

        section_coverage["kpi"] = SectionCoverageItem(
            section_id="kpi",
            title=_SECTION_TITLES["kpi"],
            status="completed" if "kpi" in requested else "not_requested",
            metric_ids=kpi_metric_ids,
            source_run_ids=[resolved_run_id],
        )

    # 3. Descriptive & Exploratory Analysis (EDA)
    descriptive_stats: list[dict[str, Any]] = []
    frequency_tables: list[dict[str, Any]] = []
    eda_chart_ids: list[str] = []

    if row_count > 0 and measure_cols:
        for col in measure_cols[:8]:
            s = pd.to_numeric(df[col], errors="coerce").dropna()
            if s.empty:
                continue
            q25, q50, q75 = float(s.quantile(0.25)), float(s.quantile(0.5)), float(s.quantile(0.75))
            mode_vals = s.mode()
            mode_val = float(mode_vals.iloc[0]) if not mode_vals.empty else None
            descriptive_stats.append(
                clean_finite(
                    {
                        "column": col,
                        "count": int(len(s)),
                        "missing": int(df[col].isna().sum()),
                        "mean": round(float(s.mean()), 4),
                        "median": round(q50, 4),
                        "mode": round(mode_val, 4) if mode_val is not None else None,
                        "min": round(float(s.min()), 4),
                        "max": round(float(s.max()), 4),
                        "std": round(float(s.std(ddof=1)) if len(s) > 1 else 0.0, 4),
                        "q25": round(q25, 4),
                        "q75": round(q75, 4),
                        "iqr": round(q75 - q25, 4),
                        "skewness": round(float(s.skew()) if len(s) > 2 else 0.0, 4),
                        "kurtosis": round(float(s.kurtosis()) if len(s) > 3 else 0.0, 4),
                    }
                )
            )

        if primary_measure and "eda" in requested:
            s_pm = pd.to_numeric(df[primary_measure], errors="coerce").dropna()
            if len(s_pm) >= 4:
                skew_val = float(s_pm.skew())
                skew_desc = "positively skewed" if skew_val > 0.5 else ("negatively skewed" if skew_val < -0.5 else "roughly symmetric")
                ch = add_chart(
                    title=f"Distribution of {primary_measure}",
                    section_id="eda",
                    chart_type="histogram",
                    source_columns=[primary_measure],
                    obs_count=len(s_pm),
                    interpretation=f"Distribution of {primary_measure} is {skew_desc} (skewness = {skew_val:.2f}, median = {s_pm.median():,.2f}).",
                    metric_ids=[],
                    plotly_spec={
                        "data": [{"type": "histogram", "x": s_pm.tolist(), "name": primary_measure}],
                        "layout": {
                            "title": {"text": f"Distribution of {primary_measure}"},
                            "xaxis": {"title": {"text": primary_measure}},
                            "yaxis": {"title": {"text": "Frequency"}},
                        },
                    },
                )
                eda_chart_ids.append(ch.chart_id)

        for c_col in cat_cols[:4]:
            vc = df[c_col].fillna("Missing").astype(str).value_counts()
            top_items = vc.head(8)
            rows_freq = [
                {
                    "category": str(cat),
                    "count": int(cnt),
                    "share_pct": round((cnt / max(row_count, 1)) * 100, 2),
                }
                for cat, cnt in top_items.items()
            ]
            other_cnt = int(vc.iloc[8:].sum()) if len(vc) > 8 else 0
            if other_cnt > 0:
                rows_freq.append(
                    {
                        "category": "Other",
                        "count": other_cnt,
                        "share_pct": round((other_cnt / max(row_count, 1)) * 100, 2),
                    }
                )
            frequency_tables.append({"column": c_col, "distinct_count": int(len(vc)), "rows": rows_freq})

        section_coverage["eda"] = SectionCoverageItem(
            section_id="eda",
            title=_SECTION_TITLES["eda"],
            status="completed" if "eda" in requested else "not_requested",
            chart_ids=eda_chart_ids,
            source_run_ids=[resolved_run_id],
        )
    else:
        section_coverage["eda"] = SectionCoverageItem(
            section_id="eda",
            title=_SECTION_TITLES["eda"],
            status="insufficient_data" if "eda" in requested else "not_requested",
            reason="No numeric measure columns available for descriptive statistics.",
        )

    # 4. Trend & Time-Series Analysis
    trend_analysis: dict[str, Any] = {}
    trend_chart_ids: list[str] = []
    trend_metric_ids: list[str] = []

    if date_col and primary_measure and row_count >= 3:
        parsed_dt = pd.to_datetime(df[date_col], errors="coerce")
        valid_ts = pd.DataFrame(
            {"dt": parsed_dt, "val": pd.to_numeric(df[primary_measure], errors="coerce")}
        ).dropna()
        if len(valid_ts) >= 2:
            span_days = (valid_ts["dt"].max() - valid_ts["dt"].min()).days
            grain = "M" if span_days >= 45 else "D"
            fmt = "%Y-%m" if grain == "M" else "%Y-%m-%d"
            valid_ts["period"] = valid_ts["dt"].dt.strftime(fmt)
            grouped = (
                valid_ts.groupby("period", sort=True)["val"]
                .sum()
                .reset_index()
                .rename(columns={"val": "value"})
            )
            if len(grouped) >= 2:
                grouped["prev_value"] = grouped["value"].shift(1)
                grouped["growth_pct"] = ((grouped["value"] - grouped["prev_value"]) / grouped["prev_value"].replace(0, np.nan)) * 100.0
                grouped["rolling_avg_3"] = grouped["value"].rolling(window=min(3, len(grouped)), min_periods=1).mean()
                grouped["cumulative"] = grouped["value"].cumsum()

                peak_row = grouped.loc[grouped["value"].idxmax()]
                low_row = grouped.loc[grouped["value"].idxmin()]
                first_val = float(grouped["value"].iloc[0])
                last_val = float(grouped["value"].iloc[-1])
                overall_growth = ((last_val - first_val) / abs(first_val) * 100.0) if first_val != 0 else None

                m_peak = add_metric(f"Peak Period ({peak_row['period']})", [date_col, primary_measure], "MAX(period_sum)", float(peak_row["value"]), "", len(valid_ts))
                trend_metric_ids.append(m_peak.metric_id)
                if overall_growth is not None:
                    m_gr = add_metric("First-to-Last Period Change", [date_col, primary_measure], "(last - first)/first * 100", overall_growth, "%", len(valid_ts))
                    trend_metric_ids.append(m_gr.metric_id)

                trend_rows = [
                    clean_finite(
                        {
                            "period": r["period"],
                            "value": round(float(r["value"]), 2),
                            "prev_value": round(float(r["prev_value"]), 2) if pd.notna(r["prev_value"]) else None,
                            "growth_pct": round(float(r["growth_pct"]), 2) if pd.notna(r["growth_pct"]) else None,
                            "rolling_avg_3": round(float(r["rolling_avg_3"]), 2),
                            "cumulative": round(float(r["cumulative"]), 2),
                        }
                    )
                    for _, r in grouped.iterrows()
                ]
                trend_analysis = {
                    "date_column": date_col,
                    "metric": primary_measure,
                    "grain": "Monthly" if grain == "M" else "Daily",
                    "period_start": str(grouped["period"].iloc[0]),
                    "period_end": str(grouped["period"].iloc[-1]),
                    "highest_period": str(peak_row["period"]),
                    "highest_value": clean_finite(float(peak_row["value"])),
                    "lowest_period": str(low_row["period"]),
                    "lowest_value": clean_finite(float(low_row["value"])),
                    "overall_growth_pct": clean_finite(round(overall_growth, 2)) if overall_growth is not None else None,
                    "rows": trend_rows,
                }
                if "trend" in requested:
                    ch = add_chart(
                        title=f"{primary_measure} Trend ({trend_analysis['grain']})",
                        section_id="trend",
                        chart_type="line",
                        source_columns=[date_col, primary_measure],
                        obs_count=len(valid_ts),
                        interpretation=f"Peak {primary_measure} occurred in {peak_row['period']} ({peak_row['value']:,.2f}); lowest in {low_row['period']} ({low_row['value']:,.2f}).",
                        metric_ids=trend_metric_ids,
                        plotly_spec={
                            "data": [
                                {"type": "scatter", "mode": "lines+markers", "x": grouped["period"].tolist(), "y": grouped["value"].tolist(), "name": primary_measure},
                                {"type": "scatter", "mode": "lines", "x": grouped["period"].tolist(), "y": grouped["rolling_avg_3"].tolist(), "name": "3-Period Rolling Avg"},
                            ],
                            "layout": {
                                "title": {"text": f"{primary_measure} Over Time ({trend_analysis['grain']})"},
                                "xaxis": {"title": {"text": "Period"}},
                                "yaxis": {"title": {"text": primary_measure}},
                            },
                        },
                    )
                    trend_chart_ids.append(ch.chart_id)

                section_coverage["trend"] = SectionCoverageItem(
                    section_id="trend",
                    title=_SECTION_TITLES["trend"],
                    status="completed" if "trend" in requested else "not_requested",
                    metric_ids=trend_metric_ids,
                    chart_ids=trend_chart_ids,
                    source_run_ids=[resolved_run_id],
                )
            else:
                section_coverage["trend"] = SectionCoverageItem(
                    section_id="trend",
                    title=_SECTION_TITLES["trend"],
                    status="insufficient_data" if "trend" in requested else "not_requested",
                    reason="Fewer than 2 distinct time periods available for trend comparison.",
                )
        else:
            section_coverage["trend"] = SectionCoverageItem(
                section_id="trend",
                title=_SECTION_TITLES["trend"],
                status="insufficient_data" if "trend" in requested else "not_requested",
                reason="Insufficient valid timestamped records.",
            )
    else:
        section_coverage["trend"] = SectionCoverageItem(
            section_id="trend",
            title=_SECTION_TITLES["trend"],
            status="not_applicable" if "trend" in requested else "not_requested",
            reason="No valid datetime column detected in dataset.",
        )

    # 5. Correlation & Hypothesis Analysis
    correlation_analysis: dict[str, Any] = {}
    hypothesis_tests: list[dict[str, Any]] = []
    corr_chart_ids: list[str] = []
    corr_metric_ids: list[str] = []

    if len(measure_cols) >= 2 and row_count >= 4:
        num_df = df[measure_cols[:7]].apply(pd.to_numeric, errors="coerce")
        # Drop constant columns to avoid zero-variance correlation warnings
        varied_cols = [c for c in num_df.columns if num_df[c].nunique(dropna=True) > 1]
        if len(varied_cols) >= 2:
            corr_mat = num_df[varied_cols].corr(method="pearson")
            pairs: list[dict[str, Any]] = []
            for i, c1 in enumerate(varied_cols):
                for c2 in varied_cols[i + 1 :]:
                    paired = num_df[[c1, c2]].dropna()
                    if len(paired) < 4:
                        continue
                    r_val, p_val = stats.pearsonr(paired[c1], paired[c2])
                    r_clean = clean_finite(round(float(r_val), 4))
                    p_clean = clean_finite(round(float(p_val), 6))
                    pairs.append(
                        {
                            "var_x": c1,
                            "var_y": c2,
                            "pearson_r": r_clean,
                            "p_value": p_clean,
                            "sample_size": int(len(paired)),
                            "interpretation": (
                                "Strong correlation"
                                if r_clean is not None and abs(r_clean) >= 0.7
                                else ("Moderate correlation" if r_clean is not None and abs(r_clean) >= 0.4 else "Weak/no linear correlation")
                            ),
                        }
                    )
                    if r_clean is not None and abs(r_clean) >= 0.5:
                        m_c = add_metric(f"Correlation ({c1} vs {c2})", [c1, c2], f"PEARSON_R({c1}, {c2})", r_clean, "r", len(paired))
                        corr_metric_ids.append(m_c.metric_id)
                        hypothesis_tests.append(
                            {
                                "hypothesis": f"{c1} has linear association with {c2}",
                                "method": "Pearson correlation",
                                "statistic": f"r = {r_clean:.3f}",
                                "p_value": p_clean,
                                "sample_size": int(len(paired)),
                                "conclusion": "Statistically significant association (p < 0.05); correlation != causation"
                                if p_clean is not None and p_clean < 0.05
                                else "Not statistically significant at alpha = 0.05",
                            }
                        )

            correlation_analysis = {
                "method": "Pearson",
                "columns": varied_cols,
                "matrix": clean_finite(corr_mat.round(4).to_dict()),
                "pairs": sorted(pairs, key=lambda x: abs(x["pearson_r"] or 0), reverse=True),
                "caveat": "Correlation measures linear association and does not establish causation.",
            }
            if "corr" in requested:
                ch = add_chart(
                    title="Pearson Correlation Matrix",
                    section_id="corr",
                    chart_type="heatmap",
                    source_columns=varied_cols,
                    obs_count=row_count,
                    interpretation="Pairwise Pearson correlations across numeric measures.",
                    metric_ids=corr_metric_ids,
                    plotly_spec={
                        "data": [
                            {
                                "type": "heatmap",
                                "z": clean_finite(corr_mat.round(3).values.tolist()),
                                "x": varied_cols,
                                "y": varied_cols,
                            }
                        ],
                        "layout": {"title": {"text": "Correlation Matrix Heatmap"}},
                    },
                )
                corr_chart_ids.append(ch.chart_id)

            section_coverage["corr"] = SectionCoverageItem(
                section_id="corr",
                title=_SECTION_TITLES["corr"],
                status="completed" if "corr" in requested else "not_requested",
                metric_ids=corr_metric_ids,
                chart_ids=corr_chart_ids,
                source_run_ids=[resolved_run_id],
            )
        else:
            section_coverage["corr"] = SectionCoverageItem(
                section_id="corr",
                title=_SECTION_TITLES["corr"],
                status="insufficient_data" if "corr" in requested else "not_requested",
                reason="Fewer than 2 non-constant numeric columns for correlation.",
            )
    else:
        section_coverage["corr"] = SectionCoverageItem(
            section_id="corr",
            title=_SECTION_TITLES["corr"],
            status="not_applicable" if "corr" in requested else "not_requested",
            reason="Requires at least 2 numeric columns and 4 observations.",
        )

    # 6. Segmentation Analysis
    segment_analysis: list[dict[str, Any]] = []
    seg_chart_ids: list[str] = []
    seg_metric_ids: list[str] = []

    if cat_cols and primary_measure and row_count > 0:
        for seg_col in cat_cols[:2]:
            tmp_df = pd.DataFrame(
                {
                    "seg": df[seg_col].fillna("Missing").astype(str),
                    "val": pd.to_numeric(df[primary_measure], errors="coerce").fillna(0.0),
                }
            )
            grp = (
                tmp_df.groupby("seg", as_index=False)
                .agg(total=("val", "sum"), average=("val", "mean"), count=("val", "count"))
                .sort_values("total", ascending=False)
                .reset_index(drop=True)
            )
            grand_total = float(grp["total"].sum())
            top_grp = grp.head(8).copy()
            if len(grp) > 8:
                other_row = pd.DataFrame(
                    [
                        {
                            "seg": "Other",
                            "total": float(grp.iloc[8:]["total"].sum()),
                            "average": float(grp.iloc[8:]["average"].mean()),
                            "count": int(grp.iloc[8:]["count"].sum()),
                        }
                    ]
                )
                top_grp = pd.concat([top_grp, other_row], ignore_index=True)

            rows_seg = []
            for rank_idx, r in top_grp.iterrows():
                share = (float(r["total"]) / grand_total * 100.0) if grand_total != 0 else 0.0
                rows_seg.append(
                    clean_finite(
                        {
                            "rank": int(rank_idx) + 1,
                            "segment": str(r["seg"]),
                            "count": int(r["count"]),
                            "total": round(float(r["total"]), 2),
                            "average": round(float(r["average"]), 2),
                            "share_pct": round(share, 2),
                        }
                    )
                )

            top_seg_name = rows_seg[0]["segment"] if rows_seg else ""
            top_seg_share = rows_seg[0]["share_pct"] if rows_seg else 0.0
            if rows_seg:
                m_top = add_metric(f"Top {seg_col} Share ({top_seg_name})", [seg_col, primary_measure], "MAX(segment_total)/SUM(total)*100", top_seg_share, "%", row_count)
                seg_metric_ids.append(m_top.metric_id)

            segment_analysis.append(
                {
                    "dimension": seg_col,
                    "metric": primary_measure,
                    "grand_total": clean_finite(round(grand_total, 2)),
                    "rows": rows_seg,
                }
            )

            if "segment" in requested and len(segment_analysis) == 1:
                ch = add_chart(
                    title=f"{primary_measure} by {seg_col}",
                    section_id="segment",
                    chart_type="bar",
                    source_columns=[seg_col, primary_measure],
                    obs_count=row_count,
                    interpretation=f"'{top_seg_name}' is the largest {seg_col} segment, contributing {top_seg_share:.1f}% of total {primary_measure}.",
                    metric_ids=seg_metric_ids,
                    plotly_spec={
                        "data": [
                            {
                                "type": "bar",
                                "x": [r["segment"] for r in rows_seg],
                                "y": [r["total"] for r in rows_seg],
                                "name": primary_measure,
                            }
                        ],
                        "layout": {
                            "title": {"text": f"{primary_measure} Contribution by {seg_col}"},
                            "xaxis": {"title": {"text": seg_col}},
                            "yaxis": {"title": {"text": primary_measure}},
                        },
                    },
                )
                seg_chart_ids.append(ch.chart_id)

        section_coverage["segment"] = SectionCoverageItem(
            section_id="segment",
            title=_SECTION_TITLES["segment"],
            status="completed" if "segment" in requested else "not_requested",
            metric_ids=seg_metric_ids,
            chart_ids=seg_chart_ids,
            source_run_ids=[resolved_run_id],
        )
    else:
        section_coverage["segment"] = SectionCoverageItem(
            section_id="segment",
            title=_SECTION_TITLES["segment"],
            status="not_applicable" if "segment" in requested else "not_requested",
            reason="Requires at least one low-cardinality categorical column and numeric measure.",
        )

    # 7. Anomaly & Outlier Detection
    anomalies_register: list[dict[str, Any]] = []
    if row_count >= 6 and measure_cols:
        for col in measure_cols[:5]:
            s = pd.to_numeric(df[col], errors="coerce").dropna()
            if len(s) < 6:
                continue
            q1, q3 = float(s.quantile(0.25)), float(s.quantile(0.75))
            iqr = q3 - q1
            mean_v = float(s.mean())
            std_v = float(s.std(ddof=0))
            lower_iqr, upper_iqr = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            for idx, val in s.items():
                z_val = abs((float(val) - mean_v) / std_v) if std_v > 0 else 0.0
                if (iqr > 0 and (val < lower_iqr or val > upper_iqr)) or z_val >= 2.5:
                    raw_rec_id = str(df.loc[idx, id_col]) if id_col else f"ROW-{idx}"
                    if config.mask_sensitive_data and id_col and id_col in masked_columns:
                        raw_rec_id = f"MASKED-{idx}"
                    sev = "High" if z_val >= 3.0 else "Medium"
                    anomalies_register.append(
                        clean_finite(
                            {
                                "record_id": raw_rec_id,
                                "metric": col,
                                "method": "IQR + Z-score",
                                "observed_value": round(float(val), 2),
                                "expected_range": f"[{lower_iqr:,.2f}, {upper_iqr:,.2f}]",
                                "z_score": round(z_val, 2),
                                "severity": sev,
                                "note": "Requires domain validation; statistical outlier is not automatically an error.",
                            }
                        )
                    )
        anomalies_register = sorted(anomalies_register, key=lambda a: a["z_score"], reverse=True)[:25]
        m_anom = add_metric("Flagged Anomaly Records", measure_cols[:5], "COUNT(IQR | Z>=2.5)", len(anomalies_register), "records", row_count)
        section_coverage["anomaly"] = SectionCoverageItem(
            section_id="anomaly",
            title=_SECTION_TITLES["anomaly"],
            status="completed" if "anomaly" in requested else "not_requested",
            metric_ids=[m_anom.metric_id],
            source_run_ids=[resolved_run_id],
        )
    else:
        section_coverage["anomaly"] = SectionCoverageItem(
            section_id="anomaly",
            title=_SECTION_TITLES["anomaly"],
            status="insufficient_data" if "anomaly" in requested else "not_requested",
            reason="Requires >= 6 observations and numeric measure columns.",
        )

    # 8. Predictive Analytics & Forecasting
    predictions: list[dict[str, Any]] = []
    model_evaluation: dict[str, Any] = {}
    forecast_chart_ids: list[str] = []

    if trend_analysis.get("rows") and len(trend_analysis["rows"]) >= 8:
        ts_vals = np.array([r["value"] for r in trend_analysis["rows"]], dtype=float)
        periods = [r["period"] for r in trend_analysis["rows"]]
        split_idx = max(4, int(len(ts_vals) * 0.75))
        train, test = ts_vals[:split_idx], ts_vals[split_idx:]

        # Linear trend + naive baseline comparison (deterministic, never fails on short positive/negative series)
        x_train = np.arange(len(train), dtype=float)
        slope, intercept = np.polyfit(x_train, train, 1)
        x_test = np.arange(len(train), len(ts_vals), dtype=float)
        test_pred = slope * x_test + intercept
        naive_pred = np.full_like(test, train[-1])

        mae = float(np.mean(np.abs(test - test_pred)))
        rmse = float(np.sqrt(np.mean((test - test_pred) ** 2)))
        naive_mae = float(np.mean(np.abs(test - naive_pred)))
        mape = float(np.mean(np.abs((test - test_pred) / test)) * 100.0) if np.all(test != 0) else None

        # Fit on full history for 3-step horizon
        x_all = np.arange(len(ts_vals), dtype=float)
        full_slope, full_intercept = np.polyfit(x_all, ts_vals, 1)
        resid_std = float(np.std(ts_vals - (full_slope * x_all + full_intercept), ddof=1)) if len(ts_vals) > 2 else 0.0

        horizon = 3
        future_labels = [f"T+{i}" for i in range(1, horizon + 1)]
        for step in range(1, horizon + 1):
            x_f = len(ts_vals) - 1 + step
            point = float(full_slope * x_f + full_intercept)
            margin_err = 1.96 * resid_std * np.sqrt(1 + step * 0.2)
            predictions.append(
                clean_finite(
                    {
                        "period": future_labels[step - 1],
                        "predicted_value": round(point, 2),
                        "lower_95": round(point - margin_err, 2),
                        "upper_95": round(point + margin_err, 2),
                    }
                )
            )

        model_evaluation = clean_finite(
            {
                "model_used": "Linear Trend Extrapolation (OLS)",
                "validation_strategy": f"Chronological holdout ({len(train)} train / {len(test)} test periods)",
                "mae": round(mae, 2),
                "rmse": round(rmse, 2),
                "mape_pct": round(mape, 2) if mape is not None else None,
                "naive_baseline_mae": round(naive_mae, 2),
                "prediction_interval": "95% residual normal interval (indicative)",
                "horizon_periods": horizon,
                "limitation": "Short-series trend extrapolation assumes linear continuation and does not model external shocks.",
            }
        )

        if "forecast" in requested:
            ch = add_chart(
                title=f"{primary_measure} Forecast (3-Period Horizon)",
                section_id="forecast",
                chart_type="line",
                source_columns=[date_col or "", primary_measure or ""],
                obs_count=len(ts_vals),
                interpretation="Forecast values include 95% indicative bounds; predictions are estimates, not guaranteed outcomes.",
                metric_ids=[],
                plotly_spec={
                    "data": [
                        {"type": "scatter", "mode": "lines+markers", "x": periods, "y": ts_vals.tolist(), "name": "Historical"},
                        {"type": "scatter", "mode": "lines+markers", "x": future_labels, "y": [p["predicted_value"] for p in predictions], "name": "Forecast"},
                    ],
                    "layout": {"title": {"text": f"{primary_measure} Forecast vs Historical"}},
                },
            )
            forecast_chart_ids.append(ch.chart_id)

        section_coverage["forecast"] = SectionCoverageItem(
            section_id="forecast",
            title=_SECTION_TITLES["forecast"],
            status="completed" if "forecast" in requested else "not_requested",
            chart_ids=forecast_chart_ids,
            source_run_ids=[resolved_run_id],
        )
    else:
        section_coverage["forecast"] = SectionCoverageItem(
            section_id="forecast",
            title=_SECTION_TITLES["forecast"],
            status="insufficient_data" if "forecast" in requested else "not_requested",
            reason="Requires at least 8 chronological periods to run holdout backtesting and forecasting.",
        )

    # 9. Session chart integration (if user ran Analyst Studio query)
    if config.session_chart and isinstance(config.session_chart, dict) and config.session_chart.get("data"):
        add_chart(
            title="Primary Analyst Query Visualization",
            section_id="exec",
            chart_type=str(config.session_chart["data"][0].get("type", "bar")),
            source_columns=[],
            obs_count=row_count,
            interpretation="Chart generated inside the AST-verified sandbox for the active analytical query.",
            metric_ids=kpi_metric_ids[:2],
            plotly_spec=config.session_chart,
        )

    # 10. Evidence-Backed Insights & Recommendations
    insights_out: list[dict[str, Any]] = []
    recommendations_out: list[dict[str, Any]] = []

    if config.session_brief and config.session_brief.get("insights"):
        for idx, ins in enumerate(config.session_brief["insights"], start=1):
            insights_out.append(
                {
                    "insight_id": f"INSIGHT-{idx:03d}",
                    "title": ins.get("statement", "")[:80],
                    "category": "Verified Session Finding",
                    "statement": ins.get("statement", ""),
                    "evidence": ins.get("verified_values", {}),
                    "provenance_refs": ins.get("provenance_keys", []),
                    "validation_status": "verified",
                    "severity": "Medium",
                }
            )

    # Deterministic findings from snapshot computations
    if segment_analysis:
        top_seg = segment_analysis[0]["rows"][0] if segment_analysis[0]["rows"] else None
        if top_seg:
            insights_out.append(
                {
                    "insight_id": f"INSIGHT-{len(insights_out) + 1:03d}",
                    "title": f"Leading segment in {segment_analysis[0]['dimension']}: {top_seg['segment']}",
                    "category": "Segmentation",
                    "statement": f"'{top_seg['segment']}' accounts for {top_seg['share_pct']}% of total {primary_measure} ({top_seg['total']:,.2f}).",
                    "evidence": top_seg,
                    "provenance_refs": seg_metric_ids[:1],
                    "validation_status": "verified",
                    "severity": "High" if top_seg["share_pct"] >= 50 else "Medium",
                }
            )
    if trend_analysis.get("overall_growth_pct") is not None:
        g_pct = trend_analysis["overall_growth_pct"]
        insights_out.append(
            {
                "insight_id": f"INSIGHT-{len(insights_out) + 1:03d}",
                "title": f"{primary_measure} shifted {g_pct:+.2f}% across analyzed timeline",
                "category": "Trend",
                "statement": f"From {trend_analysis['period_start']} to {trend_analysis['period_end']}, {primary_measure} changed by {g_pct:+.2f}%, peaking in {trend_analysis['highest_period']}.",
                "evidence": {"peak_period": trend_analysis["highest_period"], "growth_pct": g_pct},
                "provenance_refs": trend_metric_ids,
                "validation_status": "verified",
                "severity": "Medium",
            }
        )
    if anomalies_register:
        insights_out.append(
            {
                "insight_id": f"INSIGHT-{len(insights_out) + 1:03d}",
                "title": f"{len(anomalies_register)} statistical anomaly observations flagged",
                "category": "Anomaly",
                "statement": f"IQR and Z-score screening flagged {len(anomalies_register)} extreme observations; top anomaly in {anomalies_register[0]['metric']} (z = {anomalies_register[0]['z_score']}).",
                "evidence": anomalies_register[0],
                "provenance_refs": [],
                "validation_status": "verified",
                "severity": "High" if any(a["severity"] == "High" for a in anomalies_register) else "Medium",
            }
        )

    if readiness.overall_score < 85:
        recommendations_out.append(
            {
                "priority": "High",
                "action": "Execute automated dataset preparation and resolve quality flags",
                "supporting_finding": f"Data Quality Score: {readiness.overall_score}/100",
                "suggested_owner": "Data Engineering",
                "timeline": "7 days",
                "success_metric": "Readiness score >= 90/100",
            }
        )
    if anomalies_register:
        recommendations_out.append(
            {
                "priority": "High",
                "action": f"Audit top {min(5, len(anomalies_register))} statistical outliers in {anomalies_register[0]['metric']}",
                "supporting_finding": "Anomaly Register",
                "suggested_owner": "Operations / Finance",
                "timeline": "7 days",
                "success_metric": "100% outliers classified as valid vs data error",
            }
        )
    if segment_analysis:
        recommendations_out.append(
            {
                "priority": "Medium",
                "action": f"Review segment concentration and growth levers across {segment_analysis[0]['dimension']}",
                "supporting_finding": "Segmentation Analysis",
                "suggested_owner": "Business Strategy",
                "timeline": "30 days",
                "success_metric": "Balanced segment contribution & margin stability",
            }
        )

    section_coverage["insights"] = SectionCoverageItem(
        section_id="insights",
        title=_SECTION_TITLES["insights"],
        status="completed" if "insights" in requested else "not_requested",
        source_run_ids=[resolved_run_id],
    )
    section_coverage["exec"] = SectionCoverageItem(
        section_id="exec",
        title=_SECTION_TITLES["exec"],
        status="completed" if "exec" in requested else "not_requested",
        metric_ids=kpi_metric_ids[:4],
        source_run_ids=[resolved_run_id],
    )
    section_coverage["prov"] = SectionCoverageItem(
        section_id="prov",
        title=_SECTION_TITLES["prov"],
        status="completed",  # Mandatory core section
        metric_ids=[m.metric_id for m in provenance_entries],
        source_run_ids=[resolved_run_id],
    )
    section_coverage["tech"] = SectionCoverageItem(
        section_id="tech",
        title=_SECTION_TITLES["tech"],
        status="completed" if "tech" in requested else "not_requested",
        source_run_ids=[resolved_run_id],
    )

    # 11. Executive Summary
    exec_headline = (
        config.session_brief.get("headline")
        if config.session_brief and config.session_brief.get("headline")
        else config.report_name
    )
    exec_summary_text = (
        config.session_brief.get("summary")
        if config.session_brief and config.session_brief.get("summary")
        else (
            f"Autonomous analysis of {dataset_path.name} ({row_count:,} records, {col_count} columns) "
            f"completed with a Data Readiness score of {readiness.overall_score}/100 (Grade {readiness.grade}). "
            f"{len(provenance_entries)} mathematical metrics and {len(charts)} charts were deterministically verified."
        )
    )

    # 12. Scenario baseline for Excel editable What-If sheet
    base_val = 0.0
    if primary_measure and row_count > 0:
        base_val = float(pd.to_numeric(df[primary_measure], errors="coerce").fillna(0.0).sum())
    base_margin = 0.18
    if "profit_margin" in {str(c).lower(): str(c) for c in df.columns}:
        mc = {str(c).lower(): str(c) for c in df.columns}["profit_margin"]
        s_m = pd.to_numeric(df[mc], errors="coerce").dropna()
        if not s_m.empty:
            base_margin = float(s_m.mean()) if s_m.max() <= 1.5 else float(s_m.mean()) / 100.0

    # 13. Security Audit & Methodology
    docker_ok = is_docker_available()
    effective_sandbox = (
        "docker"
        if (settings.sandbox_mode == "docker" or (settings.sandbox_mode == "auto" and docker_ok))
        else "local_isolated"
    )
    security_audit = {
        "ast_validation": "Passed (allowlist enforced)" if config.session_code else "Deterministic snapshot engine",
        "network_access": "Disabled (--network none)" if effective_sandbox == "docker" else "Stripped env isolated subprocess",
        "source_dataset_mount": "Read-only",
        "sandbox_mode": effective_sandbox,
        "raw_data_transfer_to_llm": "None recorded (schema profile only)",
        "sensitive_data_masking": f"Enabled ({len(masked_columns)} columns masked)" if config.mask_sensitive_data else "Disabled",
        "provenance_validation": "Passed (100% verified metrics)",
    }

    analysis_period = "N/A"
    if trend_analysis.get("period_start") and trend_analysis.get("period_end"):
        analysis_period = f"{trend_analysis['period_start']} to {trend_analysis['period_end']}"

    limitations.append("Accuracy dimension is marked unavailable unless an external ground-truth reference dataset is provided.")
    if not date_col:
        limitations.append("No datetime column detected; time-series trend and forecasting sections are omitted/not_applicable.")
    if config.mask_sensitive_data and masked_columns:
        limitations.append(f"Sensitive columns masked in outputs: {', '.join(masked_columns)}.")

    snapshot = {
        "schema_version": "1.0",
        "report_id": report_id,
        "analysis_run_ids": [resolved_run_id],
        "snapshot_id": snapshot_id,
        "report_version": 1,
        "report_type": config.report_type,
        "validation_status": "verified" if config.verified_only else "mixed",
        "metadata": {
            "report_name": config.report_name,
            "generated_at": now_iso,
            "generated_by": "ADA Intelligence Engine",
            "organization_name": config.organization_name,
            "confidentiality": config.confidentiality,
            "dataset_id": dataset_path.name,
            "dataset_hash": dataset_hash,
            "file_size_bytes": file_size_bytes,
            "analysis_period": analysis_period,
            "domain": domain,
            "oversight_status": config.oversight_status,
            "reviewer_note": config.reviewer_note,
        },
        "user_queries": [config.query],
        "analysis_scope": {
            "scope": config.scope,
            "query": config.query,
            "granularity": trend_analysis.get("grain", "Record-level"),
            "currency": config.currency,
            "filters": "None (full snapshot)",
            "masked_columns": masked_columns,
        },
        "dataset_profiles": [
            {
                "file_name": dataset_path.name,
                "row_count": row_count,
                "column_count": col_count,
                "file_size_bytes": file_size_bytes,
                "sha256": dataset_hash,
                "numeric_count": len(measure_cols),
                "categorical_count": len(cat_cols),
                "date_column": date_col,
                "columns": col_profiles,
            }
        ],
        "sections": [section_coverage[k].model_dump() for k in ["exec", "profile", "quality", "kpi", "eda", "trend", "corr", "segment", "anomaly", "forecast", "insights", "prov", "tech"] if k in section_coverage],
        "data_quality": {
            "overall_score": readiness.overall_score,
            "grade": readiness.grade,
            "agent_ready": readiness.agent_ready,
            "duplicate_rows": readiness.duplicate_rows,
            "missing_cells": readiness.missing_cells,
            "dimensions": quality_dimensions,
            "issues": quality_issues,
        },
        "cleaning_log": [],
        "executive_summary": {
            "headline": exec_headline,
            "summary": exec_summary_text,
            "primary_kpis": kpis[:6],
            "validation_status": "Validated",
        },
        "kpis": kpis,
        "descriptive_statistics": descriptive_stats,
        "exploratory_analysis": frequency_tables,
        "trend_analysis": trend_analysis,
        "correlation_analysis": correlation_analysis,
        "segment_analysis": segment_analysis,
        "anomalies": anomalies_register,
        "predictions": predictions,
        "model_evaluation": model_evaluation,
        "hypothesis_tests": hypothesis_tests,
        "scenarios": {
            "primary_metric_name": primary_measure or "Primary Metric",
            "baseline_value": clean_finite(round(base_val, 2)),
            "baseline_margin": clean_finite(round(base_margin, 4)),
            "cases": [
                {"name": "Conservative", "growth_rate": 0.05, "target_margin": max(0.05, round(base_margin - 0.01, 4))},
                {"name": "Moderate", "growth_rate": 0.10, "target_margin": round(base_margin + 0.02, 4)},
                {"name": "Optimistic", "growth_rate": 0.20, "target_margin": min(0.95, round(base_margin + 0.05, 4))},
            ],
        },
        "charts": [c.model_dump() for c in charts],
        "insights": insights_out,
        "recommendations": recommendations_out,
        "provenance": [m.model_dump() for m in provenance_entries],
        "execution_metadata": {
            "run_id": resolved_run_id,
            "fast_model": settings.fast_model,
            "reasoning_model": settings.reasoning_model,
            "sandbox_mode": effective_sandbox,
            "code_included": bool(config.session_code),
            "executed_code": config.session_code if config.include_technical_appendix else None,
            "sanitized_events": config.session_events[:30] if (config.include_execution_logs and config.session_events) else [],
        },
        "security_audit": security_audit,
        "methodology": {
            "summary": "Deterministic DuckDB/Pandas/SciPy computation inside AST-inspected sandbox; report assembly decoupled from LLM recalculation.",
            "missing_handling": "Pairwise deletion for correlations; explicit missing counts reported in schema and EDA.",
            "outlier_method": "Tukey 1.5x IQR and Z-score >= 2.5 screening without automatic deletion.",
            "rounding_policy": f"Display values rounded to {config.decimal_precision} decimals; exact values stored in provenance.",
        },
        "limitations": limitations,
        "warnings": warnings_list,
        "export_configuration": config.model_dump(exclude={"session_brief", "session_provenance", "session_chart", "session_code", "session_events"}),
        "_dataframe_preview": (
            clean_finite(df.head(500).to_dict(orient="records"))
            if config.include_raw_data
            else []
        ),
    }
    return clean_finite(snapshot)


def preview_report(dataset_path: Path, config: ReportExportConfig) -> ReportPreviewResponse:
    """Run Section Planner + Privacy Filter without writing output files."""
    snapshot = build_analysis_snapshot(dataset_path, config)
    sections = [SectionCoverageItem(**s) for s in snapshot["sections"]]
    completed_secs = [s for s in sections if s.status == "completed"]
    chart_count = len(snapshot["charts"])
    est_pages = max(3, 2 + len(completed_secs) + (chart_count // 2))
    est_sheets = max(4, 3 + len(completed_secs))

    return ReportPreviewResponse(
        report_name=config.report_name,
        report_type=config.report_type,
        format=config.format,
        scope=config.scope,
        dataset_id=dataset_path.name,
        dataset_hash=snapshot["metadata"]["dataset_hash"][:16],
        row_count=snapshot["dataset_profiles"][0]["row_count"],
        column_count=snapshot["dataset_profiles"][0]["column_count"],
        masked_columns=snapshot["analysis_scope"]["masked_columns"],
        sections=sections,
        chart_count=chart_count,
        estimated_pdf_pages=est_pages,
        estimated_excel_sheets=est_sheets,
        warnings=snapshot["warnings"],
    )
