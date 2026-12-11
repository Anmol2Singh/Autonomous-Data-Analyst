"""Tests for Data Readiness, AI Monitoring, Watch Rules, Auto-Insights, Workflows, and PDF Export."""

from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.core.monitor import scan_dataset
from app.core.readiness import assess_data_readiness, auto_prepare_dataset
from app.core.report_generator import generate_pdf_report
from app.main import app


def test_readiness_and_auto_prepare_improves_score(tmp_path: Path) -> None:
    messy_csv = tmp_path / "messy_sales.csv"
    df = pd.DataFrame(
        {
            "Order Date": ["2025-01-01", "2025-01-02", "2025-01-02", "2025-01-03"],
            "Total Revenue": ["100.5", "200.0", "200.0", None],
            "Region Name": [" North ", "South", "South", None],
        }
    )
    df.to_csv(messy_csv, index=False)

    before = assess_data_readiness(messy_csv)
    assert before.duplicate_rows == 1
    assert before.missing_cells == 2

    prep = auto_prepare_dataset(messy_csv, output_dir=tmp_path / "out")
    assert prep.score_after >= prep.score_before
    assert prep.rows_after == 3
    assert any("snake_case" in a for a in prep.actions_taken)


def test_monitor_detects_anomalies_and_correlations(tmp_path: Path) -> None:
    csv_path = tmp_path / "telemetry.csv"
    df = pd.DataFrame(
        {
            "date": pd.date_range("2025-01-01", periods=15, freq="D").astype(str),
            "units": [10, 12, 11, 13, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 250],
            "revenue": [105, 118, 115, 128, 125, 142, 148, 165, 168, 185, 188, 204, 212, 225, 2480],
            "region": ["North"] * 10 + ["South"] * 5,
        }
    )
    df.to_csv(csv_path, index=False)

    scan = scan_dataset(csv_path)
    assert scan.anomaly_count >= 2
    categories = {i.category for i in scan.insights}
    assert "anomaly" in categories
    assert "correlation" in categories


def test_pdf_generator_produces_valid_pdf_with_chart() -> None:
    pdf_bytes = generate_pdf_report(
        dataset_id="sample_enterprise_sales.csv",
        query="Total revenue by region",
        brief={
            "headline": "North America Leads Enterprise Revenue",
            "summary": "Total revenue reached $1,089,510 across 4 regions.",
            "insights": [
                {
                    "statement": "North America generated $458,230 in total revenue.",
                    "provenance_keys": ["north_america_revenue"],
                    "verified_values": {"north_america_revenue": 458230.0},
                }
            ],
        },
        provenance={"total_revenue": 1089510.0, "north_america_revenue": 458230.0},
        chart={
            "data": [
                {
                    "type": "bar",
                    "x": ["North America", "EMEA", "APAC", "LATAM"],
                    "y": [458230, 268150, 278080, 101200],
                    "name": "Revenue",
                }
            ],
            "layout": {"title": {"text": "Revenue by Region"}},
        },
        oversight_status="approved",
        reviewer_note="Verified for Q2 board deck.",
    )
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 5000


def test_api_readiness_monitor_watches_workflows_and_pdf() -> None:
    client = TestClient(app)

    r_ready = client.get("/api/v1/datasets/sample_enterprise_sales.csv/readiness")
    assert r_ready.status_code == 200
    assert r_ready.json()["overall_score"] > 0

    r_mon = client.get("/api/v1/datasets/sample_enterprise_sales.csv/monitor")
    assert r_mon.status_code == 200
    assert "insights" in r_mon.json()

    r_auto = client.get("/api/v1/datasets/sample_enterprise_sales.csv/auto-insights")
    assert r_auto.status_code == 200
    assert r_auto.json()["oversight_status"] == "pending_review"

    # Create & clean up a watch rule
    w_resp = client.post(
        "/api/v1/monitor/watches",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "name": "Test Sales Watch",
            "interval_seconds": 60,
            "min_severity": "low",
        },
    )
    assert w_resp.status_code == 200
    watch_id = w_resp.json()["id"]
    run_resp = client.post(f"/api/v1/monitor/watches/{watch_id}/run")
    assert run_resp.status_code == 200
    del_resp = client.delete(f"/api/v1/monitor/watches/{watch_id}")
    assert del_resp.status_code == 200

    # PDF export endpoint
    pdf_resp = client.post(
        "/api/v1/reports/export",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "query": "Revenue summary",
            "brief": {"headline": "Test Brief", "summary": "Test summary", "insights": []},
            "provenance": {"total_revenue": 1000.0},
            "oversight_status": "approved",
        },
    )
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF-")
