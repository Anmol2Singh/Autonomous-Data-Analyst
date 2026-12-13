"""FastAPI v1 endpoints: Analysis SSE, Readiness, AI Monitoring, Workflows & PDF Export."""

from __future__ import annotations

import json
import re
from dataclasses import asdict
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from sse_starlette.sse import EventSourceResponse

from app.agents.insights_engine import generate_two_stage_dashboard
from app.agents.llm_client import llm_client
from app.agents.orchestrator import run_analysis_pipeline
from app.api.v1.schemas import (
    AnalyzeRequest,
    ColumnProfileSchema,
    CreateWatchRequest,
    CreateWorkflowRequest,
    DatasetListItem,
    DatasetProfileResponse,
    DispatchWorkflowRequest,
    ExportPdfRequest,
    HealthResponse,
)
from app.config import BACKEND_DIR, settings
from app.core.analytics_studio import (
    dashboard_store,
    execute_notebook_cell,
    execute_readonly_sql_query,
    project_store,
    run_predictive_pipeline,
    run_statistical_analysis,
    semantic_store,
)
from app.core.graphrag import knowledge_graph
from app.core.ingestion import SUPPORTED_FILE_EXTENSIONS, dataset_catalog, load_dataframe
from app.core.lineage import get_run_record, list_runs, replay_run_deterministically, trace_chart_element_to_records
from app.core.model_verifier import verify_model_artifact
from app.core.monitor import monitor_store, scan_dataset
from app.core.profiler import profile_dataset
from app.core.readiness import assess_data_readiness, auto_prepare_dataset
from app.core.report_generator import generate_pdf_report
from app.core.research_lab import PAPER_FIGURE_4_REFERENCE, get_latest_benchmark, run_loop_engineering_benchmark
from app.core.sandbox import is_docker_available
from app.core.security_audit import get_five_tier_posture, security_ledger
from app.core.sql_guard import validate_readonly_sql
from app.reports.artifact_manager import artifact_manager
from app.reports.contracts import ReportExportConfig, ReportJobRecord, ReportPreviewResponse
from app.reports.snapshot_builder import preview_report
from app.core.workflows import (
    dispatch_workflow_event,
    generate_auto_insights,
    run_watch_once,
    workflow_store,
)

router = APIRouter(prefix="/api/v1", tags=["v1"])

DATA_DIR = BACKEND_DIR / "data"
UPLOADS_DIR = BACKEND_DIR / "uploads"
ALLOWED_EXTENSIONS = SUPPORTED_FILE_EXTENSIONS


def _ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def _safe_filename(name: str) -> str:
    clean = Path(name).name
    return re.sub(r"[^A-Za-z0-9._-]", "_", clean)


def _resolve_dataset_path(dataset_id: str) -> Path:
    _ensure_dirs()
    safe_id = _safe_filename(dataset_id)
    for folder in (UPLOADS_DIR, DATA_DIR):
        candidate = folder / safe_id
        if candidate.exists() and candidate.is_file():
            return candidate
    raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    docker_ok = is_docker_available()
    effective_mode = (
        "docker"
        if (settings.sandbox_mode == "docker" or (settings.sandbox_mode == "auto" and docker_ok))
        else "local"
    )
    return HealthResponse(
        status="ok",
        sandbox_mode=effective_mode,
        docker_available=docker_ok,
        fast_model=settings.fast_model,
        reasoning_model=settings.reasoning_model,
    )


@router.get("/datasets", response_model=list[DatasetListItem])
async def list_datasets() -> list[DatasetListItem]:
    _ensure_dirs()
    items: list[DatasetListItem] = []
    for folder, is_sample in ((DATA_DIR, True), (UPLOADS_DIR, False)):
        for f in sorted(folder.iterdir()):
            if f.is_file() and f.suffix.lower() in ALLOWED_EXTENSIONS:
                items.append(
                    DatasetListItem(
                        dataset_id=f.name,
                        file_name=f.name,
                        file_format=f.suffix.lstrip(".").lower(),
                        size_bytes=f.stat().st_size,
                        is_sample=is_sample,
                    )
                )
    return items


@router.post("/datasets/upload", response_model=DatasetProfileResponse)
async def upload_dataset(file: UploadFile = File(...)) -> DatasetProfileResponse:
    _ensure_dirs()
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")

    safe_name = _safe_filename(file.filename)
    suffix = Path(safe_name).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{suffix}'. Supported: CSV, Parquet, SQLite.",
        )

    dest = UPLOADS_DIR / safe_name
    content = await file.read()
    dest.write_bytes(content)

    try:
        profile = profile_dataset(dest)
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Failed to profile dataset: {exc}")

    return DatasetProfileResponse(
        dataset_id=safe_name,
        file_name=profile.file_name,
        file_format=profile.file_format,
        row_count=profile.row_count,
        column_count=profile.column_count,
        table_name=profile.table_name,
        available_tables=profile.available_tables,
        columns=[
            ColumnProfileSchema(
                name=c.name,
                dtype=c.dtype,
                null_pct=c.null_pct,
                distinct_count=c.distinct_count,
                min_val=c.min_val,
                max_val=c.max_val,
                mean_val=c.mean_val,
                std_val=c.std_val,
            )
            for c in profile.columns
        ],
        profile_time_ms=profile.profile_time_ms,
    )


@router.get("/datasets/{dataset_id}/profile", response_model=DatasetProfileResponse)
async def get_dataset_profile(
    dataset_id: str, table_name: str | None = None
) -> DatasetProfileResponse:
    path = _resolve_dataset_path(dataset_id)
    try:
        profile = profile_dataset(path, table_name=table_name)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Profiling failed: {exc}")

    return DatasetProfileResponse(
        dataset_id=path.name,
        file_name=profile.file_name,
        file_format=profile.file_format,
        row_count=profile.row_count,
        column_count=profile.column_count,
        table_name=profile.table_name,
        available_tables=profile.available_tables,
        columns=[
            ColumnProfileSchema(
                name=c.name,
                dtype=c.dtype,
                null_pct=c.null_pct,
                distinct_count=c.distinct_count,
                min_val=c.min_val,
                max_val=c.max_val,
                mean_val=c.mean_val,
                std_val=c.std_val,
            )
            for c in profile.columns
        ],
        profile_time_ms=profile.profile_time_ms,
    )


# --- Automated Data Readiness ---

@router.get("/datasets/{dataset_id}/readiness")
async def get_dataset_readiness(dataset_id: str, table_name: str | None = None) -> dict[str, Any]:
    path = _resolve_dataset_path(dataset_id)
    report = assess_data_readiness(path, table_name=table_name)
    return asdict(report)


@router.post("/datasets/{dataset_id}/prepare")
async def prepare_dataset(dataset_id: str, table_name: str | None = None) -> dict[str, Any]:
    path = _resolve_dataset_path(dataset_id)
    _ensure_dirs()
    result = auto_prepare_dataset(path, output_dir=UPLOADS_DIR, table_name=table_name)
    return asdict(result)


# --- AI-Driven Monitoring & Context-Aware Insights ---

@router.get("/datasets/{dataset_id}/monitor")
async def scan_dataset_monitor(dataset_id: str, table_name: str | None = None) -> dict[str, Any]:
    path = _resolve_dataset_path(dataset_id)
    result = scan_dataset(path, table_name=table_name)
    return asdict(result)


@router.get("/datasets/{dataset_id}/auto-insights")
async def get_auto_insights(dataset_id: str, table_name: str | None = None) -> dict[str, Any]:
    path = _resolve_dataset_path(dataset_id)
    return generate_auto_insights(path, table_name=table_name)


@router.get("/monitor/watches")
async def list_watches() -> list[dict[str, Any]]:
    return [asdict(w) for w in monitor_store.watches.values()]


@router.post("/monitor/watches")
async def create_watch(req: CreateWatchRequest) -> dict[str, Any]:
    _resolve_dataset_path(req.dataset_id)
    rule = monitor_store.add_watch(
        dataset_id=req.dataset_id,
        name=req.name,
        interval_seconds=req.interval_seconds,
        min_severity=req.min_severity,
        readiness_threshold=req.readiness_threshold,
        webhook_url=req.webhook_url,
    )
    return asdict(rule)


@router.delete("/monitor/watches/{watch_id}")
async def delete_watch(watch_id: str) -> dict[str, bool]:
    if not monitor_store.delete_watch(watch_id):
        raise HTTPException(status_code=404, detail="Watch rule not found.")
    return {"deleted": True}


@router.post("/monitor/watches/{watch_id}/run")
async def trigger_watch_now(watch_id: str) -> dict[str, Any]:
    rule = monitor_store.watches.get(watch_id)
    if not rule:
        raise HTTPException(status_code=404, detail="Watch rule not found.")
    path = _resolve_dataset_path(rule.dataset_id)
    alerts = await run_watch_once(rule, path)
    return {"watch_id": watch_id, "alerts_triggered": [asdict(a) for a in alerts]}


@router.get("/monitor/alerts")
async def list_alerts() -> list[dict[str, Any]]:
    return [asdict(a) for a in monitor_store.alerts]


@router.post("/monitor/alerts/{alert_id}/ack")
async def acknowledge_alert(alert_id: str) -> dict[str, bool]:
    if not monitor_store.acknowledge_alert(alert_id):
        raise HTTPException(status_code=404, detail="Alert not found.")
    return {"acknowledged": True}


# --- Workflow Integrations ---

@router.get("/workflows")
async def list_workflows() -> list[dict[str, Any]]:
    return [asdict(w) for w in workflow_store.integrations.values()]


@router.post("/workflows")
async def create_workflow(req: CreateWorkflowRequest) -> dict[str, Any]:
    item = workflow_store.add_integration(
        name=req.name,
        channel=req.channel,
        target_url=req.target_url,
        trigger_on=req.trigger_on,
    )
    return asdict(item)


@router.delete("/workflows/{wf_id}")
async def delete_workflow(wf_id: str) -> dict[str, bool]:
    if not workflow_store.delete_integration(wf_id):
        raise HTTPException(status_code=404, detail="Workflow integration not found.")
    return {"deleted": True}


@router.post("/workflows/{wf_id}/test")
async def test_workflow(wf_id: str) -> list[dict[str, Any]]:
    if wf_id not in workflow_store.integrations:
        raise HTTPException(status_code=404, detail="Workflow integration not found.")
    deliveries = await dispatch_workflow_event(
        event_type="test_ping",
        title="ADA Workflow Connection Test",
        payload={"status": "healthy", "message": "Real-time decision pipeline connected."},
        only_integration_id=wf_id,
    )
    return [asdict(d) for d in deliveries]


@router.post("/workflows/dispatch")
async def dispatch_workflow(req: DispatchWorkflowRequest) -> list[dict[str, Any]]:
    deliveries = await dispatch_workflow_event(
        event_type=req.event_type,
        title=req.title,
        payload=req.payload,
    )
    return [asdict(d) for d in deliveries]


@router.get("/workflows/deliveries")
async def list_deliveries() -> list[dict[str, Any]]:
    return [asdict(d) for d in workflow_store.deliveries]


# --- PDF Report Export ---

@router.post("/reports/export")
async def export_pdf_report(req: ExportPdfRequest) -> Response:
    pdf_bytes = generate_pdf_report(
        dataset_id=req.dataset_id,
        query=req.query,
        brief=req.brief,
        provenance=req.provenance,
        chart=req.chart,
        readiness=req.readiness,
        anomalies=req.anomalies,
        oversight_status=req.oversight_status,
        reviewer_note=req.reviewer_note,
    )
    safe_stem = Path(_safe_filename(req.dataset_id)).stem
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="ADA_Report_{safe_stem}.pdf"'
        },
    )


# --- Enterprise Multi-Format Report Export System (PDF, XLSX, HTML, ZIP) ---

@router.post("/reports/preview", response_model=ReportPreviewResponse)
async def preview_enterprise_report(config: ReportExportConfig) -> ReportPreviewResponse:
    path = _resolve_dataset_path(config.dataset_id)
    return preview_report(path, config)


@router.post("/reports", response_model=ReportJobRecord)
async def create_enterprise_report(config: ReportExportConfig) -> ReportJobRecord:
    path = _resolve_dataset_path(config.dataset_id)
    return artifact_manager.create_and_render(path, config)


@router.get("/reports", response_model=list[ReportJobRecord])
async def list_enterprise_reports() -> list[ReportJobRecord]:
    return artifact_manager.list_jobs()


@router.get("/reports/{report_id}", response_model=ReportJobRecord)
async def get_enterprise_report(report_id: str) -> ReportJobRecord:
    job = artifact_manager.get_job(report_id)
    if not job:
        raise HTTPException(status_code=404, detail="Report job not found.")
    return job


@router.get("/reports/{report_id}/download/{fmt}")
async def download_enterprise_report(report_id: str, fmt: str) -> FileResponse:
    res = artifact_manager.get_artifact_file(report_id, fmt.lower())
    if not res:
        raise HTTPException(status_code=404, detail=f"Artifact '{fmt}' not found for report '{report_id}'.")
    file_path, art = res
    media_map = {
        "pdf": "application/pdf",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "html": "text/html",
        "zip": "application/zip",
    }
    return FileResponse(
        path=file_path,
        media_type=media_map.get(fmt.lower(), "application/octet-stream"),
        filename=art.filename,
    )


@router.delete("/reports/{report_id}")
async def delete_enterprise_report(report_id: str) -> dict[str, bool]:
    if not artifact_manager.delete_job(report_id):
        raise HTTPException(status_code=404, detail="Report job not found.")
    return {"deleted": True}


# --- SSE Analysis Pipeline ---

@router.post("/analyze/stream")
async def analyze_stream(request: AnalyzeRequest) -> EventSourceResponse:
    dataset_path = _resolve_dataset_path(request.dataset_id)
    all_paths = [
        f
        for folder in (DATA_DIR, UPLOADS_DIR)
        for f in folder.iterdir()
        if f.is_file() and f.suffix.lower() in ALLOWED_EXTENSIONS
    ]

    async def event_generator():
        async for event in run_analysis_pipeline(
            query=request.query,
            dataset_path=dataset_path,
            table_name=request.table_name,
            all_dataset_paths=all_paths,
        ):
            payload = {
                "stage": event.stage,
                "status": event.status,
                "message": event.message,
                "data": event.data,
                "timestamp_ms": event.timestamp_ms,
            }
            yield {
                "event": event.stage,
                "data": json.dumps(payload, default=str),
            }

    return EventSourceResponse(event_generator())


# --- Research-Aligned Enterprise Endpoints (Phases 1-11) ---

@router.get("/llm/status")
async def get_llm_status() -> dict[str, Any]:
    return {
        **llm_client.get_provider_status(),
        "model_verification": verify_model_artifact(None),
    }


@router.get("/llm/models")
async def list_available_llm_models() -> dict[str, Any]:
    result = await llm_client.validate_and_fetch_models()
    return {
        **result,
        "status": llm_client.get_provider_status(),
    }


@router.post("/llm/validate-key")
async def validate_and_configure_llm_key(payload: dict[str, Any]) -> dict[str, Any]:
    api_key = str(payload.get("api_key", "")).strip()
    base_url = str(payload.get("base_url") or settings.llm_base_url).strip()
    provider_name = str(payload.get("provider_name") or settings.llm_provider_name).strip()
    persist = bool(payload.get("persist", True))

    result = await llm_client.validate_and_fetch_models(api_key=api_key, base_url=base_url)
    if result.get("valid") and persist:
        settings.llm_api_key = api_key
        settings.llm_base_url = base_url
        settings.llm_provider_name = provider_name
        models: list[str] = result.get("models", [])
        if models:
            if settings.fast_model not in models:
                settings.fast_model = next((m for m in models if "lite" in m.lower() or "flash" in m.lower()), models[0])
            if settings.reasoning_model not in models:
                settings.reasoning_model = next((m for m in models if "flash" in m.lower() or "pro" in m.lower()), models[0])
        security_ledger.record("Layer 2 — Permission & Access Control", "llm_key_updated", "allowed", f"Provider {provider_name} configured ({len(models)} models).")
    elif not result.get("valid"):
        security_ledger.record("Layer 2 — Permission & Access Control", "llm_key_validation_failed", "blocked", str(result.get("error", "Invalid API key")))

    return {
        **result,
        "status": llm_client.get_provider_status(),
    }


@router.post("/llm/select-model")
async def select_llm_models(payload: dict[str, Any]) -> dict[str, Any]:
    fast_model = str(payload.get("fast_model", "")).strip()
    reasoning_model = str(payload.get("reasoning_model", "")).strip()
    if not fast_model and not reasoning_model:
        raise HTTPException(status_code=400, detail="Provide fast_model or reasoning_model.")
    if fast_model:
        settings.fast_model = fast_model
    if reasoning_model:
        settings.reasoning_model = reasoning_model
    security_ledger.record("Layer 2 — Permission & Access Control", "llm_model_selected", "allowed", f"fast={settings.fast_model}, reasoning={settings.reasoning_model}")
    return llm_client.get_provider_status()


@router.get("/datasets/catalog")
async def get_datasets_catalog() -> list[dict[str, Any]]:
    _ensure_dirs()
    entries = []
    for folder, src_type in ((DATA_DIR, "sample"), (UPLOADS_DIR, "upload")):
        for f in sorted(folder.iterdir()):
            if f.is_file() and f.suffix.lower() in ALLOWED_EXTENSIONS:
                if f.name not in dataset_catalog.entries:
                    dataset_catalog.upsert_from_path(f, source_type=src_type)
                entries.append(asdict(dataset_catalog.entries[f.name]))
    return entries


@router.get("/datasets/{dataset_id}/preview")
async def preview_dataset_rows(dataset_id: str, table_name: str | None = None, limit: int = 40) -> dict[str, Any]:
    path = _resolve_dataset_path(dataset_id)
    df = load_dataframe(path, table_name=table_name)
    return {
        "dataset_id": dataset_id,
        "total_rows": len(df),
        "columns": [str(c) for c in df.columns],
        "rows": df.head(min(limit, 100)).fillna("").to_dict(orient="records"),
    }


@router.patch("/datasets/{dataset_id}/domain")
async def override_dataset_domain(dataset_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    _resolve_dataset_path(dataset_id)
    updated = dataset_catalog.set_domain_override(dataset_id, payload.get("domain"))
    if not updated:
        raise HTTPException(status_code=404, detail="Catalog entry not found.")
    return asdict(updated)


@router.delete("/datasets/{dataset_id}")
async def delete_dataset(dataset_id: str) -> dict[str, bool]:
    safe_id = _safe_filename(dataset_id)
    deleted = False
    for folder in (UPLOADS_DIR, DATA_DIR):
        target = folder / safe_id
        if target.exists() and target.is_file():
            target.unlink(missing_ok=True)
            deleted = True
    if not deleted:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    dataset_catalog.remove(safe_id)
    security_ledger.record("Layer 2 — Permission & Access Control", "dataset_deleted", "allowed", f"Deleted dataset {safe_id}")
    return {"deleted": True}


@router.post("/datasets/{dataset_id}/dashboard")
async def build_auto_dashboard(dataset_id: str, table_name: str | None = None) -> dict[str, Any]:
    path = _resolve_dataset_path(dataset_id)
    return generate_two_stage_dashboard(path, table_name=table_name)


@router.get("/graphrag")
async def get_knowledge_graph(dataset_id: str | None = None) -> dict[str, Any]:
    _ensure_dirs()
    paths = [
        f
        for folder in (DATA_DIR, UPLOADS_DIR)
        for f in folder.iterdir()
        if f.is_file() and f.suffix.lower() in ALLOWED_EXTENSIONS
    ]
    if dataset_id:
        paths = [_resolve_dataset_path(dataset_id)]
    knowledge_graph.build_from_paths(paths)
    return knowledge_graph.export_graph_json()


@router.post("/graphrag/query")
async def query_knowledge_graph(payload: dict[str, Any]) -> dict[str, Any]:
    dataset_id = str(payload.get("dataset_id", ""))
    query_text = str(payload.get("query", ""))
    path = _resolve_dataset_path(dataset_id)
    all_paths = [
        f
        for folder in (DATA_DIR, UPLOADS_DIR)
        for f in folder.iterdir()
        if f.is_file() and f.suffix.lower() in ALLOWED_EXTENSIONS
    ]
    knowledge_graph.build_from_paths(all_paths if all_paths else [path])
    ctx, highlighted = knowledge_graph.retrieve_isolated_context(query_text, dataset_id)
    return {
        "isolated_context": ctx.model_dump(),
        "highlighted_nodes": highlighted,
        "graph": knowledge_graph.export_graph_json(highlight_nodes=highlighted),
    }


@router.post("/security/validate-sql")
async def validate_sql_endpoint(payload: dict[str, Any]) -> dict[str, Any]:
    sql = str(payload.get("sql", ""))
    dialect = str(payload.get("dialect", "duckdb"))
    res = validate_readonly_sql(sql, dialect=dialect)
    return {
        "valid": res.valid,
        "violations": res.violations,
        "referenced_tables": res.referenced_tables,
    }


@router.get("/security/posture")
async def get_security_posture() -> dict[str, Any]:
    return {
        **get_five_tier_posture(),
        "model_verification": verify_model_artifact(None),
        "ledger_chain": security_ledger.verify_chain(),
        "recent_events": security_ledger.list_events(limit=40),
    }


@router.post("/security/human-review")
async def record_human_review(payload: dict[str, Any]) -> dict[str, Any]:
    decision = str(payload.get("decision", "approved"))
    run_id = payload.get("run_id")
    note = str(payload.get("note", ""))
    actor = str(payload.get("actor", "reviewer"))
    ev = security_ledger.record(
        layer="L5_HUMAN",
        action="human_oversight_review",
        outcome=decision,
        detail=f"Reviewer={actor} | Note={note or 'No comment'}",
        run_id=run_id,
        actor=actor,
    )
    return asdict(ev)


@router.post("/lineage/trace")
async def trace_lineage(payload: dict[str, Any]) -> dict[str, Any]:
    dataset_id = str(payload.get("dataset_id", ""))
    path = _resolve_dataset_path(dataset_id)
    return trace_chart_element_to_records(
        path,
        x_value=payload.get("x_value"),
        y_value=payload.get("y_value"),
        chart=payload.get("chart"),
        table_name=payload.get("table_name"),
    )


@router.get("/runs")
async def list_execution_runs() -> list[dict[str, Any]]:
    return list_runs()


@router.get("/runs/{run_id}")
async def get_execution_run(run_id: str) -> dict[str, Any]:
    rec = get_run_record(run_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Run record not found.")
    return rec


@router.post("/runs/{run_id}/replay")
async def replay_execution_run(run_id: str) -> dict[str, Any]:
    rec = get_run_record(run_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Run record not found.")
    path = _resolve_dataset_path(rec["dataset_id"])
    return replay_run_deterministically(run_id, path)


@router.get("/research/benchmarks")
async def get_research_benchmarks() -> dict[str, Any]:
    return {
        "latest_measured": get_latest_benchmark(),
        "paper_reference_figure_4": PAPER_FIGURE_4_REFERENCE,
    }


@router.post("/research/benchmarks/run")
async def trigger_research_benchmark() -> dict[str, Any]:
    return run_loop_engineering_benchmark()


# --- ADA 2.0 Analytical Workspace Endpoints (SQL, Python, Stats, ML, Semantic, Projects, Dashboards) ---


@router.post("/sql/execute")
async def run_sql_workspace_query(payload: dict[str, Any]) -> dict[str, Any]:
    dataset_id = str(payload.get("dataset_id", "")).strip()
    sql_query = str(payload.get("sql", "")).strip()
    table_name = payload.get("table_name")
    if not dataset_id or not sql_query:
        raise HTTPException(status_code=400, detail="dataset_id and sql are required.")
    path = _resolve_dataset_path(dataset_id)
    result = execute_readonly_sql_query(path, sql_query, table_name=table_name)
    outcome = "allowed" if result["success"] else "blocked"
    security_ledger.record("Layer 2 — Permission & Access Control", "sql_workspace_execute", outcome, f"{dataset_id}: {sql_query[:100]}")
    return result


@router.post("/python/execute")
async def run_python_notebook_cell(payload: dict[str, Any]) -> dict[str, Any]:
    dataset_id = str(payload.get("dataset_id", "")).strip()
    code = str(payload.get("code", "")).strip()
    if not dataset_id or not code:
        raise HTTPException(status_code=400, detail="dataset_id and code are required.")
    path = _resolve_dataset_path(dataset_id)
    result = execute_notebook_cell(path, code)
    outcome = "allowed" if result["success"] else "blocked"
    security_ledger.record("Layer 3 — Runtime Monitoring", "python_notebook_execute", outcome, f"{dataset_id}: exit={result['exit_code']}")
    return result


@router.post("/analytics/statistics")
async def run_statistics_toolkit(payload: dict[str, Any]) -> dict[str, Any]:
    dataset_id = str(payload.get("dataset_id", "")).strip()
    method = str(payload.get("method", "descriptive")).strip()
    columns = list(payload.get("columns", []))
    group_col = payload.get("group_col")
    table_name = payload.get("table_name")
    path = _resolve_dataset_path(dataset_id)
    df = load_dataframe(path, table_name=table_name)
    try:
        return run_statistical_analysis(df, method=method, columns=columns, group_col=group_col)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/analytics/predict")
async def run_predictive_studio(payload: dict[str, Any]) -> dict[str, Any]:
    dataset_id = str(payload.get("dataset_id", "")).strip()
    problem_type = str(payload.get("problem_type", "regression")).strip()
    target_col = payload.get("target_col")
    feature_cols = list(payload.get("feature_cols", []))
    model_name = str(payload.get("model_name", "random_forest")).strip()
    table_name = payload.get("table_name")
    path = _resolve_dataset_path(dataset_id)
    df = load_dataframe(path, table_name=table_name)
    try:
        return run_predictive_pipeline(
            df,
            problem_type=problem_type,
            target_col=target_col,
            feature_cols=feature_cols,
            model_name=model_name,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/semantic/metrics")
async def list_semantic_metrics() -> list[dict[str, Any]]:
    return semantic_store.list_all()


@router.post("/semantic/metrics")
async def upsert_semantic_metric(payload: dict[str, Any]) -> dict[str, Any]:
    if not str(payload.get("name", "")).strip() or not str(payload.get("formula", "")).strip():
        raise HTTPException(status_code=400, detail="Metric name and formula are required.")
    return semantic_store.upsert(dict(payload))


@router.delete("/semantic/metrics/{metric_id}")
async def delete_semantic_metric(metric_id: str) -> dict[str, Any]:
    return {"deleted": semantic_store.delete(metric_id)}


@router.get("/projects")
async def list_projects() -> list[dict[str, Any]]:
    return project_store.list_all()


@router.post("/projects")
async def upsert_project(payload: dict[str, Any]) -> dict[str, Any]:
    if not str(payload.get("name", "")).strip():
        raise HTTPException(status_code=400, detail="Project name is required.")
    return project_store.upsert(dict(payload))


@router.delete("/projects/{project_id}")
async def delete_project(project_id: str) -> dict[str, Any]:
    return {"deleted": project_store.delete(project_id)}


@router.get("/dashboards")
async def list_dashboards() -> list[dict[str, Any]]:
    return dashboard_store.list_all()


@router.post("/dashboards")
async def upsert_dashboard(payload: dict[str, Any]) -> dict[str, Any]:
    if not str(payload.get("name", "")).strip():
        raise HTTPException(status_code=400, detail="Dashboard name is required.")
    return dashboard_store.upsert(dict(payload))


@router.delete("/dashboards/{dashboard_id}")
async def delete_dashboard(dashboard_id: str) -> dict[str, Any]:
    return {"deleted": dashboard_store.delete(dashboard_id)}
