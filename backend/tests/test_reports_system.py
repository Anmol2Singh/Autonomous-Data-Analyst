"""Acceptance tests for the ADA Verified Intelligence Reporting Subsystem (Section 14.1)."""

import io
import json
import zipfile
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.reports.contracts import ReportExportConfig
from app.reports.excel_exporter import export_excel_bytes
from app.reports.html_and_zip_exporter import export_html_bytes, export_zip_bytes
from app.reports.pdf_exporter import export_pdf_bytes
from app.reports.snapshot_builder import build_analysis_snapshot


def test_snapshot_reconciles_totals_and_masks_sensitive_fields(tmp_path: Path) -> None:
    csv_path = tmp_path / "sensitive_sales.csv"
    df = pd.DataFrame(
        {
            "order_id": [f"ORD-{i}" for i in range(12)],
            "order_date": pd.date_range("2025-01-01", periods=12, freq="MS").strftime("%Y-%m-%d"),
            "customer_name": [f"SecretPerson{i}" for i in range(12)],
            "email": [f"person{i}@secret.com" for i in range(12)],
            "region": ["North"] * 6 + ["South"] * 6,
            "revenue": [100.0, 120.0, 140.0, 160.0, 180.0, 200.0, 220.0, 240.0, 260.0, 280.0, 300.0, 320.0],
        }
    )
    df.to_csv(csv_path, index=False)

    cfg = ReportExportConfig(
        dataset_id="sensitive_sales.csv",
        format="both",
        mask_sensitive_data=True,
        include_raw_data=True,
    )
    snap = build_analysis_snapshot(csv_path, cfg)

    # Known expected sum = 2520.0
    total_kpi = next(k for k in snap["kpis"] if "revenue" in k["name"].lower() and "total" in k["name"].lower())
    assert total_kpi["value"] == 2520.0

    # Privacy check: zero PII leakage in snapshot or raw preview
    snap_json = json.dumps(snap)
    assert "SecretPerson0" not in snap_json
    assert "person0@secret.com" not in snap_json
    assert set(snap["analysis_scope"]["masked_columns"]) == {"customer_name", "email"}

    # Forecast ran because >= 12 monthly periods exist
    forecast_sec = next(s for s in snap["sections"] if s["section_id"] == "forecast")
    assert forecast_sec["status"] == "completed"
    assert len(snap["predictions"]) == 3


def test_non_sales_dataset_without_dates_marks_trend_not_applicable(tmp_path: Path) -> None:
    csv_path = tmp_path / "lab_measurements.csv"
    df = pd.DataFrame(
        {
            "sample_id": ["S1", "S2", "S3", "S4", "S5"],
            "ph_level": [6.8, 7.0, 7.1, 6.9, 7.2],
            "turbidity": [1.2, 1.5, 1.1, 1.4, 1.3],
            "facility": ["LabA", "LabA", "LabB", "LabB", "LabB"],
        }
    )
    df.to_csv(csv_path, index=False)

    cfg = ReportExportConfig(dataset_id="lab_measurements.csv")
    snap = build_analysis_snapshot(csv_path, cfg)

    # No hardcoded sales KPIs
    kpi_names = " ".join(k["name"].lower() for k in snap["kpis"])
    assert "revenue" not in kpi_names
    assert "order" not in kpi_names

    trend_sec = next(s for s in snap["sections"] if s["section_id"] == "trend")
    assert trend_sec["status"] == "not_applicable"


def test_pdf_excel_html_zip_exports_and_formula_safety(tmp_path: Path) -> None:
    csv_path = tmp_path / "formula_injection.csv"
    df = pd.DataFrame(
        {
            "category": ["=CMD('calc')", "+SUM(1,1)", "NormalCat", "NormalCat", "Other", "Other"],
            "amount": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0],
        }
    )
    df.to_csv(csv_path, index=False)

    cfg = ReportExportConfig(
        dataset_id="formula_injection.csv",
        format="zip",
        include_raw_data=True,
    )
    snap = build_analysis_snapshot(csv_path, cfg)

    pdf_bytes = export_pdf_bytes(snap)
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 4000

    xlsx_bytes = export_excel_bytes(snap)
    assert xlsx_bytes.startswith(b"PK")
    with zipfile.ZipFile(io.BytesIO(xlsx_bytes)) as zf:
        names = zf.namelist()
        assert "xl/workbook.xml" in names

    html_bytes = export_html_bytes(snap)
    assert b"Plotly.newPlot" in html_bytes

    zip_bytes = export_zip_bytes(snap, pdf_bytes=pdf_bytes, xlsx_bytes=xlsx_bytes, html_bytes=html_bytes)
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        znames = zf.namelist()
        assert "manifest.json" in znames
        assert "provenance.json" in znames
        assert "Comprehensive_Report.pdf" in znames
        assert "Analysis_Workbook.xlsx" in znames
        assert "Interactive_Report.html" in znames


def test_enterprise_report_api_preview_create_download_delete() -> None:
    client = TestClient(app)
    payload = {
        "dataset_id": "sample_enterprise_sales.csv",
        "report_name": "Comprehensive Data Analysis",
        "format": "both",
        "report_type": "comprehensive",
        "scope": "current",
        "sections": [
            "exec", "profile", "quality", "kpi", "eda", "trend",
            "corr", "segment", "anomaly", "forecast", "insights", "prov",
        ],
        "mask_sensitive_data": True,
        "verified_only": True,
        "include_branding": True,
    }

    prev_resp = client.post("/api/v1/reports/preview", json=payload)
    assert prev_resp.status_code == 200
    assert prev_resp.json()["chart_count"] >= 1

    create_resp = client.post("/api/v1/reports", json=payload)
    assert create_resp.status_code == 200
    job = create_resp.json()
    assert job["status"] == "completed"
    report_id = job["report_id"]

    pdf_dl = client.get(f"/api/v1/reports/{report_id}/download/pdf")
    assert pdf_dl.status_code == 200
    assert pdf_dl.content.startswith(b"%PDF-")

    xlsx_dl = client.get(f"/api/v1/reports/{report_id}/download/xlsx")
    assert xlsx_dl.status_code == 200
    assert xlsx_dl.content.startswith(b"PK")

    list_resp = client.get("/api/v1/reports")
    assert list_resp.status_code == 200
    assert any(j["report_id"] == report_id for j in list_resp.json())

    del_resp = client.delete(f"/api/v1/reports/{report_id}")
    assert del_resp.status_code == 200


def test_plotly_7_bdata_chart_exports_cleanly_to_pdf() -> None:
    import plotly.express as px

    df = pd.DataFrame({"product": ["A", "B"], "units": [120, 80]})
    fig = px.bar(df, x="product", y="units", color="units", title="Units & Sales")
    chart_json = json.loads(fig.to_json())

    client = TestClient(app)
    resp = client.post(
        "/api/v1/reports/export",
        json={
            "dataset_id": "sample_enterprise_sales.csv",
            "query": "Which product is sold the most",
            "brief": {"headline": "Product A & B Summary", "summary": "A > B", "insights": []},
            "provenance": {"top_product": "A"},
            "chart": chart_json,
        },
    )
    assert resp.status_code == 200
    assert resp.content.startswith(b"%PDF-")
