"""Unit tests for Orchestrator routing, Critic provenance verification, and FastAPI endpoints."""

import pytest
from fastapi.testclient import TestClient

from app.agents.critic import synthesize_brief, validate_execution
from app.agents.llm_client import LLMResponse
from app.agents.orchestrator import route_query
from app.core.profiler import ColumnProfile, DatasetProfile
from app.core.sandbox import SandboxResult
from app.main import app


def _dummy_profile(cols: int = 5) -> DatasetProfile:
    return DatasetProfile(
        file_name="sales.csv",
        file_format="csv",
        row_count=100,
        column_count=cols,
        columns=[ColumnProfile(name=f"c{i}", dtype="DOUBLE", null_pct=0.0, distinct_count=10) for i in range(cols)],
    )


def test_router_selects_fast_for_simple_query() -> None:
    decision = route_query("What is total revenue by region?", _dummy_profile())
    assert decision.tier == "fast"


def test_router_selects_reasoning_for_statistical_query() -> None:
    decision = route_query(
        "Run a linear regression and correlation analysis predicting profit_margin from units_sold and check p-value",
        _dummy_profile(),
    )
    assert decision.tier == "reasoning"


def test_critic_rejects_missing_chart_and_provenance() -> None:
    res = SandboxResult(success=True, exit_code=0, stdout="", stderr="", provenance=None, chart=None)
    critique = validate_execution(res)
    assert not critique.passed
    assert len(critique.issues) == 2


@pytest.mark.asyncio
async def test_critic_filters_hallucinated_provenance_keys() -> None:
    class FakeClient:
        async def complete(self, **kwargs) -> LLMResponse:
            return LLMResponse(
                content='{"headline": "Test", "summary": "Summary", "insights": [{"statement": "Total is 500", "provenance_keys": ["total_revenue", "hallucinated_key"]}]}',
                model="fake-fast",
                tier="fast",
                latency_ms=10.0,
            )

    brief = await synthesize_brief(
        query="Total revenue?",
        profile=_dummy_profile(),
        provenance={"total_revenue": 500.0},
        client=FakeClient(),  # type: ignore[arg-type]
    )
    assert brief.unverified_keys_filtered == 1
    assert brief.insights[0].provenance_keys == ["total_revenue"]
    assert brief.insights[0].verified_values == {"total_revenue": 500.0}


def test_fastapi_health_and_datasets() -> None:
    client = TestClient(app)
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert "fast_model" in body

    ds_resp = client.get("/api/v1/datasets")
    assert ds_resp.status_code == 200
    assert any(d["dataset_id"] == "sample_enterprise_sales.csv" for d in ds_resp.json())
