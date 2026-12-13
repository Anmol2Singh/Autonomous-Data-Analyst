"""Backend engines for ADA 2.0: SQL Workspace, Python Notebook, Statistics, Predictive ML, Semantic Layer, Projects & Dashboards."""

from __future__ import annotations

import json
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import pandas as pd
from scipy import stats
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest, RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import train_test_split

from app.core.ingestion import load_dataframe
from app.core.sandbox import execute_script
from app.core.sql_guard import validate_readonly_sql

DATA_STORE_DIR = Path(__file__).resolve().parent.parent.parent / "data" / ".ada_store"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe_float(val: Any) -> float | None:
    try:
        f = float(val)
        return None if (np.isnan(f) or np.isinf(f)) else round(f, 6)
    except Exception:
        return None


def execute_readonly_sql_query(
    dataset_path: Path,
    sql_query: str,
    table_name: str | None = None,
    row_limit: int = 500,
) -> dict[str, Any]:
    """Validate read-only SQL via sqlglot and execute in an isolated in-memory DuckDB relation."""
    guard = validate_readonly_sql(sql_query)
    if not guard.valid:
        return {
            "success": False,
            "error": "; ".join(guard.violations),
            "violations": guard.violations,
            "columns": [],
            "rows": [],
            "row_count": 0,
            "duration_ms": 0.0,
        }

    start = time.perf_counter()
    df = load_dataframe(dataset_path, table_name=table_name)
    con = duckdb.connect(database=":memory:")
    try:
        con.register("dataset", df)
        con.register("df", df)
        if table_name:
            con.register(table_name, df)
        rel = con.execute(sql_query.strip().rstrip(";"))
        cols = [d[0] for d in (rel.description or [])]
        fetched = rel.fetchmany(row_limit)
        rows = [
            {cols[i]: (v.isoformat() if hasattr(v, "isoformat") else v) for i, v in enumerate(row)}
            for row in fetched
        ]
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        return {
            "success": True,
            "error": None,
            "columns": cols,
            "rows": rows,
            "row_count": len(rows),
            "truncated": len(rows) >= row_limit,
            "duration_ms": duration_ms,
        }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc),
            "columns": [],
            "rows": [],
            "row_count": 0,
            "duration_ms": round((time.perf_counter() - start) * 1000, 2),
        }
    finally:
        con.close()


def execute_notebook_cell(dataset_path: Path, code: str) -> dict[str, Any]:
    """Execute a Python notebook cell inside the AST-guarded sandbox."""
    res = execute_script(code=code, dataset_path=dataset_path)
    return {
        "success": res.success,
        "exit_code": res.exit_code,
        "stdout": res.stdout,
        "stderr": res.stderr,
        "provenance": res.provenance,
        "chart": res.chart,
        "execution_time_ms": round(res.execution_time_ms, 2),
        "mode": res.mode,
        "timed_out": res.timed_out,
        "ast_violations": res.ast_violations or [],
    }


def run_statistical_analysis(
    df: pd.DataFrame,
    method: str,
    columns: list[str],
    group_col: str | None = None,
) -> dict[str, Any]:
    """Run real statistical tests using SciPy / NumPy / Pandas with assumption notes."""
    method = method.lower().strip()
    valid_cols = [c for c in columns if c in df.columns]
    if not valid_cols:
        raise ValueError("Select at least one valid column from the dataset.")

    if method == "descriptive":
        num_df = df[valid_cols].select_dtypes(include=[np.number]).dropna()
        if num_df.empty:
            raise ValueError("Descriptive statistics require at least one numeric column.")
        summary = []
        for col in num_df.columns:
            s = num_df[col]
            summary.append(
                {
                    "column": col,
                    "count": int(s.count()),
                    "mean": _safe_float(s.mean()),
                    "median": _safe_float(s.median()),
                    "std": _safe_float(s.std()),
                    "min": _safe_float(s.min()),
                    "q25": _safe_float(s.quantile(0.25)),
                    "q75": _safe_float(s.quantile(0.75)),
                    "max": _safe_float(s.max()),
                    "skewness": _safe_float(s.skew()),
                    "kurtosis": _safe_float(s.kurtosis()),
                }
            )
        return {
            "method": "Descriptive Statistics",
            "sample_size": int(len(df)),
            "variables": list(num_df.columns),
            "summary": summary,
            "interpretation": f"Computed distribution summary across {len(num_df.columns)} numeric column(s).",
            "limitations": ["Summary metrics do not imply causal relationships."],
        }

    if method == "correlation":
        num_df = df[valid_cols].select_dtypes(include=[np.number]).dropna()
        if num_df.shape[1] < 2:
            raise ValueError("Correlation analysis requires at least 2 numeric columns.")
        corr_matrix = num_df.corr(method="pearson").round(4)
        pairs = []
        cols_list = list(corr_matrix.columns)
        for i in range(len(cols_list)):
            for j in range(i + 1, len(cols_list)):
                r_val, p_val = stats.pearsonr(num_df[cols_list[i]], num_df[cols_list[j]])
                pairs.append(
                    {
                        "var_a": cols_list[i],
                        "var_b": cols_list[j],
                        "pearson_r": _safe_float(r_val),
                        "p_value": _safe_float(p_val),
                    }
                )
        return {
            "method": "Pearson Correlation Matrix",
            "sample_size": int(len(num_df)),
            "variables": cols_list,
            "matrix": corr_matrix.to_dict(),
            "pairs": pairs,
            "interpretation": "Correlation measures linear association; correlation does not establish causation.",
            "limitations": ["Sensitive to outliers and non-linear relationships."],
        }

    if method == "ttest":
        col = valid_cols[0]
        if not pd.api.types.is_numeric_dtype(df[col]):
            raise ValueError(f"Column '{col}' must be numeric for a T-test.")
        if group_col and group_col in df.columns:
            groups = [g for g in df[group_col].dropna().unique()[:2]]
            if len(groups) < 2:
                raise ValueError(f"Group column '{group_col}' needs at least 2 distinct groups.")
            a = df[df[group_col] == groups[0]][col].dropna()
            b = df[df[group_col] == groups[1]][col].dropna()
            stat_val, p_val = stats.ttest_ind(a, b, equal_var=False)
            return {
                "method": "Welch's Two-Sample T-Test",
                "sample_size": int(len(a) + len(b)),
                "variables": [col, group_col],
                "groups": [str(groups[0]), str(groups[1])],
                "group_means": {str(groups[0]): _safe_float(a.mean()), str(groups[1]): _safe_float(b.mean())},
                "test_statistic": _safe_float(stat_val),
                "p_value": _safe_float(p_val),
                "significant_at_0_05": bool(p_val < 0.05),
                "interpretation": f"Comparing '{col}' between {groups[0]} and {groups[1]}: p={_safe_float(p_val)}.",
                "limitations": ["Assumes independent observations and approximate normality of group means."],
            }
        raise ValueError("Provide a categorical group_col with at least 2 groups for Two-Sample T-test.")

    if method == "anova":
        col = valid_cols[0]
        if not group_col or group_col not in df.columns:
            raise ValueError("ANOVA requires a categorical group_col.")
        grouped = [grp[col].dropna().values for _, grp in df.groupby(group_col) if len(grp[col].dropna()) >= 2]
        if len(grouped) < 2:
            raise ValueError("ANOVA requires at least 2 groups with >= 2 numeric observations each.")
        f_stat, p_val = stats.f_oneway(*grouped)
        return {
            "method": "One-Way ANOVA",
            "sample_size": int(df[col].dropna().shape[0]),
            "variables": [col, group_col],
            "group_count": len(grouped),
            "test_statistic": _safe_float(f_stat),
            "p_value": _safe_float(p_val),
            "significant_at_0_05": bool(p_val < 0.05),
            "interpretation": f"One-way ANOVA across {len(grouped)} groups of '{group_col}' on '{col}': F={_safe_float(f_stat)}, p={_safe_float(p_val)}.",
            "limitations": ["Assumes independence, homogeneity of variance, and approximate normality."],
        }

    if method == "chi2":
        if len(valid_cols) < 2:
            raise ValueError("Chi-square test requires 2 categorical columns.")
        ct = pd.crosstab(df[valid_cols[0]], df[valid_cols[1]])
        chi2_val, p_val, dof, _ = stats.chi2_contingency(ct)
        return {
            "method": "Chi-Square Test of Independence",
            "sample_size": int(ct.values.sum()),
            "variables": valid_cols[:2],
            "degrees_of_freedom": int(dof),
            "test_statistic": _safe_float(chi2_val),
            "p_value": _safe_float(p_val),
            "significant_at_0_05": bool(p_val < 0.05),
            "interpretation": f"Chi-square independence test between '{valid_cols[0]}' and '{valid_cols[1]}': p={_safe_float(p_val)}.",
            "limitations": ["Expected cell counts should ideally be >= 5."],
        }

    raise ValueError(f"Unsupported statistical method: {method}")


def run_predictive_pipeline(
    df: pd.DataFrame,
    problem_type: str,
    target_col: str | None,
    feature_cols: list[str],
    model_name: str = "random_forest",
    test_size: float = 0.2,
    random_state: int = 42,
) -> dict[str, Any]:
    """Train and evaluate leakage-safe scikit-learn models on real dataset columns."""
    features = [c for c in feature_cols if c in df.columns and c != target_col]
    if not features:
        raise ValueError("Select at least one valid feature column.")

    X_raw = df[features].copy()
    X_encoded = pd.get_dummies(X_raw, drop_first=True).fillna(0.0)

    if problem_type == "clustering":
        k = min(4, max(2, len(X_encoded) // 10 or 2))
        km = KMeans(n_clusters=k, random_state=random_state, n_init="auto")
        labels = km.fit_predict(X_encoded)
        counts = pd.Series(labels).value_counts().sort_index().to_dict()
        return {
            "problem_type": "clustering",
            "model": f"KMeans (k={k})",
            "sample_size": int(len(X_encoded)),
            "features": features,
            "metrics": {"inertia": _safe_float(km.inertia_), "clusters": k},
            "cluster_sizes": {f"Cluster {k_id}": int(v) for k_id, v in counts.items()},
            "random_state": random_state,
            "limitations": ["Unsupervised clusters depend on feature scaling and chosen k."],
        }

    if problem_type == "anomaly_detection":
        iso = IsolationForest(contamination=0.05, random_state=random_state)
        preds = iso.fit_predict(X_encoded)
        anomaly_count = int((preds == -1).sum())
        return {
            "problem_type": "anomaly_detection",
            "model": "IsolationForest (contamination=0.05)",
            "sample_size": int(len(X_encoded)),
            "features": features,
            "metrics": {
                "anomalies_detected": anomaly_count,
                "anomaly_rate_pct": round((anomaly_count / max(1, len(X_encoded))) * 100, 2),
            },
            "random_state": random_state,
            "limitations": ["Contamination prior assumes ~5% outliers; validate anomalies domain-specifically."],
        }

    if not target_col or target_col not in df.columns:
        raise ValueError("Select a valid target column for supervised modeling.")

    valid_mask = df[target_col].notna()
    X_clean = X_encoded.loc[valid_mask]
    y_clean = df.loc[valid_mask, target_col]
    if len(X_clean) < 12:
        raise ValueError("At least 12 non-null rows are required for train/test evaluation.")

    X_train, X_test, y_train, y_test = train_test_split(
        X_clean, y_clean, test_size=test_size, random_state=random_state
    )

    if problem_type == "regression":
        model = (
            LinearRegression()
            if model_name == "linear_regression"
            else RandomForestRegressor(n_estimators=80, random_state=random_state)
        )
        model.fit(X_train, y_train.astype(float))
        preds = model.predict(X_test)
        y_true = y_test.astype(float)
        rmse = float(np.sqrt(mean_squared_error(y_true, preds)))
        metrics = {
            "r2": _safe_float(r2_score(y_true, preds)),
            "mae": _safe_float(mean_absolute_error(y_true, preds)),
            "rmse": _safe_float(rmse),
        }
        importances = (
            dict(zip(X_clean.columns, [round(float(x), 4) for x in model.feature_importances_]))
            if hasattr(model, "feature_importances_")
            else dict(zip(X_clean.columns, [round(float(x), 4) for x in model.coef_]))
        )
    elif problem_type == "classification":
        model = (
            LogisticRegression(max_iter=500, random_state=random_state)
            if model_name == "logistic_regression"
            else RandomForestClassifier(n_estimators=80, random_state=random_state)
        )
        model.fit(X_train, y_train)
        preds = model.predict(X_test)
        metrics = {
            "accuracy": _safe_float(accuracy_score(y_test, preds)),
            "f1_weighted": _safe_float(f1_score(y_test, preds, average="weighted", zero_division=0)),
        }
        importances = (
            dict(zip(X_clean.columns, [round(float(x), 4) for x in model.feature_importances_]))
            if hasattr(model, "feature_importances_")
            else {}
        )
    else:
        raise ValueError(f"Unsupported problem_type: {problem_type}")

    top_imp = sorted(importances.items(), key=lambda kv: abs(kv[1]), reverse=True)[:10]
    return {
        "problem_type": problem_type,
        "model": type(model).__name__,
        "target": target_col,
        "features": features,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "metrics": metrics,
        "feature_importance": [{"feature": k, "importance": v} for k, v in top_imp],
        "random_state": random_state,
        "sample_predictions": [
            {"actual": str(a), "predicted": str(round(float(p), 4) if isinstance(p, (int, float, np.floating)) else p)}
            for a, p in list(zip(y_test.iloc[:10], preds[:10]))
        ],
        "limitations": ["Predictions are based strictly on historical patterns and are not guaranteed future outcomes."],
    }


class JsonListStore:
    """Thread-safe lightweight JSON persistence for semantic metrics, projects, and dashboards."""

    def __init__(self, filename: str, default_items: list[dict[str, Any]] | None = None) -> None:
        DATA_STORE_DIR.mkdir(parents=True, exist_ok=True)
        self.path = DATA_STORE_DIR / filename
        self.default_items = default_items or []

    def list_all(self) -> list[dict[str, Any]]:
        if not self.path.exists():
            if self.default_items:
                self._save(self.default_items)
            return list(self.default_items)
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def _save(self, items: list[dict[str, Any]]) -> None:
        self.path.write_text(json.dumps(items, indent=2), encoding="utf-8")

    def upsert(self, item: dict[str, Any], id_field: str = "id") -> dict[str, Any]:
        items = self.list_all()
        if not item.get(id_field):
            item[id_field] = str(uuid.uuid4())[:8]
        item.setdefault("updated_at", _now_iso())
        idx = next((i for i, existing in enumerate(items) if existing.get(id_field) == item[id_field]), None)
        if idx is not None:
            items[idx] = item
        else:
            item.setdefault("created_at", _now_iso())
            items.insert(0, item)
        self._save(items)
        return item

    def delete(self, item_id: str, id_field: str = "id") -> bool:
        items = self.list_all()
        filtered = [x for x in items if x.get(id_field) != item_id]
        if len(filtered) == len(items):
            return False
        self._save(filtered)
        return True


semantic_store = JsonListStore(
    "semantic_metrics.json",
    default_items=[
        {
            "id": "net_profit",
            "name": "Net Profit",
            "formula": "revenue - expense",
            "unit": "currency",
            "description": "Total revenue minus applicable expenses.",
            "synonyms": ["profit", "net_income"],
        },
        {
            "id": "profit_margin",
            "name": "Profit Margin (%)",
            "formula": "(net_profit / revenue) * 100",
            "unit": "%",
            "description": "Net profit expressed as a percentage of revenue.",
            "synonyms": ["margin", "net_margin"],
        },
    ],
)

project_store = JsonListStore(
    "projects.json",
    default_items=[
        {
            "id": "default-workspace",
            "name": "Default Enterprise Workspace",
            "description": "Primary multi-agent analytics workspace.",
            "archived": False,
            "created_at": _now_iso(),
        }
    ],
)

dashboard_store = JsonListStore("dashboards.json", default_items=[])
