"""Dialect-aware read-only SQL Validator using sqlglot AST parsing (Section 19)."""

from __future__ import annotations

from dataclasses import dataclass, field

import sqlglot
from sqlglot import exp

BLOCKED_SQL_EXPRESSIONS = (
    exp.Drop,
    exp.Delete,
    exp.Update,
    exp.Insert,
    exp.Create,
    exp.Alter,
    exp.Merge,
    exp.Command,
)

BLOCKED_SQL_KEYWORDS = (
    "DROP ",
    "DELETE ",
    "UPDATE ",
    "INSERT ",
    "ALTER ",
    "TRUNCATE ",
    "REPLACE ",
    "ATTACH ",
    "DETACH ",
    "COPY ",
    "EXPORT ",
    "GRANT ",
    "REVOKE ",
    "CALL ",
    "EXEC ",
)


@dataclass(frozen=True)
class SQLValidationResult:
    valid: bool
    violations: list[str] = field(default_factory=list)
    referenced_tables: list[str] = field(default_factory=list)


def validate_readonly_sql(sql: str, dialect: str = "duckdb") -> SQLValidationResult:
    """Parse SQL via sqlglot and enforce strict read-only single-statement policy."""
    if not sql or not sql.strip():
        return SQLValidationResult(valid=False, violations=["Empty SQL query."])

    upper_sql = f" {sql.upper()} "
    for kw in BLOCKED_SQL_KEYWORDS:
        if kw in upper_sql:
            return SQLValidationResult(
                valid=False,
                violations=[f"Blocked SQL keyword '{kw.strip()}' in read-only mode."],
            )

    try:
        statements = sqlglot.parse(sql, read=dialect)
    except Exception as exc:
        return SQLValidationResult(valid=False, violations=[f"SQL syntax error: {exc}"])

    if len(statements) != 1 or statements[0] is None:
        return SQLValidationResult(
            valid=False,
            violations=[f"Expected exactly 1 SQL statement; got {len(statements)} (multi-statement blocked)."],
        )

    stmt = statements[0]
    violations: list[str] = []

    for node in stmt.walk():
        if isinstance(node, BLOCKED_SQL_EXPRESSIONS):
            violations.append(f"Disallowed SQL operation '{type(node).__name__}' in read-only mode.")

    if not isinstance(stmt, (exp.Select, exp.Union, exp.Subquery)):
        violations.append(f"Root statement must be SELECT/WITH/UNION; got '{type(stmt).__name__}'.")

    tables = sorted({t.name for t in stmt.find_all(exp.Table) if t.name})
    return SQLValidationResult(
        valid=len(violations) == 0,
        violations=violations,
        referenced_tables=tables,
    )
