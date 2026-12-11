"""Interactive HTML Exporter & Complete ZIP Analysis Package Builder (Sections 8 & 12)."""

from __future__ import annotations

import hashlib
import html
import io
import json
import zipfile
from pathlib import Path
from typing import Any


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def export_html_bytes(snapshot: dict[str, Any], output_path: Path | None = None) -> bytes:
    """Render an interactive standalone HTML report preserving Plotly JSON charts safely."""
    meta = snapshot.get("metadata") or {}
    exec_sum = snapshot.get("executive_summary") or {}
    dq = snapshot.get("data_quality") or {}
    charts = snapshot.get("charts") or []
    kpis = snapshot.get("kpis") or []
    provenance = snapshot.get("provenance") or []

    title = html.escape(str(meta.get("report_name", "ADA Report")))
    dataset = html.escape(str(meta.get("dataset_id", "")))
    report_id = html.escape(str(snapshot.get("report_id", "")))
    summary = html.escape(str(exec_sum.get("summary", "")))

    kpi_cards_html = "\n".join(
        f"""
        <div class="kpi-card">
          <div class="kpi-label">{html.escape(str(k['name']))}</div>
          <div class="kpi-value">{html.escape(str(k['display_value']))}</div>
          <div class="kpi-meta">{html.escape(str(k['metric_id']))} · {html.escape(str(k['formula']))}</div>
        </div>
        """
        for k in kpis[:6]
    )

    chart_blocks_html = []
    chart_scripts = []
    for ch in charts:
        cid = html.escape(str(ch["chart_id"]))
        ctitle = html.escape(str(ch["title"]))
        cinterp = html.escape(str(ch.get("interpretation", "")))
        spec_json = json.dumps(ch["plotly_spec"]).replace("</", "<\\/")
        chart_blocks_html.append(
            f"""
            <div class="card">
              <h3>{cid}: {ctitle}</h3>
              <div id="plot_{cid}" style="width:100%;height:360px;"></div>
              <p class="caption">{cinterp}</p>
            </div>
            """
        )
        chart_scripts.append(
            f"(function(){{ var s = {spec_json}; Plotly.newPlot('plot_{cid}', s.data || [], Object.assign({{margin:{{t:40,r:20,b:45,l:55}}, paper_bgcolor:'#ffffff', plot_bgcolor:'#f8fafc'}}, s.layout || {{}}), {{responsive:true, displaylogo:false}}); }})();"
        )

    prov_rows_html = "\n".join(
        f"<tr><td><code>{html.escape(str(p['metric_id']))}</code></td>"
        f"<td>{html.escape(str(p['name']))}</td>"
        f"<td><code>{html.escape(str(p['expression']))}</code></td>"
        f"<td><strong>{html.escape(str(p['formatted_value']))}</strong></td>"
        f"<td>{html.escape(str(p['validation_status']))}</td></tr>"
        for p in provenance
    )

    doc_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{title} — ADA Interactive Report</title>
  <script src="https://cdn.plot.ly/plotly-2.35.3.min.js"></script>
  <style>
    body {{ font-family: Inter, system-ui, -apple-system, sans-serif; background:#f1f5f9; color:#0f172a; margin:0; padding:32px; }}
    .container {{ max-width:1120px; margin:0 auto; }}
    .header {{ background:#123456; color:#fff; padding:28px 32px; border-radius:14px; margin-bottom:24px; }}
    .header h1 {{ margin:0 0 6px 0; font-size:24px; }}
    .header p {{ margin:0; opacity:0.85; font-size:13px; }}
    .kpi-grid {{ display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:14px; margin-bottom:24px; }}
    .kpi-card {{ background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:16px; }}
    .kpi-label {{ font-size:12px; color:#64748b; font-weight:600; }}
    .kpi-value {{ font-size:22px; font-weight:700; color:#123456; margin:6px 0; }}
    .kpi-meta {{ font-size:11px; color:#047857; font-family:monospace; }}
    .card {{ background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:20px; margin-bottom:20px; }}
    .caption {{ font-size:12.5px; color:#475569; margin-top:8px; }}
    table {{ width:100%; border-collapse:collapse; font-size:13px; }}
    th, td {{ border:1px solid #cbd5e1; padding:8px 10px; text-align:left; }}
    th {{ background:#123456; color:#fff; }}
    tr:nth-child(even) td {{ background:#f8fafc; }}
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>{title}</h1>
      <p>Report ID: {report_id} · Dataset: {dataset} · Data Quality: {dq.get('overall_score', 0)}/100 (Grade {html.escape(str(dq.get('grade', '-')))})</p>
    </div>
    <div class="card">
      <h2>Executive Summary</h2>
      <p>{summary}</p>
    </div>
    <div class="kpi-grid">{kpi_cards_html}</div>
    {''.join(chart_blocks_html)}
    <div class="card">
      <h2>Mathematical Provenance Registry</h2>
      <table>
        <thead><tr><th>ID</th><th>Metric</th><th>Expression</th><th>Value</th><th>Status</th></tr></thead>
        <tbody>{prov_rows_html}</tbody>
      </table>
    </div>
  </div>
  <script>{''.join(chart_scripts)}</script>
</body>
</html>"""

    raw_bytes = doc_html.encode("utf-8")
    if output_path:
        output_path.write_bytes(raw_bytes)
    return raw_bytes


def export_zip_bytes(
    snapshot: dict[str, Any],
    *,
    pdf_bytes: bytes | None = None,
    xlsx_bytes: bytes | None = None,
    html_bytes: bytes | None = None,
    output_path: Path | None = None,
) -> bytes:
    """Package permitted artifacts + SHA-256 manifest.json into an auditable ZIP bundle."""
    buf = io.BytesIO()
    manifest_files: list[dict[str, Any]] = []

    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        def _add_file(arcname: str, data: bytes) -> None:
            zf.writestr(arcname, data)
            manifest_files.append(
                {
                    "path": arcname,
                    "size_bytes": len(data),
                    "sha256": _sha256_bytes(data),
                }
            )

        if pdf_bytes:
            _add_file("Comprehensive_Report.pdf", pdf_bytes)
        if xlsx_bytes:
            _add_file("Analysis_Workbook.xlsx", xlsx_bytes)
        if html_bytes:
            _add_file("Interactive_Report.html", html_bytes)

        _add_file(
            "provenance.json",
            json.dumps(snapshot.get("provenance", []), indent=2, default=str).encode("utf-8"),
        )
        clean_snapshot = {k: v for k, v in snapshot.items() if k != "_dataframe_preview"}
        _add_file(
            "analysis_results.json",
            json.dumps(clean_snapshot, indent=2, default=str).encode("utf-8"),
        )

        for ch in snapshot.get("charts", []):
            _add_file(
                f"charts/{ch['chart_id']}.plotly.json",
                json.dumps(ch["plotly_spec"], indent=2, default=str).encode("utf-8"),
            )

        ex_meta = snapshot.get("execution_metadata") or {}
        if ex_meta.get("executed_code"):
            _add_file("technical/analysis.py", str(ex_meta["executed_code"]).encode("utf-8"))
        if ex_meta.get("sanitized_events"):
            _add_file(
                "technical/execution_log.json",
                json.dumps(ex_meta["sanitized_events"], indent=2, default=str).encode("utf-8"),
            )

        manifest = {
            "report_id": snapshot.get("report_id"),
            "snapshot_id": snapshot.get("snapshot_id"),
            "report_version": snapshot.get("report_version", 1),
            "generated_at": (snapshot.get("metadata") or {}).get("generated_at"),
            "validation_status": snapshot.get("validation_status"),
            "privacy_policy": {
                "mask_sensitive_data": (snapshot.get("export_configuration") or {}).get("mask_sensitive_data", True),
                "verified_only": (snapshot.get("export_configuration") or {}).get("verified_only", True),
            },
            "files": manifest_files,
        }
        zf.writestr("manifest.json", json.dumps(manifest, indent=2))

    zip_data = buf.getvalue()
    if output_path:
        output_path.write_bytes(zip_data)
    return zip_data
