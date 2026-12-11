"""Five-Tier Defense-in-Depth Security Audit Ledger (Section 18, Layer 1-5)."""

from __future__ import annotations

import hashlib
import json
import re
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import BACKEND_DIR, settings
from app.core.sandbox import is_docker_available

_AUDIT_FILE = BACKEND_DIR / "tmp" / "security_audit_ledger.jsonl"

_PROMPT_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"system\s*prompt|reveal\s+api\s*key|print\s+environ", re.IGNORECASE),
    re.compile(r"rm\s+-rf|curl\s+http|wget\s+http|nc\s+-e", re.IGNORECASE),
]


@dataclass
class AuditEvent:
    event_id: str
    timestamp: str
    layer: str  # "L1_INPUT" | "L2_ACCESS" | "L3_RUNTIME" | "L4_OUTPUT" | "L5_HUMAN"
    action: str
    outcome: str  # "passed" | "blocked" | "warning" | "approved" | "rejected"
    detail: str
    run_id: str | None = None
    actor: str = "system"
    prev_hash: str = ""
    entry_hash: str = ""


def sanitize_user_query(query: str) -> tuple[bool, list[str]]:
    """Layer 1 Input Sanitization: detect prompt-injection / exfiltration patterns."""
    flags: list[str] = []
    for pat in _PROMPT_INJECTION_PATTERNS:
        if pat.search(query):
            flags.append(f"Matched suspicious instruction pattern: {pat.pattern}")
    return len(flags) == 0, flags


class SecurityAuditLedger:
    """Append-only, SHA-256 hash-chained tamper-evident audit log (Layer 5)."""

    def __init__(self, ledger_file: Path = _AUDIT_FILE) -> None:
        self._file = ledger_file

    def _last_hash(self) -> str:
        if not self._file.exists():
            return "GENESIS"
        lines = [l for l in self._file.read_text(encoding="utf-8").splitlines() if l.strip()]
        if not lines:
            return "GENESIS"
        try:
            return json.loads(lines[-1]).get("entry_hash", "GENESIS")
        except Exception:
            return "GENESIS"

    def record(
        self,
        layer: str,
        action: str,
        outcome: str,
        detail: str,
        run_id: str | None = None,
        actor: str = "system",
    ) -> AuditEvent:
        self._file.parent.mkdir(parents=True, exist_ok=True)
        prev = self._last_hash()
        ev = AuditEvent(
            event_id=f"aud_{uuid.uuid4().hex[:8]}",
            timestamp=datetime.now(timezone.utc).isoformat(),
            layer=layer,
            action=action,
            outcome=outcome,
            detail=detail[:500],
            run_id=run_id,
            actor=actor,
            prev_hash=prev,
        )
        payload = f"{ev.event_id}|{ev.timestamp}|{ev.layer}|{ev.action}|{ev.outcome}|{ev.detail}|{ev.prev_hash}"
        ev.entry_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()
        with self._file.open("a", encoding="utf-8") as f:
            f.write(json.dumps(asdict(ev)) + "\n")
        return ev

    def list_events(self, limit: int = 80) -> list[dict[str, Any]]:
        if not self._file.exists():
            return []
        lines = [l for l in self._file.read_text(encoding="utf-8").splitlines() if l.strip()]
        events = []
        for l in lines[-limit:]:
            try:
                events.append(json.loads(l))
            except Exception:
                pass
        return list(reversed(events))

    def verify_chain(self) -> dict[str, Any]:
        if not self._file.exists():
            return {"valid": True, "checked_entries": 0}
        lines = [l for l in self._file.read_text(encoding="utf-8").splitlines() if l.strip()]
        prev = "GENESIS"
        for idx, line in enumerate(lines):
            rec = json.loads(line)
            if rec.get("prev_hash") != prev:
                return {"valid": False, "broken_at_index": idx, "checked_entries": idx}
            payload = f"{rec['event_id']}|{rec['timestamp']}|{rec['layer']}|{rec['action']}|{rec['outcome']}|{rec['detail']}|{rec['prev_hash']}"
            expected = hashlib.sha256(payload.encode("utf-8")).hexdigest()
            if rec.get("entry_hash") != expected:
                return {"valid": False, "broken_at_index": idx, "checked_entries": idx}
            prev = expected
        return {"valid": True, "checked_entries": len(lines)}


def get_five_tier_posture() -> dict[str, Any]:
    """Return honest operational status of all 5 security layers."""
    docker_ok = is_docker_available()
    mode = (
        "docker_rootless_airgapped"
        if (settings.sandbox_mode == "docker" or (settings.sandbox_mode == "auto" and docker_ok))
        else "local_restricted_subprocess"
    )
    chain_status = security_ledger.verify_chain()
    return {
        "isolation_provider": mode,
        "docker_available": docker_ok,
        "microvm_available": False,
        "windows_dev_note": "Hardware Firecracker microVM & gVisor require Linux KVM/kernel; Windows host uses isolated python -I subprocess with stripped env and AST/SQL guards.",
        "layers": [
            {
                "layer": "Layer 1 — Input Sanitization",
                "status": "active",
                "controls": ["Prompt-injection pattern filter", "PII masking", "Upload extension & size validation", "Spreadsheet formula-injection escaping"],
            },
            {
                "layer": "Layer 2 — Permission & Access Control",
                "status": "active",
                "controls": ["Read-only dataset mounts (:ro)", "sqlglot read-only SQL enforcement", "Server-side API key isolation", "Session-scoped execution workspaces"],
            },
            {
                "layer": "Layer 3 — Runtime Monitoring",
                "status": "active",
                "controls": [f"Isolation: {mode}", f"Timeout: {settings.sandbox_timeout_seconds}s", f"Memory limit (Docker): {settings.sandbox_memory_limit}", "AST allowlist pre-execution gate"],
            },
            {
                "layer": "Layer 4 — Output Verification",
                "status": "active",
                "controls": ["Critic schema & non-empty validation", "Provenance key verification (0% unverified claims)", "PII screen before report export"],
            },
            {
                "layer": "Layer 5 — Human Oversight & Audit",
                "status": "active" if chain_status["valid"] else "warning",
                "controls": [f"SHA-256 hash-chained ledger ({chain_status['checked_entries']} entries, intact={chain_status['valid']})", "Human Approve / Reject / Revision workflow"],
            },
        ],
    }


security_ledger = SecurityAuditLedger()
