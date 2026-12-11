"""Static AST security sanitizer for generated Python analysis scripts (FR-004)."""

from __future__ import annotations

import ast
import time
from dataclasses import dataclass, field

ALLOWED_IMPORTS: frozenset[str] = frozenset(
    {
        "pandas",
        "numpy",
        "polars",
        "duckdb",
        "scipy",
        "statsmodels",
        "plotly",
        "sklearn",
        "json",
        "math",
    }
)

BLOCKED_MODULES: frozenset[str] = frozenset(
    {
        "os",
        "sys",
        "subprocess",
        "socket",
        "requests",
        "urllib",
        "http",
        "ftplib",
        "shutil",
        "pathlib",
        "ctypes",
        "importlib",
        "pickle",
        "marshal",
        "pty",
        "threading",
        "multiprocessing",
        "asyncio",
        "builtins",
        "inspect",
        "gc",
        "resource",
        "signal",
        "tempfile",
        "glob",
        "io",
    }
)

BLOCKED_CALLS: frozenset[str] = frozenset(
    {
        "eval",
        "exec",
        "compile",
        "__import__",
        "open",
        "getattr",
        "setattr",
        "delattr",
        "globals",
        "locals",
        "vars",
        "dir",
        "input",
        "breakpoint",
        "memoryview",
        "exit",
        "quit",
    }
)

BLOCKED_DUNDERS: frozenset[str] = frozenset(
    {
        "__subclasses__",
        "__bases__",
        "__mro__",
        "__class__",
        "__globals__",
        "__code__",
        "__builtins__",
        "__import__",
        "__dict__",
        "__getattribute__",
        "__closure__",
        "__reduce__",
        "__reduce_ex__",
    }
)


@dataclass(frozen=True)
class ASTValidationResult:
    valid: bool
    violations: list[str] = field(default_factory=list)
    inspection_time_ms: float = 0.0


class _SecurityVisitor(ast.NodeVisitor):
    def __init__(self) -> None:
        self.violations: list[str] = []

    def visit_Import(self, node: ast.Import) -> None:
        for alias in node.names:
            root = alias.name.split(".")[0]
            if root in BLOCKED_MODULES or root not in ALLOWED_IMPORTS:
                self.violations.append(
                    f"Line {node.lineno}: Import of '{alias.name}' is not allowed."
                )
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        if node.level and node.level > 0:
            self.violations.append(
                f"Line {node.lineno}: Relative imports are not allowed."
            )
        elif node.module:
            root = node.module.split(".")[0]
            if root in BLOCKED_MODULES or root not in ALLOWED_IMPORTS:
                self.violations.append(
                    f"Line {node.lineno}: Import from '{node.module}' is not allowed."
                )
        else:
            self.violations.append(
                f"Line {node.lineno}: Unqualified from-import is not allowed."
            )
        self.generic_visit(node)

    def visit_Call(self, node: ast.Call) -> None:
        if isinstance(node.func, ast.Name):
            if node.func.id in BLOCKED_CALLS:
                self.violations.append(
                    f"Line {node.lineno}: Call to blocked builtin '{node.func.id}'."
                )
        elif isinstance(node.func, ast.Attribute):
            if node.func.attr in BLOCKED_CALLS:
                self.violations.append(
                    f"Line {node.lineno}: Call to blocked method '{node.func.attr}'."
                )
        self.generic_visit(node)

    def visit_Attribute(self, node: ast.Attribute) -> None:
        if node.attr in BLOCKED_DUNDERS or (
            node.attr.startswith("__") and node.attr.endswith("__")
        ):
            self.violations.append(
                f"Line {node.lineno}: Access to dunder attribute '{node.attr}' is blocked."
            )
        self.generic_visit(node)

    def visit_Name(self, node: ast.Name) -> None:
        if node.id in BLOCKED_DUNDERS or node.id == "__builtins__":
            self.violations.append(
                f"Line {node.lineno}: Reference to '{node.id}' is blocked."
            )
        self.generic_visit(node)


def validate_code(code: str) -> ASTValidationResult:
    """Parse and statically inspect Python code against the security policy."""
    start = time.perf_counter()

    if not code or not code.strip():
        elapsed = (time.perf_counter() - start) * 1000
        return ASTValidationResult(
            valid=False,
            violations=["Empty code script provided."],
            inspection_time_ms=elapsed,
        )

    try:
        tree = ast.parse(code, mode="exec")
    except SyntaxError as exc:
        elapsed = (time.perf_counter() - start) * 1000
        return ASTValidationResult(
            valid=False,
            violations=[f"SyntaxError at line {exc.lineno}: {exc.msg}"],
            inspection_time_ms=elapsed,
        )

    visitor = _SecurityVisitor()
    visitor.visit(tree)
    elapsed = (time.perf_counter() - start) * 1000

    return ASTValidationResult(
        valid=len(visitor.violations) == 0,
        violations=visitor.violations,
        inspection_time_ms=elapsed,
    )
