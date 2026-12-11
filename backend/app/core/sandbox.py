"""Dual-mode sandboxed code execution engine (Docker air-gapped + local fallback)."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import BACKEND_DIR, settings
from app.core.ast_guard import validate_code
from app.core.plotly_utils import decode_plotly_value


@dataclass
class SandboxResult:
    success: bool
    exit_code: int
    stdout: str
    stderr: str
    provenance: dict[str, Any] | None = None
    chart: dict[str, Any] | None = None
    execution_time_ms: float = 0.0
    mode: str = "local"
    timed_out: bool = False
    ast_violations: list[str] | None = None


_RUNNER_TEMPLATE = '''
import json
import math
from pathlib import Path

DATA_PATH = {data_path!r}
_OUTPUT_DIR = Path({output_dir!r})


def _sanitize_value(val):
    if isinstance(val, dict):
        return {{str(k): _sanitize_value(v) for k, v in val.items()}}
    if isinstance(val, (list, tuple)):
        return [_sanitize_value(v) for v in val]
    if isinstance(val, float):
        if math.isnan(val) or math.isinf(val):
            return None
        return round(val, 6)
    if hasattr(val, "item"):
        return _sanitize_value(val.item())
    return val


def save_provenance(metrics: dict) -> None:
    _OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    cleaned = _sanitize_value(metrics)
    (_OUTPUT_DIR / "provenance.json").write_text(
        json.dumps(cleaned, indent=2, default=str),
        encoding="utf-8",
    )


def save_chart(fig) -> None:
    _OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if hasattr(fig, "to_json"):
        payload = json.loads(fig.to_json())
    elif isinstance(fig, dict):
        payload = fig
    else:
        raise TypeError("save_chart expects a Plotly Figure or dict.")
    (_OUTPUT_DIR / "chart.json").write_text(
        json.dumps(payload),
        encoding="utf-8",
    )


_USER_GLOBALS = {{
    "DATA_PATH": DATA_PATH,
    "save_provenance": save_provenance,
    "save_chart": save_chart,
}}

_SCRIPT = Path({script_path!r}).read_text(encoding="utf-8")
exec(compile(_SCRIPT, "analyst_script.py", "exec"), _USER_GLOBALS)
'''


def is_docker_available() -> bool:
    """Return True if Docker CLI and daemon are reachable."""
    if shutil.which("docker") is None:
        return False
    try:
        proc = subprocess.run(
            ["docker", "info"],
            capture_output=True,
            text=True,
            timeout=3,
        )
        return proc.returncode == 0
    except Exception:
        return False


def _resolve_mode() -> str:
    mode = settings.sandbox_mode.lower()
    if mode == "docker":
        return "docker"
    if mode == "local":
        return "local"
    return "docker" if is_docker_available() else "local"


def execute_script(
    code: str,
    dataset_path: str | Path,
    timeout_seconds: int | None = None,
) -> SandboxResult:
    """Validate code via AST guard, then execute inside an isolated sandbox."""
    ast_result = validate_code(code)
    if not ast_result.valid:
        return SandboxResult(
            success=False,
            exit_code=-1,
            stdout="",
            stderr="AST Security Violation:\n" + "\n".join(ast_result.violations),
            execution_time_ms=ast_result.inspection_time_ms,
            mode="ast_blocked",
            ast_violations=ast_result.violations,
        )

    dataset = Path(dataset_path).resolve()
    if not dataset.exists():
        return SandboxResult(
            success=False,
            exit_code=-1,
            stdout="",
            stderr=f"Dataset not found: {dataset}",
            mode="error",
        )

    timeout = timeout_seconds or settings.sandbox_timeout_seconds
    mode = _resolve_mode()

    with tempfile.TemporaryDirectory(prefix="ada_sandbox_") as tmp:
        tmp_path = Path(tmp)
        workspace_dir = tmp_path / "workspace"
        output_dir = tmp_path / "output"
        workspace_dir.mkdir(parents=True, exist_ok=True)
        output_dir.mkdir(parents=True, exist_ok=True)

        script_file = workspace_dir / "analyst_script.py"
        script_file.write_text(code, encoding="utf-8")

        if mode == "docker":
            container_data_path = f"/data/{dataset.name}"
            runner_code = _RUNNER_TEMPLATE.format(
                data_path=container_data_path,
                output_dir="/output",
                script_path="/workspace/analyst_script.py",
            )
        else:
            runner_code = _RUNNER_TEMPLATE.format(
                data_path=str(dataset),
                output_dir=str(output_dir),
                script_path=str(script_file),
            )

        runner_file = workspace_dir / "_runner.py"
        runner_file.write_text(runner_code, encoding="utf-8")

        start = time.perf_counter()
        timed_out = False
        try:
            if mode == "docker":
                seccomp_path = BACKEND_DIR / "docker" / "seccomp-profile.json"
                cmd = [
                    "docker",
                    "run",
                    "--rm",
                    "--network",
                    "none",
                    "--memory",
                    settings.sandbox_memory_limit,
                    "--cpus",
                    str(settings.sandbox_cpus),
                    "--read-only",
                    "--tmpfs",
                    "/tmp:rw,noexec,nosuid,size=256m",
                ]
                if seccomp_path.exists():
                    cmd.extend(["--security-opt", f"seccomp={seccomp_path}"])
                cmd.extend(
                    [
                        "-v",
                        f"{dataset.parent}:/data:ro",
                        "-v",
                        f"{workspace_dir}:/workspace:ro",
                        "-v",
                        f"{output_dir}:/output:rw",
                        settings.sandbox_docker_image,
                        "/workspace/_runner.py",
                    ]
                )
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=timeout,
                )
            else:
                # Isolated local subprocess: strip sensitive env vars (no API keys)
                safe_env = {
                    "PATH": "",
                    "SYSTEMROOT": "C:\\Windows",
                    "TEMP": str(tmp_path),
                    "TMP": str(tmp_path),
                    "PYTHONDONTWRITEBYTECODE": "1",
                    "PYTHONUNBUFFERED": "1",
                }
                proc = subprocess.run(
                    [sys.executable, "-I", str(runner_file)],
                    cwd=str(workspace_dir),
                    env=safe_env,
                    capture_output=True,
                    text=True,
                    timeout=timeout,
                )
            exit_code = proc.returncode
            stdout = proc.stdout
            stderr = proc.stderr
        except subprocess.TimeoutExpired as exc:
            timed_out = True
            exit_code = -1
            stdout = (exc.stdout or b"").decode("utf-8", errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
            stderr = f"Sandbox execution timed out after {timeout} seconds."

        elapsed_ms = (time.perf_counter() - start) * 1000

        provenance = _read_json_if_exists(output_dir / "provenance.json")
        chart = _read_json_if_exists(output_dir / "chart.json")
        if chart is not None:
            chart = decode_plotly_value(chart)

        return SandboxResult(
            success=(exit_code == 0 and not timed_out),
            exit_code=exit_code,
            stdout=stdout,
            stderr=stderr,
            provenance=provenance,
            chart=chart,
            execution_time_ms=elapsed_ms,
            mode=mode,
            timed_out=timed_out,
        )


def _read_json_if_exists(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None
