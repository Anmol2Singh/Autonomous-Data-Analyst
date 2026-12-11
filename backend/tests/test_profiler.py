"""Tests for DuckDB zero-shot data profiler (FR-001 & Section 3.3)."""

import sqlite3
from pathlib import Path

import pandas as pd

from app.core.profiler import profile_dataset


def test_profile_csv_zero_raw_data_and_token_budget(tmp_path: Path) -> None:
    csv_path = tmp_path / "customers.csv"
    df = pd.DataFrame(
        {
            "customer_name": ["AliceSecretName", "BobSecretName", "CharlieSecretName"],
            "age": [25, 35, 45],
            "spend": [120.5, 250.0, 380.25],
        }
    )
    df.to_csv(csv_path, index=False)

    profile = profile_dataset(csv_path)
    assert profile.file_format == "csv"
    assert profile.row_count == 3
    assert profile.column_count == 3
    assert profile.profile_time_ms < 1500.0
    assert len(profile.prompt_summary) <= 3800  # < 1.2k tokens
    # Verify zero raw string data leakage
    assert "AliceSecretName" not in profile.prompt_summary
    assert "BobSecretName" not in profile.prompt_summary
    # Numeric stats present
    assert "mean=" in profile.prompt_summary


def test_profile_parquet(tmp_path: Path) -> None:
    pq_path = tmp_path / "metrics.parquet"
    df = pd.DataFrame({"id": [1, 2, 3, 4], "value": [10.0, 20.0, 30.0, 40.0]})
    df.to_parquet(pq_path, index=False)

    profile = profile_dataset(pq_path)
    assert profile.file_format == "parquet"
    assert profile.row_count == 4
    assert profile.column_count == 2


def test_profile_sqlite(tmp_path: Path) -> None:
    db_path = tmp_path / "sales.sqlite"
    conn = sqlite3.connect(db_path)
    conn.execute("CREATE TABLE orders (order_id INTEGER, amount REAL, region TEXT)")
    conn.executemany(
        "INSERT INTO orders VALUES (?, ?, ?)",
        [(1, 99.5, "North"), (2, 150.0, "South"), (3, 200.0, "East")],
    )
    conn.commit()
    conn.close()

    profile = profile_dataset(db_path)
    assert profile.file_format == "sqlite"
    assert profile.table_name == "orders"
    assert profile.row_count == 3
    assert profile.column_count == 3
    assert "North" not in profile.prompt_summary
