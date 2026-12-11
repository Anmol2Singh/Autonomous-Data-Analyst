"""AI-Driven Monitoring, Anomaly Detection, Context-Aware Insights & Scheduled Watches."""

from __future__ import annotations

import json
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.config import BACKEND_DIR
from app.core.readiness import _load_dataframe


@dataclass
class ProactiveInsight:
    id: str
    dataset_id: str
    title: str
    category: str  # "anomaly" | "trend" | "correlation" | "concentration" | "quality"
    severity: str  # "high" | "medium" | "low"
    explanation: str
    evidence: dict[str, Any] = field(default_factory=dict)
    recommended_query: str = ""
    detected_at: str = ""


@dataclass
class MonitorScanResult:
    dataset_id: str
    scanned_at: str
    row_count: int
    anomaly_count: int
    health_status: str  # "healthy" | "attention" | "critical"
    insights: list[ProactiveInsight] = field(default_factory=list)


@dataclass
class WatchRule:
    id: str
    dataset_id: str
    name: str
    interval_seconds: int
    min_severity: str = "medium"  # "low" | "medium" | "high"
    readiness_threshold: float = 80.0
    enabled: bool = True
    webhook_url: str | None = None
    last_run_at: str | None = None
    last_status: str | None = None


@dataclass
class MonitorAlert:
    id: str
    watch_id: str
    dataset_id: str
    severity: str
    title: str
    message: str
    triggered_at: str
    acknowledged: bool = False


_STATE_FILE = BACKEND_DIR / "tmp" / "monitor_state.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def scan_dataset(
    dataset_path: str | Path,
    table_name: str | None = None,
) -> MonitorScanResult:
    """Continuously scan a dataset for statistical anomalies, trends, correlations, and skew."""
    path = Path(dataset_path).resolve()
    df = _load_dataframe(path, table_name=table_name)
    now = _now_iso()
    insights: list[ProactiveInsight] = []

    numeric_cols = list(df.select_dtypes(include=[np.number]).columns)

    # 1. Numeric Z-Score & IQR Anomalies
    for col in numeric_cols:
        series = df[col].dropna()
        if len(series) < 6:
            continue
        mean_val = float(series.mean())
        std_val = float(series.std(ddof=0))
        if std_val <= 0:
            continue
        z_scores = (series - mean_val) / std_val
        extreme_mask = z_scores.abs() >= 2.2
        extreme_count = int(extreme_mask.sum())
        if extreme_count > 0:
            max_z = float(z_scores.abs().max())
            peak_idx = z_scores.abs().idxmax()
            peak_val = float(series.loc[peak_idx])
            severity = "high" if max_z >= 3.0 else "medium"
            direction = "spike" if peak_val > mean_val else "drop"
            insights.append(
                ProactiveInsight(
                    id=f"anom_{col}_{uuid.uuid4().hex[:6]}",
                    dataset_id=path.name,
                    title=f"Statistical {direction} detected in '{col}'",
                    category="anomaly",
                    severity=severity,
                    explanation=(
                        f"{extreme_count} record(s) in '{col}' deviate significantly from the mean "
                        f"({mean_val:,.2f} ± {std_val:,.2f}). Peak value is {peak_val:,.2f} (z-score = {max_z:.2f}). "
                        f"This may indicate an exceptional transaction, seasonal surge, or data entry error."
                    ),
                    evidence={
                        "column": col,
                        "mean": round(mean_val, 3),
                        "std": round(std_val, 3),
                        "peak_value": round(peak_val, 3),
                        "max_z_score": round(max_z, 2),
                        "anomalous_records": extreme_count,
                    },
                    recommended_query=f"Identify the anomalous records and outliers in {col} and explain what drives them",
                    detected_at=now,
                )
            )

    # 2. Strong Cross-Metric Correlations (Pattern Discovery)
    if len(numeric_cols) >= 2 and len(df) >= 6:
        corr_matrix = df[numeric_cols].corr(numeric_only=True)
        seen_pairs: set[tuple[str, str]] = set()
        for i, c1 in enumerate(numeric_cols):
            for c2 in numeric_cols[i + 1 :]:
                if (c1, c2) in seen_pairs:
                    continue
                seen_pairs.add((c1, c2))
                r = corr_matrix.loc[c1, c2]
                if pd.isna(r):
                    continue
                r_val = float(r)
                if abs(r_val) >= 0.72:
                    rel = "positive" if r_val > 0 else "negative"
                    insights.append(
                        ProactiveInsight(
                            id=f"corr_{c1}_{c2}_{uuid.uuid4().hex[:6]}",
                            dataset_id=path.name,
                            title=f"Strong {rel} relationship: '{c1}' vs '{c2}'",
                            category="correlation",
                            severity="medium" if abs(r_val) >= 0.85 else "low",
                            explanation=(
                                f"'{c1}' and '{c2}' exhibit a strong {rel} linear correlation (r = {r_val:.3f}). "
                                f"Changes in '{c1}' closely track movements in '{c2}', making it a high-leverage driver for forecasting."
                            ),
                            evidence={
                                "metric_x": c1,
                                "metric_y": c2,
                                "pearson_r": round(r_val, 4),
                            },
                            recommended_query=f"Perform correlation and regression analysis between {c1} and {c2}",
                            detected_at=now,
                        )
                    )

    # 3. Time-Series Trend / Momentum Shift
    date_cols = [
        c
        for c in df.columns
        if any(k in str(c).lower() for k in ("date", "time", "month", "day", "created"))
    ]
    if date_cols and numeric_cols:
        dcol = date_cols[0]
        target_metric = next(
            (c for c in numeric_cols if any(k in c.lower() for k in ("revenue", "sales", "amount", "profit", "total"))),
            numeric_cols[0],
        )
        parsed_dt = pd.to_datetime(df[dcol], errors="coerce")
        valid_mask = parsed_dt.notna() & df[target_metric].notna()
        if valid_mask.sum() >= 6:
            ts_df = pd.DataFrame({"dt": parsed_dt[valid_mask], "val": df.loc[valid_mask, target_metric]})
            ts_df = ts_df.sort_values("dt")
            mid = len(ts_df) // 2
            first_half = float(ts_df["val"].iloc[:mid].mean())
            second_half = float(ts_df["val"].iloc[mid:].mean())
            if first_half != 0:
                pct_change = ((second_half - first_half) / abs(first_half)) * 100
                if abs(pct_change) >= 12.0:
                    trend_dir = "upward" if pct_change > 0 else "downward"
                    insights.append(
                        ProactiveInsight(
                            id=f"trend_{target_metric}_{uuid.uuid4().hex[:6]}",
                            dataset_id=path.name,
                            title=f"{abs(pct_change):.1f}% {trend_dir} shift in '{target_metric}'",
                            category="trend",
                            severity="high" if abs(pct_change) >= 25 else "medium",
                            explanation=(
                                f"Comparing the second half of the timeline against the first half over '{dcol}', "
                                f"average '{target_metric}' shifted by {pct_change:+.1f}% (from {first_half:,.2f} to {second_half:,.2f})."
                            ),
                            evidence={
                                "date_column": dcol,
                                "metric": target_metric,
                                "first_half_avg": round(first_half, 2),
                                "second_half_avg": round(second_half, 2),
                                "pct_change": round(pct_change, 2),
                            },
                            recommended_query=f"Analyze the time-series trend of {target_metric} over {dcol} and highlight inflection points",
                            detected_at=now,
                        )
                    )

    # 4. Categorical Concentration Risk
    cat_cols = [
        c
        for c in df.select_dtypes(include=["object", "string", "category"]).columns
        if 2 <= df[c].nunique(dropna=True) <= 20
    ]
    for col in cat_cols[:4]:
        counts = df[col].value_counts(normalize=True)
        if not counts.empty:
            top_cat = str(counts.index[0])
            top_share = float(counts.iloc[0]) * 100
            if top_share >= 42.0:
                insights.append(
                    ProactiveInsight(
                        id=f"conc_{col}_{uuid.uuid4().hex[:6]}",
                        dataset_id=path.name,
                        title=f"Concentration pattern in '{col}': '{top_cat}' ({top_share:.1f}%)",
                        category="concentration",
                        severity="medium" if top_share >= 60.0 else "low",
                        explanation=(
                            f"Category '{top_cat}' accounts for {top_share:.1f}% of all records in '{col}'. "
                            f"High concentration creates segment dependency and should be monitored across sub-metrics."
                        ),
                        evidence={
                            "column": col,
                            "dominant_value": top_cat,
                            "share_pct": round(top_share, 2),
                        },
                        recommended_query=f"Break down key numeric metrics by {col} to evaluate segment concentration",
                        detected_at=now,
                    )
                )

    # 5. Missingness Spike Check
    for col in df.columns:
        null_pct = float(df[col].isna().mean()) * 100
        if null_pct >= 10.0:
            insights.append(
                ProactiveInsight(
                    id=f"qual_{col}_{uuid.uuid4().hex[:6]}",
                    dataset_id=path.name,
                    title=f"High missingness in '{col}' ({null_pct:.1f}%)",
                    category="quality",
                    severity="high" if null_pct >= 30.0 else "medium",
                    explanation=(
                        f"Column '{col}' is missing {null_pct:.1f}% of values, which may distort aggregations or predictive models."
                    ),
                    evidence={"column": col, "null_pct": round(null_pct, 2)},
                    recommended_query=f"Inspect data completeness and impact of missing values in {col}",
                    detected_at=now,
                )
            )

    high_count = sum(1 for i in insights if i.severity == "high")
    med_count = sum(1 for i in insights if i.severity == "medium")
    health_status = "critical" if high_count >= 2 else ("attention" if (high_count == 1 or med_count >= 2) else "healthy")

    return MonitorScanResult(
        dataset_id=path.name,
        scanned_at=now,
        row_count=len(df),
        anomaly_count=len(insights),
        health_status=health_status,
        insights=insights,
    )


class MonitorStore:
    """Persists WatchRules and MonitorAlerts on disk for continuous monitoring."""

    def __init__(self, state_file: Path = _STATE_FILE) -> None:
        self._file = state_file
        self.watches: dict[str, WatchRule] = {}
        self.alerts: list[MonitorAlert] = []
        self._load()

    def _load(self) -> None:
        if not self._file.exists():
            return
        try:
            raw = json.loads(self._file.read_text(encoding="utf-8"))
            for w in raw.get("watches", []):
                rule = WatchRule(**w)
                self.watches[rule.id] = rule
            self.alerts = [MonitorAlert(**a) for a in raw.get("alerts", [])]
        except Exception:
            pass

    def _save(self) -> None:
        self._file.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "watches": [asdict(w) for w in self.watches.values()],
            "alerts": [asdict(a) for a in self.alerts[-100:]],
        }
        self._file.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def add_watch(
        self,
        dataset_id: str,
        name: str,
        interval_seconds: int = 300,
        min_severity: str = "medium",
        readiness_threshold: float = 80.0,
        webhook_url: str | None = None,
    ) -> WatchRule:
        rule = WatchRule(
            id=f"watch_{uuid.uuid4().hex[:8]}",
            dataset_id=dataset_id,
            name=name,
            interval_seconds=max(15, interval_seconds),
            min_severity=min_severity,
            readiness_threshold=readiness_threshold,
            webhook_url=webhook_url,
        )
        self.watches[rule.id] = rule
        self._save()
        return rule

    def delete_watch(self, watch_id: str) -> bool:
        if watch_id in self.watches:
            del self.watches[watch_id]
            self._save()
            return True
        return False

    def toggle_watch(self, watch_id: str, enabled: bool) -> WatchRule | None:
        rule = self.watches.get(watch_id)
        if not rule:
            return None
        rule.enabled = enabled
        self._save()
        return rule

    def record_alert(self, alert: MonitorAlert) -> None:
        self.alerts.insert(0, alert)
        self.alerts = self.alerts[:100]
        self._save()

    def acknowledge_alert(self, alert_id: str) -> bool:
        for a in self.alerts:
            if a.id == alert_id:
                a.acknowledged = True
                self._save()
                return True
        return False

    def mark_watch_run(self, watch_id: str, status: str) -> None:
        if watch_id in self.watches:
            self.watches[watch_id].last_run_at = _now_iso()
            self.watches[watch_id].last_status = status
            self._save()


monitor_store = MonitorStore()
