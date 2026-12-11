"""Workflow Integrations, Outbound Webhooks, Auto-Pilot Insights & Watch Scheduler."""

from __future__ import annotations

import asyncio
import json
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from app.config import BACKEND_DIR
from app.core.monitor import MonitorAlert, WatchRule, monitor_store, scan_dataset
from app.core.profiler import profile_dataset
from app.core.readiness import assess_data_readiness

_WORKFLOW_STATE = BACKEND_DIR / "tmp" / "workflow_state.json"
_SEVERITY_RANK = {"low": 1, "medium": 2, "high": 3}


@dataclass
class WorkflowIntegration:
    id: str
    name: str
    channel: str  # "webhook" | "slack" | "teams" | "discord"
    target_url: str
    trigger_on: list[str] = field(default_factory=lambda: ["anomaly_detected", "readiness_low", "insight_approved"])
    enabled: bool = True
    created_at: str = ""


@dataclass
class WorkflowDelivery:
    id: str
    integration_id: str
    integration_name: str
    event_type: str
    status_code: int | None
    success: bool
    detail: str
    dispatched_at: str


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class WorkflowStore:
    def __init__(self, state_file: Path = _WORKFLOW_STATE) -> None:
        self._file = state_file
        self.integrations: dict[str, WorkflowIntegration] = {}
        self.deliveries: list[WorkflowDelivery] = []
        self._load()

    def _load(self) -> None:
        if not self._file.exists():
            return
        try:
            raw = json.loads(self._file.read_text(encoding="utf-8"))
            for item in raw.get("integrations", []):
                w = WorkflowIntegration(**item)
                self.integrations[w.id] = w
            self.deliveries = [WorkflowDelivery(**d) for d in raw.get("deliveries", [])]
        except Exception:
            pass

    def _save(self) -> None:
        self._file.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "integrations": [asdict(w) for w in self.integrations.values()],
            "deliveries": [asdict(d) for d in self.deliveries[:100]],
        }
        self._file.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def add_integration(
        self,
        name: str,
        channel: str,
        target_url: str,
        trigger_on: list[str] | None = None,
    ) -> WorkflowIntegration:
        item = WorkflowIntegration(
            id=f"wf_{uuid.uuid4().hex[:8]}",
            name=name,
            channel=channel,
            target_url=target_url,
            trigger_on=trigger_on or ["anomaly_detected", "readiness_low", "insight_approved"],
            created_at=_now_iso(),
        )
        self.integrations[item.id] = item
        self._save()
        return item

    def delete_integration(self, wf_id: str) -> bool:
        if wf_id in self.integrations:
            del self.integrations[wf_id]
            self._save()
            return True
        return False

    def record_delivery(self, delivery: WorkflowDelivery) -> None:
        self.deliveries.insert(0, delivery)
        self.deliveries = self.deliveries[:100]
        self._save()


workflow_store = WorkflowStore()


def _format_channel_payload(channel: str, event_type: str, title: str, body: dict[str, Any]) -> dict[str, Any]:
    summary_text = f"[ADA • {event_type.upper()}] {title}\n{json.dumps(body, default=str)[:900]}"
    if channel == "slack":
        return {"text": summary_text}
    if channel == "discord":
        return {"content": summary_text}
    if channel == "teams":
        return {"title": f"ADA: {title}", "text": summary_text}
    return {
        "source": "autonomous-data-analyst",
        "event_type": event_type,
        "title": title,
        "timestamp": _now_iso(),
        "payload": body,
    }


async def dispatch_workflow_event(
    event_type: str,
    title: str,
    payload: dict[str, Any],
    only_integration_id: str | None = None,
) -> list[WorkflowDelivery]:
    """Dispatch an event to matching enabled workflow integrations."""
    results: list[WorkflowDelivery] = []
    targets = [
        wf
        for wf in workflow_store.integrations.values()
        if wf.enabled
        and (only_integration_id is None or wf.id == only_integration_id)
        and (only_integration_id is not None or event_type in wf.trigger_on)
    ]

    async with httpx.AsyncClient(timeout=8.0) as client:
        for wf in targets:
            body = _format_channel_payload(wf.channel, event_type, title, payload)
            try:
                resp = await client.post(wf.target_url, json=body)
                delivery = WorkflowDelivery(
                    id=f"del_{uuid.uuid4().hex[:8]}",
                    integration_id=wf.id,
                    integration_name=wf.name,
                    event_type=event_type,
                    status_code=resp.status_code,
                    success=200 <= resp.status_code < 300,
                    detail=f"HTTP {resp.status_code}",
                    dispatched_at=_now_iso(),
                )
            except Exception as exc:
                delivery = WorkflowDelivery(
                    id=f"del_{uuid.uuid4().hex[:8]}",
                    integration_id=wf.id,
                    integration_name=wf.name,
                    event_type=event_type,
                    status_code=None,
                    success=False,
                    detail=str(exc)[:200],
                    dispatched_at=_now_iso(),
                )
            workflow_store.record_delivery(delivery)
            results.append(delivery)

    return results


async def run_watch_once(rule: WatchRule, dataset_path: Path) -> list[MonitorAlert]:
    """Execute one monitoring watch pass and dispatch alerts/webhooks if thresholds breach."""
    new_alerts: list[MonitorAlert] = []
    scan = scan_dataset(dataset_path)
    readiness = assess_data_readiness(dataset_path)

    min_rank = _SEVERITY_RANK.get(rule.min_severity, 2)
    for ins in scan.insights:
        if _SEVERITY_RANK.get(ins.severity, 1) >= min_rank:
            alert = MonitorAlert(
                id=f"alt_{uuid.uuid4().hex[:8]}",
                watch_id=rule.id,
                dataset_id=rule.dataset_id,
                severity=ins.severity,
                title=ins.title,
                message=ins.explanation,
                triggered_at=_now_iso(),
            )
            monitor_store.record_alert(alert)
            new_alerts.append(alert)

    if readiness.overall_score < rule.readiness_threshold:
        alert = MonitorAlert(
            id=f"alt_{uuid.uuid4().hex[:8]}",
            watch_id=rule.id,
            dataset_id=rule.dataset_id,
            severity="high",
            title=f"Data Readiness dropped below {rule.readiness_threshold}% ({readiness.overall_score}%)",
            message="; ".join(readiness.recommendations),
            triggered_at=_now_iso(),
        )
        monitor_store.record_alert(alert)
        new_alerts.append(alert)

    monitor_store.mark_watch_run(rule.id, f"{len(new_alerts)} alert(s)")

    if new_alerts:
        if rule.webhook_url:
            async with httpx.AsyncClient(timeout=8.0) as client:
                try:
                    await client.post(
                        rule.webhook_url,
                        json={
                            "source": "ada-watch",
                            "watch_name": rule.name,
                            "dataset_id": rule.dataset_id,
                            "alerts": [asdict(a) for a in new_alerts],
                        },
                    )
                except Exception:
                    pass
        await dispatch_workflow_event(
            event_type="anomaly_detected",
            title=f"Watch '{rule.name}' detected {len(new_alerts)} alert(s) on {rule.dataset_id}",
            payload={"watch_id": rule.id, "alerts": [asdict(a) for a in new_alerts[:5]]},
        )

    return new_alerts


async def watch_scheduler_loop(data_dirs: list[Path]) -> None:
    """Background loop checking enabled watch rules at their configured intervals."""
    last_checked: dict[str, float] = {}
    while True:
        try:
            now_ts = asyncio.get_running_loop().time()
            for rule in list(monitor_store.watches.values()):
                if not rule.enabled:
                    continue
                prev = last_checked.get(rule.id, 0.0)
                if now_ts - prev < rule.interval_seconds:
                    continue
                last_checked[rule.id] = now_ts
                dataset_path = None
                for folder in data_dirs:
                    candidate = folder / rule.dataset_id
                    if candidate.exists():
                        dataset_path = candidate
                        break
                if dataset_path is not None:
                    await run_watch_once(rule, dataset_path)
        except asyncio.CancelledError:
            break
        except Exception:
            pass
        await asyncio.sleep(5)


def generate_auto_insights(dataset_path: Path, table_name: str | None = None) -> dict[str, Any]:
    """Generate automated executive findings & recommended queries with minimal human input."""
    profile = profile_dataset(dataset_path, table_name=table_name)
    readiness = assess_data_readiness(dataset_path, table_name=table_name)
    scan = scan_dataset(dataset_path, table_name=table_name)

    numeric_cols = [c for c in profile.columns if c.mean_val is not None]
    suggested_queries: list[str] = []
    if len(numeric_cols) >= 2:
        suggested_queries.append(
            f"Analyze correlation and key drivers between {numeric_cols[0].name} and {numeric_cols[1].name}"
        )
    if numeric_cols:
        suggested_queries.append(
            f"Compare distribution, summary stats, and top segments for {numeric_cols[0].name}"
        )
    for ins in scan.insights[:2]:
        if ins.recommended_query and ins.recommended_query not in suggested_queries:
            suggested_queries.append(ins.recommended_query)

    return {
        "dataset_id": profile.file_name,
        "generated_at": _now_iso(),
        "oversight_status": "pending_review",
        "readiness_score": readiness.overall_score,
        "readiness_grade": readiness.grade,
        "health_status": scan.health_status,
        "proactive_insights": [asdict(i) for i in scan.insights],
        "suggested_deep_dives": suggested_queries[:4],
    }
