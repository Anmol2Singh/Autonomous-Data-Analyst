"""Modular ReportLab PDF Report Generator with embedded Plotly-to-Matplotlib charts."""

from __future__ import annotations

import io
import json
from datetime import datetime, timezone
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import LETTER  # noqa: E402
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import inch  # noqa: E402
from reportlab.platypus import (  # noqa: E402
    Image,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.core.plotly_utils import decode_plotly_value  # noqa: E402


def _esc(text: Any) -> str:
    s = str(text if text is not None else "")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _render_plotly_json_to_png(chart: dict[str, Any]) -> bytes | None:
    """Render standard Plotly JSON traces into a clean high-DPI PNG buffer."""
    chart = decode_plotly_value(chart)
    traces = chart.get("data") or []
    if not isinstance(traces, list) or not traces:
        return None

    layout = chart.get("layout") or {}
    title_obj = layout.get("title", "")
    title_text = title_obj.get("text", "") if isinstance(title_obj, dict) else str(title_obj or "")

    fig, ax = plt.subplots(figsize=(7.2, 3.8), dpi=180)
    fig.patch.set_facecolor("#ffffff")
    ax.set_facecolor("#f8fafc")
    palette = ["#0284c7", "#10b981", "#6366f1", "#f59e0b", "#ec4899"]

    plotted = False
    for idx, trace in enumerate(traces[:6]):
        t_type = str(trace.get("type", "scatter")).lower()
        name = str(trace.get("name") or f"Series {idx + 1}")
        color = palette[idx % len(palette)]

        if t_type == "pie":
            labels = trace.get("labels") or []
            values = trace.get("values") or []
            if labels and values:
                ax.pie(values, labels=[str(l) for l in labels], autopct="%1.1f%%", startangle=90)
                ax.axis("equal")
                plotted = True
                break
        elif t_type == "bar":
            x = trace.get("x") or []
            y = trace.get("y") or []
            orient = str(trace.get("orientation", "v")).lower()
            if isinstance(x, list) and isinstance(y, list) and x and y:
                if orient == "h":
                    y_labels = [str(v)[:20] for v in y]
                    positions = list(range(len(y_labels)))
                    ax.barh(positions, x, label=name, color=color, alpha=0.88)
                    ax.set_yticks(positions)
                    ax.set_yticklabels(y_labels, fontsize=8)
                else:
                    x_labels = [str(v)[:20] for v in x]
                    positions = list(range(len(x_labels)))
                    ax.bar(positions, y, label=name, color=color, alpha=0.88)
                    ax.set_xticks(positions)
                    ax.set_xticklabels(x_labels, rotation=25, ha="right", fontsize=8)
                plotted = True
        elif t_type == "histogram":
            x = trace.get("x") or []
            if x:
                ax.hist(x, bins=min(20, max(5, len(x) // 3)), color=color, alpha=0.82, label=name)
                plotted = True
        else:
            x = trace.get("x") or []
            y = trace.get("y") or []
            mode = str(trace.get("mode", "lines+markers"))
            if x and y:
                if "lines" in mode:
                    ax.plot(x, y, marker="o" if "markers" in mode else None, label=name, color=color, linewidth=2)
                else:
                    ax.scatter(x, y, label=name, color=color, alpha=0.85)
                if len(x) <= 15:
                    plt.xticks(rotation=25, ha="right", fontsize=8)
                plotted = True

    if not plotted:
        plt.close(fig)
        return None

    if title_text:
        ax.set_title(title_text, fontsize=11, fontweight="bold", color="#0f172a", pad=10)

    xaxis = layout.get("xaxis") or {}
    yaxis = layout.get("yaxis") or {}
    x_title = xaxis.get("title", {})
    y_title = yaxis.get("title", {})
    if isinstance(x_title, dict) and x_title.get("text"):
        ax.set_xlabel(str(x_title["text"]), fontsize=9, color="#334155")
    if isinstance(y_title, dict) and y_title.get("text"):
        ax.set_ylabel(str(y_title["text"]), fontsize=9, color="#334155")

    ax.grid(True, linestyle="--", alpha=0.35, color="#cbd5e1")
    if len(traces) > 1:
        ax.legend(fontsize=8, frameon=True)

    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=180)
    plt.close(fig)
    buf.seek(0)
    return buf.read()


def generate_pdf_report(
    *,
    dataset_id: str,
    query: str,
    brief: dict[str, Any],
    provenance: dict[str, Any],
    chart: dict[str, Any] | None = None,
    readiness: dict[str, Any] | None = None,
    anomalies: list[dict[str, Any]] | None = None,
    oversight_status: str = "pending_review",
    reviewer_note: str = "",
) -> bytes:
    """Build an enterprise executive PDF report in memory and return PDF bytes."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title=brief.get("headline", "Autonomous Data Analyst Report"),
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ADATitle",
        parent=styles["Heading1"],
        fontSize=18,
        leading=22,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=6,
    )
    subtitle_style = ParagraphStyle(
        "ADASubtitle",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    )
    section_style = ParagraphStyle(
        "ADASection",
        parent=styles["Heading2"],
        fontSize=12,
        leading=15,
        textColor=colors.HexColor("#0369a1"),
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "ADABody",
        parent=styles["Normal"],
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#1e293b"),
        spaceAfter=6,
    )
    small_style = ParagraphStyle(
        "ADASmall",
        parent=styles["Normal"],
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor("#334155"),
    )

    story: list[Any] = []
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    # 1. Header
    story.append(Paragraph("Autonomous Data Analyst (ADA) — Executive Report", subtitle_style))
    story.append(Paragraph(_esc(brief.get("headline", "Analytical Intelligence Brief")), title_style))
    meta_text = (
        f"<b>Dataset:</b> {_esc(dataset_id)} &nbsp;|&nbsp; "
        f"<b>Generated:</b> {now_str} &nbsp;|&nbsp; "
        f"<b>Oversight:</b> {_esc(oversight_status.upper())}"
    )
    story.append(Paragraph(meta_text, subtitle_style))
    story.append(Paragraph(f"<b>Analytical Query:</b> {_esc(query)}", body_style))
    if reviewer_note:
        story.append(Paragraph(f"<b>Human Reviewer Note:</b> {_esc(reviewer_note)}", body_style))
    story.append(Spacer(1, 6))

    # 2. Executive Summary
    story.append(Paragraph("Executive Summary", section_style))
    story.append(Paragraph(_esc(brief.get("summary", "")), body_style))

    # 3. Provenance-Verified Findings
    insights = brief.get("insights") or []
    if insights:
        story.append(Paragraph("Verified Key Findings", section_style))
        for idx, ins in enumerate(insights, start=1):
            stmt = _esc(ins.get("statement", ""))
            v_vals = ins.get("verified_values") or {}
            badges = _esc(", ".join(f"{k}={json.dumps(v)}" for k, v in v_vals.items()))
            line = f"<b>{idx}.</b> {stmt}"
            if badges:
                line += f" <font color='#047857'>[{badges}]</font>"
            story.append(Paragraph(line, body_style))

    # 4. Embedded Visualization
    if chart:
        png_bytes = _render_plotly_json_to_png(chart)
        if png_bytes:
            story.append(Paragraph("Visualization", section_style))
            img = Image(io.BytesIO(png_bytes), width=6.8 * inch, height=3.55 * inch)
            story.append(img)
            story.append(Spacer(1, 8))

    # 5. Readiness & Monitoring Snapshot (optional)
    if readiness:
        story.append(Paragraph("Automated Data Readiness Snapshot", section_style))
        r_text = (
            f"Overall Readiness Score: <b>{readiness.get('overall_score', 'N/A')}/100</b> "
            f"(Grade {readiness.get('grade', '-')}) • "
            f"Rows: {readiness.get('row_count', 0)} • "
            f"Duplicates: {readiness.get('duplicate_rows', 0)} • "
            f"Missing Cells: {readiness.get('missing_cells', 0)}"
        )
        story.append(Paragraph(r_text, body_style))

    if anomalies:
        story.append(Paragraph("AI Monitoring & Anomaly Alerts", section_style))
        for a in anomalies[:5]:
            story.append(
                Paragraph(
                    f"• <b>[{str(a.get('severity', 'info')).upper()}]</b> {a.get('title', '')}: {a.get('explanation', '')}",
                    small_style,
                )
            )

    # 6. Provenance Audit Registry
    if provenance:
        story.append(Paragraph("Mathematical Provenance Audit Trail (provenance.json)", section_style))
        table_data = [["Metric Key", "Verified Computed Value"]]
        for k, v in provenance.items():
            val_str = json.dumps(v, default=str) if isinstance(v, (dict, list)) else str(v)
            if len(val_str) > 95:
                val_str = val_str[:92] + "..."
            table_data.append([Paragraph(_esc(k), small_style), Paragraph(_esc(val_str), small_style)])

        table = Table(table_data, colWidths=[2.3 * inch, 4.7 * inch], repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 9),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(table)

    doc.build(story)
    buf.seek(0)
    return buf.read()
