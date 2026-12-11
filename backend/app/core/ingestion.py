"""Multi-source Data Ingestion Adapter & Dataset Catalog (Sections 6 & 7)."""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pandas as pd

from app.config import BACKEND_DIR

SUPPORTED_FILE_EXTENSIONS = {
    ".csv",
    ".tsv",
    ".parquet",
    ".pq",
    ".sqlite",
    ".db",
    ".sqlite3",
    ".xlsx",
    ".xls",
    ".json",
    ".jsonl",
    ".xml",
    ".log",
}

_CATALOG_FILE = BACKEND_DIR / "tmp" / "dataset_catalog.json"


@dataclass
class DatasetCatalogEntry:
    dataset_id: str
    file_name: str
    file_format: str
    source_type: str = "upload"  # "upload" | "sample" | "prepared" | "rest_api" | "database"
    size_bytes: int = 0
    row_count: int = 0
    column_count: int = 0
    schema_version: int = 1
    sha256: str = ""
    domain: str = "general"
    domain_override: str | None = None
    uploaded_at: str = ""
    last_analyzed_at: str | None = None
    readiness_score: float | None = None
    tables: list[str] = field(default_factory=list)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def list_sqlite_tables(path: Path) -> list[str]:
    conn = sqlite3.connect(path)
    try:
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"
        ).fetchall()
        return [r[0] for r in rows]
    finally:
        conn.close()


def load_dataframe(path: Path, table_name: str | None = None) -> pd.DataFrame:
    """Unified multi-source DataFrame loader supporting CSV, TSV, Parquet, SQLite, Excel, JSON/JSONL, XML, Logs."""
    suffix = path.suffix.lower()

    if suffix == ".csv":
        return pd.read_csv(path)
    if suffix == ".tsv":
        return pd.read_csv(path, sep="\t")
    if suffix in {".parquet", ".pq"}:
        return pd.read_parquet(path)
    if suffix in {".xlsx", ".xls"}:
        xl = pd.ExcelFile(path)
        sheet = table_name if table_name in xl.sheet_names else xl.sheet_names[0]
        return pd.read_excel(path, sheet_name=sheet)
    if suffix == ".json":
        raw = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(raw, list):
            return pd.json_normalize(raw)
        if isinstance(raw, dict):
            for v in raw.values():
                if isinstance(v, list):
                    return pd.json_normalize(v)
            return pd.json_normalize([raw])
    if suffix == ".jsonl":
        return pd.read_json(path, lines=True)
    if suffix == ".xml":
        tree = ET.parse(path)
        root = tree.getroot()
        records = []
        for child in root:
            rec = {sub.tag: sub.text for sub in child}
            if not rec and child.attrib:
                rec = dict(child.attrib)
            if rec:
                records.append(rec)
        return pd.DataFrame(records)
    if suffix == ".log":
        lines = [l.strip() for l in path.read_text(encoding="utf-8", errors="replace").splitlines() if l.strip()]
        records = []
        kv_pat = re.compile(r"(\w+)=([^\s]+)")
        for idx, line in enumerate(lines[:50000]):
            if line.startswith("{"):
                try:
                    records.append(json.loads(line))
                    continue
                except Exception:
                    pass
            pairs = dict(kv_pat.findall(line))
            if pairs:
                pairs.setdefault("line_no", str(idx + 1))
                records.append(pairs)
            else:
                records.append({"line_no": idx + 1, "raw_message": line})
        return pd.DataFrame(records)
    if suffix in {".sqlite", ".db", ".sqlite3"}:
        conn = sqlite3.connect(path)
        try:
            tables = list_sqlite_tables(path)
            if not tables:
                raise ValueError(f"No tables found in SQLite database: {path.name}")
            chosen = table_name if table_name in tables else tables[0]
            return pd.read_sql_query(f'SELECT * FROM "{chosen}"', conn)
        finally:
            conn.close()

    raise ValueError(f"Unsupported dataset format '{suffix}'.")


def validate_remote_url(url: str) -> tuple[bool, str]:
    """Validate REST API connector URL against SSRF & private metadata endpoints."""
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        return False, "Only http/https URLs are permitted."
    host = (parsed.hostname or "").lower()
    blocked_hosts = {"169.254.169.254", "metadata.google.internal", "localhost", "127.0.0.1", "0.0.0.0"}
    if host in blocked_hosts:
        return False, f"Blocked destination host '{host}' for SSRF protection."
    return True, "OK"


class DatasetCatalog:
    """Tracks dataset metadata, versions, checksums, and domain overrides."""

    def __init__(self, catalog_file: Path = _CATALOG_FILE) -> None:
        self._file = catalog_file
        self.entries: dict[str, DatasetCatalogEntry] = {}
        self._load()

    def _load(self) -> None:
        if not self._file.exists():
            return
        try:
            raw = json.loads(self._file.read_text(encoding="utf-8"))
            for item in raw:
                e = DatasetCatalogEntry(**item)
                self.entries[e.dataset_id] = e
        except Exception:
            pass

    def _save(self) -> None:
        self._file.parent.mkdir(parents=True, exist_ok=True)
        self._file.write_text(
            json.dumps([asdict(e) for e in self.entries.values()], indent=2),
            encoding="utf-8",
        )

    def upsert_from_path(
        self,
        path: Path,
        source_type: str = "upload",
        domain: str = "general",
        readiness_score: float | None = None,
    ) -> DatasetCatalogEntry:
        df = load_dataframe(path)
        sha = _file_sha256(path)
        tables = list_sqlite_tables(path) if path.suffix.lower() in {".sqlite", ".db", ".sqlite3"} else []
        existing = self.entries.get(path.name)
        version = existing.schema_version if existing else 1
        if existing and existing.sha256 and existing.sha256 != sha:
            version += 1

        entry = DatasetCatalogEntry(
            dataset_id=path.name,
            file_name=path.name,
            file_format=path.suffix.lstrip(".").lower(),
            source_type=source_type,
            size_bytes=path.stat().st_size,
            row_count=int(len(df)),
            column_count=int(len(df.columns)),
            schema_version=version,
            sha256=sha,
            domain=domain,
            domain_override=existing.domain_override if existing else None,
            uploaded_at=existing.uploaded_at if existing and existing.uploaded_at else _now_iso(),
            last_analyzed_at=existing.last_analyzed_at if existing else None,
            readiness_score=readiness_score if readiness_score is not None else (existing.readiness_score if existing else None),
            tables=tables,
        )
        self.entries[path.name] = entry
        self._save()
        return entry

    def mark_analyzed(self, dataset_id: str, domain: str | None = None) -> None:
        if dataset_id in self.entries:
            self.entries[dataset_id].last_analyzed_at = _now_iso()
            if domain:
                self.entries[dataset_id].domain = domain
            self._save()

    def set_domain_override(self, dataset_id: str, domain: str | None) -> DatasetCatalogEntry | None:
        if dataset_id not in self.entries:
            return None
        self.entries[dataset_id].domain_override = domain
        self._save()
        return self.entries[dataset_id]

    def remove(self, dataset_id: str) -> None:
        if dataset_id in self.entries:
            del self.entries[dataset_id]
            self._save()


dataset_catalog = DatasetCatalog()
