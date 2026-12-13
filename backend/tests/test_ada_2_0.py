"""Tests for ADA 2.0 endpoints: BYO API Key validation, SQL Workspace, Python Notebook, Statistics, Predictive ML, Semantic Layer, Projects & Dashboards."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_llm_validate_key_rejects_invalid_and_accepts_valid() -> None:
    # Empty key -> invalid
    r_empty = client.post("/api/v1/llm/validate-key", json={"api_key": "", "persist": False})
    assert r_empty.status_code == 200
    assert r_empty.json()["valid"] is False
    assert "empty" in r_empty.json()["error"].lower()

    # Mocked invalid provider response
    with patch(
        "app.agents.llm_client.LLMClient.validate_and_fetch_models",
        new=AsyncMock(return_value={"valid": False, "error": "Invalid API key (HTTP 401).", "models": []}),
    ):
        r_bad = client.post("/api/v1/llm/validate-key", json={"api_key": "bad-key", "persist": False})
        assert r_bad.status_code == 200
        assert r_bad.json()["valid"] is False
        assert "Invalid API key" in r_bad.json()["error"]

    # Mocked valid provider response + model selection
    with patch(
        "app.agents.llm_client.LLMClient.validate_and_fetch_models",
        new=AsyncMock(return_value={"valid": True, "error": None, "models": ["gemini-3.5-flash-lite", "gemini-3.5-flash"]}),
    ):
        r_ok = client.post("/api/v1/llm/validate-key", json={"api_key": "valid-test-key", "persist": False})
        assert r_ok.status_code == 200
        body = r_ok.json()
        assert body["valid"] is True
        assert "gemini-3.5-flash-lite" in body["models"]
        assert "valid-test-key" not in str(body)


def test_sql_workspace_readonly_and_blocks_drop() -> None:
    r_ok = client.post(
        "/api/v1/sql/execute",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "sql": "SELECT region, COUNT(*) AS cnt FROM dataset GROUP BY region LIMIT 10",
        },
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["success"] is True
    assert r_ok.json()["row_count"] >= 1

    r_drop = client.post(
        "/api/v1/sql/execute",
        json={"dataset_id": "sample_enterprise_sales.csv", "sql": "DROP TABLE dataset"},
    )
    assert r_drop.status_code == 200
    assert r_drop.json()["success"] is False


def test_python_notebook_sandbox_and_ast_gate() -> None:
    r_ok = client.post(
        "/api/v1/python/execute",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "code": "import pandas as pd\ndf = pd.read_csv(DATA_PATH)\nprint('ROWS:', len(df))",
        },
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["success"] is True
    assert "ROWS:" in r_ok.json()["stdout"]

    r_bad = client.post(
        "/api/v1/python/execute",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "code": "import os\nprint(os.listdir('.'))",
        },
    )
    assert r_bad.status_code == 200
    assert r_bad.json()["success"] is False
    assert len(r_bad.json()["ast_violations"]) > 0


def test_statistics_and_predictive_and_stores() -> None:
    r_stat = client.post(
        "/api/v1/analytics/statistics",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "method": "descriptive",
            "columns": ["revenue", "units_sold"],
        },
    )
    assert r_stat.status_code == 200
    assert r_stat.json()["method"] == "Descriptive Statistics"
    assert len(r_stat.json()["summary"]) >= 1

    r_ml = client.post(
        "/api/v1/analytics/predict",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "problem_type": "regression",
            "target_col": "revenue",
            "feature_cols": ["units_sold"],
            "model_name": "linear_regression",
        },
    )
    assert r_ml.status_code == 200
    assert "r2" in r_ml.json()["metrics"]

    # Semantic metrics, projects & dashboards persistence round-trip
    r_sem = client.post(
        "/api/v1/semantic/metrics",
        json={"id": "test_metric", "name": "Test Metric", "formula": "revenue * 0.1"},
    )
    assert r_sem.status_code == 200
    assert client.delete("/api/v1/semantic/metrics/test_metric").json()["deleted"] is True

    r_proj = client.post("/api/v1/projects", json={"id": "test_proj", "name": "Test Project"})
    assert r_proj.status_code == 200
    assert client.delete("/api/v1/projects/test_proj").json()["deleted"] is True

    r_dash = client.post("/api/v1/dashboards", json={"id": "test_dash", "name": "Test Dashboard", "widgets": []})
    assert r_dash.status_code == 200
    assert client.delete("/api/v1/dashboards/test_dash").json()["deleted"] is True
