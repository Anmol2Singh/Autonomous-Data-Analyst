"""Loop Engineering & Closed-Loop Self-Correction Utilities (Section VI)."""

from __future__ import annotations

import difflib
import re


_HEX_ADDR_RE = re.compile(r"0x[0-9a-fA-F]+")
_LINE_NUM_RE = re.compile(r'File ".*?", line (\d+)')


def sanitize_traceback(stderr: str) -> str:
    """Phi_critic: strip noisy hex memory addresses & temp paths, keep root crash signal."""
    if not stderr:
        return ""
    cleaned = _HEX_ADDR_RE.sub("0xADDR", stderr)
    lines = [l.rstrip() for l in cleaned.splitlines() if l.strip()]
    if len(lines) > 14:
        lines = lines[-14:]
    return "\n".join(lines)


def classify_error_category(stderr: str) -> str:
    if "AST Security Violation" in stderr:
        return "ASTSecurityViolation"
    if "SQL" in stderr and "Violation" in stderr:
        return "SQLSecurityViolation"
    if "timed out" in stderr.lower():
        return "TimeoutExhaustion"
    for err in ("KeyError", "TypeError", "ValueError", "SyntaxError", "AttributeError", "NameError", "ZeroDivisionError", "IndexError"):
        if err in stderr:
            return err
    if "provenance.json" in stderr or "chart.json" in stderr:
        return "OutputContractViolation"
    return "RuntimeException"


def normalized_levenshtein_similarity(a: str, b: str) -> float:
    """Compute normalized edit similarity in [0, 1] for oscillation circuit breaking."""
    if not a and not b:
        return 1.0
    if not a or not b:
        return 0.0
    if len(a) > 600:
        a = a[-600:]
    if len(b) > 600:
        b = b[-600:]
    n, m = len(a), len(b)
    dp = list(range(m + 1))
    for i in range(1, n + 1):
        prev = dp[0]
        dp[0] = i
        for j in range(1, m + 1):
            cur = dp[j]
            cost = 0 if a[i - 1] == b[j - 1] else 1
            dp[j] = min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
            prev = cur
    dist = dp[m]
    return round(1.0 - (dist / max(n, m)), 4)


def summarize_code_diff(prev_code: str | None, new_code: str) -> str:
    if not prev_code:
        return f"Initial synthesis ({len(new_code.splitlines())} lines)"
    diff = list(
        difflib.unified_diff(
            prev_code.splitlines(),
            new_code.splitlines(),
            lineterm="",
            n=1,
        )
    )
    added = sum(1 for l in diff if l.startswith("+") and not l.startswith("+++"))
    removed = sum(1 for l in diff if l.startswith("-") and not l.startswith("---"))
    return f"+{added} / -{removed} lines modified"
