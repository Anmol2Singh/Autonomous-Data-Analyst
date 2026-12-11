"""Multi-Sheet Enterprise Excel Workbook Generator using XlsxWriter."""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import xlsxwriter


def _safe_write(ws: Any, row: int, col: int, val: Any, fmt: Any = None) -> None:
    """Write cell safely, preventing formula injection for untrusted strings."""
    if val is None:
        ws.write_blank(row, col, None, fmt)
    elif isinstance(val, bool):
        ws.write_boolean(row, col, val, fmt)
    elif isinstance(val, (int, float)):
        ws.write_number(row, col, val, fmt)
    else:
        s = str(val)
        if len(s) > 32000:
            s = s[:31997] + "..."
        ws.write_string(row, col, s, fmt)


def export_excel_bytes(snapshot: dict[str, Any], output_path: Path | None = None) -> bytes:
    """Generate a genuine multi-sheet XLSX workbook with native charts, formulas, and links."""
    buf = io.BytesIO()
    target: Any = str(output_path) if output_path else buf
    wb = xlsxwriter.Workbook(target, {"in_memory": output_path is None, "nan_inf_to_errors": True})

    # --- Formats ---
    f_title = wb.add_format({"bold": True, "font_size": 16, "font_color": "#123456"})
    f_subtitle = wb.add_format({"font_size": 10, "font_color": "#64748b"})
    f_sec_hdr = wb.add_format({"bold": True, "font_size": 12, "font_color": "#0d9488", "bottom": 1, "bottom_color": "#cbd5e1"})
    f_tbl_hdr = wb.add_format({"bold": True, "font_size": 10, "font_color": "#ffffff", "bg_color": "#123456", "border": 1, "border_color": "#cbd5e1", "text_wrap": True, "valign": "vcenter"})
    f_cell = wb.add_format({"font_size": 10, "border": 1, "border_color": "#e2e8f0", "valign": "top"})
    f_cell_alt = wb.add_format({"font_size": 10, "border": 1, "border_color": "#e2e8f0", "bg_color": "#f8fafc", "valign": "top"})
    f_num = wb.add_format({"font_size": 10, "border": 1, "border_color": "#e2e8f0", "num_format": "#,##0.00"})
    f_pct = wb.add_format({"font_size": 10, "border": 1, "border_color": "#e2e8f0", "num_format": "0.00%"})
    f_kpi_lbl = wb.add_format({"bold": True, "font_size": 9, "font_color": "#64748b", "bg_color": "#f1f5f9", "border": 1, "border_color": "#cbd5e1"})
    f_kpi_val = wb.add_format({"bold": True, "font_size": 14, "font_color": "#123456", "bg_color": "#f8fafc", "border": 1, "border_color": "#cbd5e1"})
    f_input = wb.add_format({"bold": True, "font_size": 10, "font_color": "#1d4ed8", "bg_color": "#fef9c3", "border": 1, "border_color": "#94a3b8", "num_format": "0.00%"})
    f_link = wb.add_format({"font_size": 10, "font_color": "#0369a1", "underline": 1, "border": 1, "border_color": "#e2e8f0"})

    meta = snapshot.get("metadata") or {}
    scope = snapshot.get("analysis_scope") or {}
    sec_map = {s["section_id"]: s for s in snapshot.get("sections", [])}
    created_sheets: list[tuple[str, str]] = []

    def write_table_sheet(
        sheet_name: str,
        purpose: str,
        title: str,
        headers: list[str],
        rows: list[list[Any]],
        col_widths: list[int] | None = None,
    ) -> Any:
        ws = wb.add_worksheet(sheet_name)
        created_sheets.append((sheet_name, purpose))
        ws.write_string(0, 0, title, f_title)
        ws.write_string(1, 0, f"Report ID: {snapshot.get('report_id', '')} | Dataset: {meta.get('dataset_id', '')}", f_subtitle)

        start_row = 3
        for c_i, h in enumerate(headers):
            ws.write_string(start_row, c_i, h, f_tbl_hdr)
        ws.set_row(start_row, 22)

        for r_i, row_vals in enumerate(rows):
            fmt = f_cell_alt if r_i % 2 == 1 else f_cell
            for c_i, val in enumerate(row_vals):
                _safe_write(ws, start_row + 1 + r_i, c_i, val, fmt)

        if rows:
            ws.autofilter(start_row, 0, start_row + len(rows), len(headers) - 1)
        ws.freeze_panes(start_row + 1, 0)

        for c_i, h in enumerate(headers):
            width = col_widths[c_i] if col_widths and c_i < len(col_widths) else max(14, min(42, len(h) + 8))
            ws.set_column(c_i, c_i, width)
        return ws

    # Create Index & Dashboard placeholders first so they appear at tabs 0 and 1
    ws_index = wb.add_worksheet("00_Report_Index")
    ws_dash = wb.add_worksheet("01_Dashboard")

    # 02_Executive_Summary
    if sec_map.get("exec", {}).get("status") == "completed":
        exec_d = snapshot.get("executive_summary") or {}
        ws_exec = wb.add_worksheet("02_Executive_Summary")
        created_sheets.append(("02_Executive_Summary", "Management summary & validation status"))
        ws_exec.write_string(0, 0, exec_d.get("headline", "Executive Summary"), f_title)
        ws_exec.write_string(2, 0, "Summary", f_sec_hdr)
        ws_exec.write_string(3, 0, exec_d.get("summary", ""), f_cell)
        ws_exec.set_column(0, 0, 28)
        ws_exec.set_column(1, 1, 80)
        ws_exec.write_string(5, 0, "Validation Status", f_tbl_hdr)
        ws_exec.write_string(5, 1, str(exec_d.get("validation_status", "Validated")), f_cell)
        ws_exec.write_string(6, 0, "Oversight Status", f_tbl_hdr)
        ws_exec.write_string(6, 1, str(meta.get("oversight_status", "pending_review")).upper(), f_cell)

    # 03_Dataset_Profile
    ds_prof = (snapshot.get("dataset_profiles") or [{}])[0]
    if sec_map.get("profile", {}).get("status") == "completed":
        write_table_sheet(
            "03_Dataset_Profile",
            "Column schema, analytical roles, and bounds",
            "Dataset Overview & Schema Profile",
            ["Column", "Data Type", "Analytical Role", "Distinct Values", "Missing Count", "Missing %", "Bounds", "Masked"],
            [
                [c["name"], c["dtype"], c["analytical_role"], c["unique_values"], c["missing_count"], c["missing_pct"], c["bounds"], "Yes" if c["masked"] else "No"]
                for c in ds_prof.get("columns", [])
            ],
            [24, 14, 18, 15, 14, 12, 26, 10],
        )

    # 04_Data_Quality
    dq = snapshot.get("data_quality") or {}
    if sec_map.get("quality", {}).get("status") == "completed":
        dq_rows = [[d["name"], d["score"] if d["score"] is not None else "Unavailable", d["status"].upper(), d["detail"]] for d in dq.get("dimensions", [])]
        write_table_sheet(
            "04_Data_Quality",
            "Composite readiness dimensions & quality issue register",
            f"Data Quality Assessment (Score: {dq.get('overall_score', 0)}/100 · Grade {dq.get('grade', '-')})",
            ["Dimension", "Score", "Status", "Detail"],
            dq_rows,
            [22, 14, 14, 65],
        )

    # 05_Raw_Data (Optional, permission-gated)
    raw_preview = snapshot.get("_dataframe_preview") or []
    if raw_preview:
        headers_raw = list(raw_preview[0].keys())
        rows_raw = [[r.get(h) for h in headers_raw] for r in raw_preview]
        write_table_sheet(
            "05_Raw_Data",
            "Permitted dataset records (masked per privacy policy)",
            "Dataset Records Snapshot",
            headers_raw,
            rows_raw,
        )

    # 08_KPI_Analysis
    if snapshot.get("kpis"):
        write_table_sheet(
            "08_KPI_Analysis",
            "Domain-aware KPIs, formulas, and provenance IDs",
            "Key Performance Indicators",
            ["Metric ID", "KPI Name", "Exact Value", "Display Value", "Unit", "Expression", "Definition"],
            [
                [k["metric_id"], k["name"], k["value"], k["display_value"], k["unit"], k["formula"], k["definition"]]
                for k in snapshot["kpis"]
            ],
            [12, 26, 16, 18, 12, 26, 48],
        )

    # 09_Descriptive_Stats
    if snapshot.get("descriptive_statistics"):
        write_table_sheet(
            "09_Descriptive_Stats",
            "Column-level statistical summary",
            "Descriptive Statistics",
            ["Column", "Count", "Missing", "Mean", "Median", "Mode", "Std Dev", "Min", "Q25", "Q75", "Max", "IQR", "Skewness", "Kurtosis"],
            [
                [d["column"], d["count"], d["missing"], d["mean"], d["median"], d["mode"], d["std"], d["min"], d["q25"], d["q75"], d["max"], d["iqr"], d["skewness"], d["kurtosis"]]
                for d in snapshot["descriptive_statistics"]
            ],
        )

    # 10_Frequency_Analysis
    if snapshot.get("exploratory_analysis"):
        freq_rows: list[list[Any]] = []
        for ft in snapshot["exploratory_analysis"]:
            for r in ft["rows"]:
                freq_rows.append([ft["column"], r["category"], r["count"], r["share_pct"]])
        if freq_rows:
            write_table_sheet(
                "10_Frequency_Analysis",
                "Categorical frequency tables with Top-N + Other reconciliation",
                "Categorical Frequency Analysis",
                ["Column", "Category", "Count", "Share (%)"],
                freq_rows,
                [22, 26, 14, 14],
            )

    # 11_Trend_Analysis + Native Line Chart
    ta = snapshot.get("trend_analysis") or {}
    trend_row_count = 0
    if ta.get("rows"):
        trend_row_count = len(ta["rows"])
        ws_trend = write_table_sheet(
            "11_Trend_Analysis",
            "Period-over-period trend & cumulative series",
            f"Trend Analysis ({ta.get('grain', '')} · {ta.get('metric', '')})",
            ["Period", "Value", "Prior Value", "Growth (%)", "3-Period Rolling Avg", "Cumulative"],
            [
                [r["period"], r["value"], r["prev_value"], r["growth_pct"], r["rolling_avg_3"], r["cumulative"]]
                for r in ta["rows"]
            ],
            [16, 16, 16, 14, 22, 18],
        )
        chart_trend = wb.add_chart({"type": "line"})
        chart_trend.add_series({
            "name": ta.get("metric", "Value"),
            "categories": ["11_Trend_Analysis", 4, 0, 3 + trend_row_count, 0],
            "values": ["11_Trend_Analysis", 4, 1, 3 + trend_row_count, 1],
            "line": {"color": "#123456", "width": 2.25},
        })
        chart_trend.set_title({"name": f"{ta.get('metric', 'Metric')} Trend"})
        chart_trend.set_size({"width": 560, "height": 300})
        ws_trend.insert_chart(3, 7, chart_trend)

    # 12_Correlation_Matrix + Conditional Heatmap
    ca = snapshot.get("correlation_analysis") or {}
    if ca.get("columns") and ca.get("matrix"):
        cols_c = ca["columns"]
        mat_rows = [[r_col] + [ca["matrix"][r_col].get(c_col) for c_col in cols_c] for r_col in cols_c]
        ws_corr = write_table_sheet(
            "12_Correlation_Matrix",
            "Pearson correlation matrix heatmap",
            "Correlation Matrix (Pearson r)",
            ["Variable"] + cols_c,
            mat_rows,
        )
        ws_corr.conditional_format(4, 1, 3 + len(cols_c), len(cols_c), {
            "type": "3_color_scale",
            "min_color": "#ef4444",
            "mid_color": "#ffffff",
            "max_color": "#0d9488",
            "min_value": -1,
            "mid_value": 0,
            "max_value": 1,
        })

    # 13_Segmentation + Native Bar Chart
    segs = snapshot.get("segment_analysis") or []
    seg_first_rows = 0
    if segs:
        seg_rows_all: list[list[Any]] = []
        for s in segs:
            for r in s["rows"]:
                seg_rows_all.append([s["dimension"], r["rank"], r["segment"], r["count"], r["total"], r["average"], r["share_pct"]])
        seg_first_rows = len(segs[0]["rows"])
        ws_seg = write_table_sheet(
            "13_Segmentation",
            "Group performance, rankings & share %",
            "Segmentation & Comparative Analysis",
            ["Dimension", "Rank", "Segment", "Records", "Total", "Average", "Share (%)"],
            seg_rows_all,
            [18, 8, 24, 12, 16, 16, 12],
        )
        if seg_first_rows > 0:
            chart_seg = wb.add_chart({"type": "bar"})
            chart_seg.add_series({
                "name": segs[0]["metric"],
                "categories": ["13_Segmentation", 4, 2, 3 + seg_first_rows, 2],
                "values": ["13_Segmentation", 4, 4, 3 + seg_first_rows, 4],
                "fill": {"color": "#0d9488"},
            })
            chart_seg.set_title({"name": f"{segs[0]['metric']} by {segs[0]['dimension']}"})
            chart_seg.set_size({"width": 520, "height": 300})
            ws_seg.insert_chart(3, 8, chart_seg)

    # 14_Anomaly_Register
    if snapshot.get("anomalies"):
        write_table_sheet(
            "14_Anomaly_Register",
            "IQR and Z-score flagged observations",
            "Anomaly & Outlier Register",
            ["Record ID", "Metric", "Method", "Observed", "Expected Range", "Z-Score", "Severity", "Note"],
            [
                [a["record_id"], a["metric"], a["method"], a["observed_value"], a["expected_range"], a["z_score"], a["severity"], a["note"]]
                for a in snapshot["anomalies"]
            ],
        )

    # 15_Forecast & 16_Model_Evaluation
    if snapshot.get("predictions"):
        write_table_sheet(
            "15_Forecast",
            "Point forecasts & 95% indicative bounds",
            "Forecast Results",
            ["Horizon Period", "Predicted Value", "Lower 95% Bound", "Upper 95% Bound"],
            [[p["period"], p["predicted_value"], p["lower_95"], p["upper_95"]] for p in snapshot["predictions"]],
        )
    if snapshot.get("model_evaluation"):
        me = snapshot["model_evaluation"]
        write_table_sheet(
            "16_Model_Evaluation",
            "Holdout backtest & naive baseline metrics",
            "Model Evaluation",
            ["Metric", "Value"],
            [[k, v] for k, v in me.items()],
            [28, 55],
        )

    # 17_Hypothesis_Tests
    if snapshot.get("hypothesis_tests"):
        write_table_sheet(
            "17_Hypothesis_Tests",
            "Statistical test results & p-values",
            "Hypothesis Tests",
            ["Hypothesis", "Method", "Statistic", "p-value", "Sample Size", "Conclusion"],
            [[h["hypothesis"], h["method"], h["statistic"], h["p_value"], h["sample_size"], h["conclusion"]] for h in snapshot["hypothesis_tests"]],
        )

    # 18_Scenario_Analysis (Live Editable Excel Formulas!)
    scen = snapshot.get("scenarios") or {}
    if scen.get("cases"):
        ws_scen = wb.add_worksheet("18_Scenario_Analysis")
        created_sheets.append(("18_Scenario_Analysis", "Editable what-if assumptions with live formulas"))
        ws_scen.write_string(0, 0, "What-If Scenario Analysis (Editable Assumptions)", f_title)
        ws_scen.write_string(1, 0, "Edit yellow input cells (Growth % and Target Margin %) to recalculate projections live in Excel.", f_subtitle)

        ws_scen.write_string(3, 0, f"Baseline {scen.get('primary_metric_name', 'Metric')}", f_tbl_hdr)
        ws_scen.write_number(3, 1, float(scen.get("baseline_value", 0.0)), f_num)
        ws_scen.write_string(4, 0, "Baseline Margin", f_tbl_hdr)
        ws_scen.write_number(4, 1, float(scen.get("baseline_margin", 0.18)), f_pct)

        headers_sc = ["Parameter", "Conservative", "Moderate", "Optimistic"]
        for c_i, h in enumerate(headers_sc):
            ws_scen.write_string(6, c_i, h, f_tbl_hdr)

        ws_scen.write_string(7, 0, "Assumed Growth Rate (%)", f_cell)
        ws_scen.write_string(8, 0, "Target Margin (%)", f_cell)
        ws_scen.write_string(9, 0, "Projected Value (Formula)", f_cell_alt)
        ws_scen.write_string(10, 0, "Projected Margin Contribution (Formula)", f_cell_alt)

        for idx, case in enumerate(scen["cases"][:3], start=1):
            col_letter = chr(ord("A") + idx)
            ws_scen.write_number(7, idx, float(case["growth_rate"]), f_input)
            ws_scen.write_number(8, idx, float(case["target_margin"]), f_input)
            ws_scen.write_formula(9, idx, f"=$B$4*(1+{col_letter}8)", f_num)
            ws_scen.write_formula(10, idx, f"={col_letter}10*{col_letter}9", f_num)
        ws_scen.set_column(0, 0, 34)
        ws_scen.set_column(1, 3, 18)

    # 19_AI_Insights
    if snapshot.get("insights"):
        write_table_sheet(
            "19_AI_Insights",
            "Evidence-backed findings register",
            "Verified AI Insights",
            ["Insight ID", "Title", "Category", "Statement", "Severity", "Validation", "Provenance Refs"],
            [
                [i["insight_id"], i["title"], i["category"], i["statement"], i["severity"], i["validation_status"], ", ".join(i.get("provenance_refs") or [])]
                for i in snapshot["insights"]
            ],
        )

    # 20_Recommendations
    if snapshot.get("recommendations"):
        write_table_sheet(
            "20_Recommendations",
            "Prioritized action tracker",
            "Business Recommendations & Action Plan",
            ["Priority", "Recommended Action", "Supporting Finding", "Suggested Owner", "Timeline", "Success Metric"],
            [
                [r["priority"], r["action"], r["supporting_finding"], r["suggested_owner"], r["timeline"], r["success_metric"]]
                for r in snapshot["recommendations"]
            ],
        )

    # 21_Provenance
    write_table_sheet(
        "21_Provenance",
        "Immutable calculation registry",
        "Mathematical Provenance Registry",
        ["Metric ID", "Metric Name", "Source Columns", "Formula / Expression", "Exact Value", "Display Value", "Unit", "Observations", "Validation"],
        [
            [p["metric_id"], p["name"], ", ".join(p["source_columns"]), p["expression"], p["exact_value"], p["formatted_value"], p["unit"], p["observation_count"], p["validation_status"]]
            for p in snapshot.get("provenance", [])
        ],
    )

    # 22_Execution_Log (optional)
    ex_meta = snapshot.get("execution_metadata") or {}
    if ex_meta.get("sanitized_events"):
        write_table_sheet(
            "22_Execution_Log",
            "Sanitized multi-agent telemetry events",
            "Execution Audit Log",
            ["Stage", "Status", "Timestamp (ms)", "Message"],
            [[e.get("stage"), e.get("status"), e.get("timestamp_ms"), e.get("message")] for e in ex_meta["sanitized_events"]],
        )

    # 23_Methodology
    meth = snapshot.get("methodology") or {}
    meth_rows = [[k.replace("_", " ").title(), v] for k, v in meth.items()]
    for idx, lim in enumerate(snapshot.get("limitations", []), start=1):
        meth_rows.append([f"Limitation {idx}", lim])
    write_table_sheet(
        "23_Methodology",
        "Methods, assumptions, limitations & security audit",
        "Methodology & Limitations",
        ["Topic", "Details"],
        meth_rows,
        [28, 75],
    )

    # 24_Data_Dictionary
    write_table_sheet(
        "24_Data_Dictionary",
        "Zero-shot inferred schema dictionary",
        "Data Dictionary",
        ["Field", "Data Type", "Analytical Role", "Distinct", "Missing %", "Bounds"],
        [[c["name"], c["dtype"], c["analytical_role"], c["unique_values"], c["missing_pct"], c["bounds"]] for c in ds_prof.get("columns", [])],
    )

    # --- Populate 01_Dashboard ---
    created_sheets.insert(0, ("01_Dashboard", "KPI cards, alerts, and native charts"))
    ws_dash.write_string(0, 0, f"ADA — {meta.get('report_name', 'Analytics Dashboard')}", f_title)
    ws_dash.write_string(1, 0, f"Dataset: {meta.get('dataset_id', '')} | Quality Score: {dq.get('overall_score', 0)}/100 | Report ID: {snapshot.get('report_id', '')}", f_subtitle)

    kpis_top = (snapshot.get("kpis") or [])[:4]
    for idx, kpi in enumerate(kpis_top):
        col = idx * 2
        ws_dash.write_string(3, col, kpi["name"], f_kpi_lbl)
        ws_dash.write_string(4, col, str(kpi["display_value"]), f_kpi_val)
        ws_dash.set_column(col, col, 22)

    if trend_row_count > 0:
        d_line = wb.add_chart({"type": "line"})
        d_line.add_series({
            "name": ta.get("metric", "Trend"),
            "categories": ["11_Trend_Analysis", 4, 0, 3 + trend_row_count, 0],
            "values": ["11_Trend_Analysis", 4, 1, 3 + trend_row_count, 1],
            "line": {"color": "#123456", "width": 2.25},
        })
        d_line.set_title({"name": f"{ta.get('metric', 'Metric')} Trend"})
        d_line.set_size({"width": 540, "height": 270})
        ws_dash.insert_chart(6, 0, d_line)

    if seg_first_rows > 0:
        d_bar = wb.add_chart({"type": "bar"})
        d_bar.add_series({
            "name": segs[0]["metric"],
            "categories": ["13_Segmentation", 4, 2, 3 + seg_first_rows, 2],
            "values": ["13_Segmentation", 4, 4, 3 + seg_first_rows, 4],
            "fill": {"color": "#0d9488"},
        })
        d_bar.set_title({"name": f"{segs[0]['metric']} by {segs[0]['dimension']}"})
        d_bar.set_size({"width": 460, "height": 270})
        ws_dash.insert_chart(6, 5, d_bar)

    # --- Populate 00_Report_Index with Internal Hyperlinks ---
    ws_index.write_string(0, 0, "ADA — Verified Intelligence Workbook Index", f_title)
    ws_index.write_string(1, 0, f"Report ID: {snapshot.get('report_id', '')} | Snapshot: {snapshot.get('snapshot_id', '')} | Validation: {snapshot.get('validation_status', '')}", f_subtitle)

    ws_index.write_string(3, 0, "Sheet Name", f_tbl_hdr)
    ws_index.write_string(3, 1, "Purpose", f_tbl_hdr)
    ws_index.write_string(3, 2, "Navigate", f_tbl_hdr)
    for idx, (s_name, s_purpose) in enumerate(created_sheets, start=4):
        ws_index.write_string(idx, 0, s_name, f_cell)
        ws_index.write_string(idx, 1, s_purpose, f_cell)
        ws_index.write_url(idx, 2, f"internal:'{s_name}'!A1", f_link, string=f"Open {s_name}")

    sec_start = 6 + len(created_sheets)
    ws_index.write_string(sec_start, 0, "Section Coverage Status", f_sec_hdr)
    ws_index.write_string(sec_start + 1, 0, "Section", f_tbl_hdr)
    ws_index.write_string(sec_start + 1, 1, "Status", f_tbl_hdr)
    ws_index.write_string(sec_start + 1, 2, "Reason / Note", f_tbl_hdr)
    for i, sec in enumerate(snapshot.get("sections", []), start=sec_start + 2):
        ws_index.write_string(i, 0, sec["title"], f_cell)
        ws_index.write_string(i, 1, sec["status"].upper(), f_cell)
        ws_index.write_string(i, 2, sec.get("reason") or "Included", f_cell)

    ws_index.set_column(0, 0, 26)
    ws_index.set_column(1, 1, 48)
    ws_index.set_column(2, 2, 34)

    wb.close()
    if output_path:
        return output_path.read_bytes()
    buf.seek(0)
    return buf.read()
