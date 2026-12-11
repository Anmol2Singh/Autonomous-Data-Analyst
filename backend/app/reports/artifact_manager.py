"""Report Artifact Manager, Export Validator, and Job History Store (Sections 8 & 11)."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import BACKEND_DIR
from app.reports.contracts import ArtifactFileRecord, ReportExportConfig, ReportJobRecord
from app.reports.excel_exporter import export_excel_bytes
from app.reports.html_and_zip_exporter import export_html_bytes, export_zip_bytes
from app.reports.pdf_exporter import export_pdf_bytes
from app.reports.snapshot_builder import build_analysis_snapshot

_REPORTS_DIR = BACKEND_DIR / "tmp" / "reports"
_HISTORY_FILE = _REPORTS_DIR / "history.json"


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _validate_artifact(fmt: str, data: bytes) -> tuple[bool, str | None]:
    if not data or len(data) < 64:
        return False, f"Generated {fmt} artifact is empty or too small."
    if fmt == "pdf" and not data.startswith(b"%PDF-"):
        return False, "PDF signature check failed."
    if fmt in {"xlsx", "zip"} and not data.startswith(b"PK"):
        return False, f"{fmt.upper()} archive signature check failed."
    return True, None


class ReportArtifactManager:
    def __init__(self, root_dir: Path = _REPORTS_DIR) -> None:
        self._root = root_dir
        self._history_file = self._root / "history.json"
        self._jobs: dict[str, ReportJobRecord] = {}
        self._load()

    def _load(self) -> None:
        if not self._history_file.exists():
            return
        try:
            raw = json.loads(self._history_file.read_text(encoding="utf-8"))
            for item in raw:
                rec = ReportJobRecord(**item)
                self._jobs[rec.report_id] = rec
        except Exception:
            pass

    def _save(self) -> None:
        self._root.mkdir(parents=True, exist_ok=True)
        ordered = sorted(self._jobs.values(), key=lambda j: j.created_at, reverse=True)[:100]
        self._history_file.write_text(
            json.dumps([j.model_dump() for j in ordered], indent=2),
            encoding="utf-8",
        )

    def list_jobs(self) -> list[ReportJobRecord]:
        return sorted(self._jobs.values(), key=lambda j: j.created_at, reverse=True)

    def get_job(self, report_id: str) -> ReportJobRecord | None:
        return self._jobs.get(report_id)

    def get_artifact_file(self, report_id: str, fmt: str) -> tuple[Path, ArtifactFileRecord] | None:
        job = self._jobs.get(report_id)
        if not job or fmt not in job.artifacts:
            return None
        art = job.artifacts[fmt]
        if art.status != "completed":
            return None
        candidate = (self._root / report_id / art.filename).resolve()
        if not candidate.exists() or not str(candidate).startswith(str(self._root.resolve())):
            return None
        return candidate, art

    def delete_job(self, report_id: str) -> bool:
        if report_id not in self._jobs:
            return False
        job_dir = (self._root / report_id).resolve()
        if job_dir.exists() and str(job_dir).startswith(str(self._root.resolve())):
            for f in job_dir.iterdir():
                f.unlink(missing_ok=True)
            job_dir.rmdir()
        del self._jobs[report_id]
        self._save()
        return True

    def create_and_render(self, dataset_path: Path, config: ReportExportConfig) -> ReportJobRecord:
        """Freeze immutable snapshot and deterministically generate requested formats."""
        snapshot = build_analysis_snapshot(dataset_path, config)
        report_id = snapshot["report_id"]
        job_dir = self._root / report_id
        job_dir.mkdir(parents=True, exist_ok=True)

        # Save immutable snapshot JSON
        (job_dir / "snapshot.json").write_text(
            json.dumps({k: v for k, v in snapshot.items() if k != "_dataframe_preview"}, indent=2, default=str),
            encoding="utf-8",
        )

        safe_stem = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in Path(dataset_path.name).stem)
        requested_formats: list[str]
        if config.format == "both":
            requested_formats = ["pdf", "xlsx"]
        elif config.format == "zip":
            requested_formats = ["pdf", "xlsx", "html", "zip"]
        else:
            requested_formats = [config.format]

        artifacts: dict[str, ArtifactFileRecord] = {}
        rendered_bytes: dict[str, bytes] = {}
        failures = 0

        for fmt in requested_formats:
            try:
                if fmt == "pdf":
                    fname = f"ADA_{safe_stem}_{report_id}.pdf"
                    data = export_pdf_bytes(snapshot, output_path=job_dir / fname)
                elif fmt == "xlsx":
                    fname = f"ADA_{safe_stem}_{report_id}.xlsx"
                    data = export_excel_bytes(snapshot, output_path=job_dir / fname)
                elif fmt == "html":
                    fname = f"ADA_{safe_stem}_{report_id}.html"
                    data = export_html_bytes(snapshot, output_path=job_dir / fname)
                elif fmt == "zip":
                    fname = f"ADA_{safe_stem}_{report_id}.zip"
                    data = export_zip_bytes(
                        snapshot,
                        pdf_bytes=rendered_bytes.get("pdf"),
                        xlsx_bytes=rendered_bytes.get("xlsx"),
                        html_bytes=rendered_bytes.get("html"),
                        output_path=job_dir / fname,
                    )
                else:
                    raise ValueError(f"Unsupported format: {fmt}")

                ok, err_msg = _validate_artifact(fmt, data)
                if not ok:
                    failures += 1
                    artifacts[fmt] = ArtifactFileRecord(
                        format=fmt,
                        filename=fname,
                        size_bytes=0,
                        sha256="",
                        status="failed",
                        error=err_msg,
                    )
                else:
                    rendered_bytes[fmt] = data
                    artifacts[fmt] = ArtifactFileRecord(
                        format=fmt,
                        filename=fname,
                        size_bytes=len(data),
                        sha256=_sha256(data),
                        status="completed",
                    )
            except Exception as exc:
                failures += 1
                artifacts[fmt] = ArtifactFileRecord(
                    format=fmt,
                    filename="",
                    size_bytes=0,
                    sha256="",
                    status="failed",
                    error=str(exc),
                )

        if failures == 0:
            job_status = "completed"
        elif failures < len(requested_formats):
            job_status = "partial"
        else:
            job_status = "failed"

        record = ReportJobRecord(
            report_id=report_id,
            snapshot_id=snapshot["snapshot_id"],
            report_name=config.report_name,
            report_type=config.report_type,
            format=config.format,
            scope=config.scope,
            dataset_id=dataset_path.name,
            report_version=1,
            status=job_status,
            created_at=snapshot["metadata"]["generated_at"],
            completed_at=datetime.now(timezone.utc).isoformat(),
            validation_status=snapshot["validation_status"],
            artifacts=artifacts,
            warnings=snapshot.get("warnings", []),
        )
        self._jobs[report_id] = record
        self._save()
        return record


artifact_manager = ReportArtifactManager()
