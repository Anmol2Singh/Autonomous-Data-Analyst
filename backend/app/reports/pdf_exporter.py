"""Enterprise ReportLab PDF Generator (A4/Letter, Cover Page, Dynamic TOC, Charts, Provenance)."""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from reportlab.graphics.shapes import Drawing, Line, Rect, PolyLine  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import A4, LETTER, landscape  # noqa: E402
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import inch  # noqa: E402
from reportlab.platypus import (  # noqa: E402
    BaseDocTemplate,
    Frame,
    Image,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents  # noqa: E402

from app.core.plotly_utils import decode_plotly_value  # noqa: E402

NAVY = colors.HexColor("#123456")
TEAL = colors.HexColor("#0d9488")
SLATE_DARK = colors.HexColor("#0f172a")
SLATE_TEXT = colors.HexColor("#1e293b")
SLATE_MUTED = colors.HexColor("#64748b")
BORDER = colors.HexColor("#cbd5e1")
BG_LIGHT = colors.HexColor("#f8fafc")
EMERALD = colors.HexColor("#047857")


def _esc(text: Any) -> str:
    s = str(text if text is not None else "")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _render_chart_png(chart_entry: dict[str, Any]) -> bytes | None:
    """Render any verified Plotly spec in snapshot['charts'] into a high-DPI PNG."""
    spec = decode_plotly_value(chart_entry.get("plotly_spec") or {})
    traces = spec.get("data") or []
    if not traces:
        return None

    layout = spec.get("layout") or {}
    title_obj = layout.get("title", chart_entry.get("title", ""))
    title_text = title_obj.get("text", "") if isinstance(title_obj, dict) else str(title_obj or "")

    fig, ax = plt.subplots(figsize=(6.8, 3.3), dpi=180)
    fig.patch.set_facecolor("#ffffff")
    ax.set_facecolor("#f8fafc")
    palette = ["#1e40af", "#0d9488", "#6366f1", "#d97706", "#059669"]

    plotted = False
    for idx, trace in enumerate(traces[:6]):
        t_type = str(trace.get("type", "scatter")).lower()
        name = str(trace.get("name") or f"Series {idx + 1}")
        color = palette[idx % len(palette)]

        if t_type == "heatmap":
            z = np.array(trace.get("z") or [], dtype=float)
            x_lbls = [str(v) for v in (trace.get("x") or [])]
            y_lbls = [str(v) for v in (trace.get("y") or [])]
            if z.size > 0:
                im = ax.imshow(z, cmap="RdBu_r", vmin=-1, vmax=1, aspect="auto")
                fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
                ax.set_xticks(range(len(x_lbls)))
                ax.set_xticklabels(x_lbls, rotation=25, ha="right", fontsize=7.5)
                ax.set_yticks(range(len(y_lbls)))
                ax.set_yticklabels(y_lbls, fontsize=7.5)
                for r_i in range(z.shape[0]):
                    for c_i in range(z.shape[1]):
                        if not np.isnan(z[r_i, c_i]):
                            ax.text(c_i, r_i, f"{z[r_i, c_i]:.2f}", ha="center", va="center", fontsize=7, color="#0f172a")
                plotted = True
                break
        elif t_type == "pie":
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
                    pos = list(range(len(y)))
                    ax.barh(pos, x, label=name, color=color, alpha=0.88)
                    ax.set_yticks(pos)
                    ax.set_yticklabels([str(v)[:18] for v in y], fontsize=8)
                else:
                    pos = list(range(len(x)))
                    ax.bar(pos, y, label=name, color=color, alpha=0.88)
                    ax.set_xticks(pos)
                    ax.set_xticklabels([str(v)[:18] for v in x], rotation=22, ha="right", fontsize=8)
                plotted = True
        elif t_type == "histogram":
            x = [v for v in (trace.get("x") or []) if v is not None]
            if x:
                ax.hist(x, bins=min(18, max(5, len(x) // 3)), color=color, alpha=0.85, edgecolor="#ffffff")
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
                if len(x) <= 18:
                    plt.xticks(rotation=25, ha="right", fontsize=7.5)
                plotted = True

    if not plotted:
        plt.close(fig)
        return None

    if title_text:
        ax.set_title(title_text, fontsize=10.5, fontweight="bold", color="#0f172a", pad=8)

    xaxis = layout.get("xaxis") or {}
    yaxis = layout.get("yaxis") or {}
    if isinstance(xaxis.get("title"), dict) and xaxis["title"].get("text"):
        ax.set_xlabel(str(xaxis["title"]["text"]), fontsize=8.5, color="#334155")
    if isinstance(yaxis.get("title"), dict) and yaxis["title"].get("text"):
        ax.set_ylabel(str(yaxis["title"]["text"]), fontsize=8.5, color="#334155")

    if traces and str(traces[0].get("type", "")).lower() != "heatmap":
        ax.grid(True, linestyle="--", alpha=0.35, color="#cbd5e1")
        if len(traces) > 1:
            ax.legend(fontsize=8, frameon=True)

    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=180)
    plt.close(fig)
    buf.seek(0)
    return buf.read()


def _cover_graphic(width: float) -> Drawing:
    """Create the clean navy bar + teal trendline graphic for the cover page."""
    d = Drawing(width, 130)
    heights = [32, 48, 42, 68, 56, 82, 69, 96, 84, 108, 95, 114]
    shades = [
        "#cbd5e1", "#b8c7da", "#a5b9d3", "#8ea7c9",
        "#7895bf", "#6183b5", "#4c71ab", "#3b619d",
        "#2f538c", "#24467b", "#1a3b6c", "#123456",
    ]
    n = len(heights)
    gap = 10
    bar_w = (width - gap * (n - 1)) / n
    points: list[float] = []
    for i, h in enumerate(heights):
        x = i * (bar_w + gap)
        d.add(Rect(x, 6, bar_w, h, fillColor=colors.HexColor(shades[i]), strokeColor=None, rx=3, ry=3))
        points.extend([x + bar_w / 2, 6 + h + 6])
    d.add(PolyLine(points, strokeColor=TEAL, strokeWidth=2.6))
    return d


class _ADADocTemplate(BaseDocTemplate):
    def __init__(self, filename: Any, snapshot: dict[str, Any], **kw: Any) -> None:
        super().__init__(filename, **kw)
        self.snapshot = snapshot

    def afterFlowable(self, flowable: Any) -> None:
        if isinstance(flowable, Paragraph):
            style_name = flowable.style.name
            if style_name == "SectionHeading":
                text = flowable.getPlainText()
                key = getattr(flowable, "_bookmark_key", None)
                if key:
                    self.canv.bookmarkPage(key)
                    self.notify("TOCEntry", (0, text, self.page, key))
                else:
                    self.notify("TOCEntry", (0, text, self.page))


def export_pdf_bytes(snapshot: dict[str, Any], output_path: Path | None = None) -> bytes:
    """Generate a complete paginated enterprise PDF from an Analysis Snapshot."""
    cfg = snapshot.get("export_configuration") or {}
    meta = snapshot.get("metadata") or {}
    scope = snapshot.get("analysis_scope") or {}

    base_size = LETTER if cfg.get("page_size") == "Letter" else A4
    page_size = landscape(base_size) if cfg.get("orientation") == "landscape" else base_size
    page_w, page_h = page_size
    margin = 0.62 * inch
    usable_w = page_w - 2 * margin

    buf = io.BytesIO()
    target = str(output_path) if output_path else buf

    doc = _ADADocTemplate(
        target,
        snapshot=snapshot,
        pagesize=page_size,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=0.72 * inch,
        bottomMargin=0.65 * inch,
        title=meta.get("report_name", "ADA Enterprise Report"),
    )

    def _draw_cover(canvas: Any, _doc: Any) -> None:
        canvas.saveState()
        canvas.restoreState()

    def _draw_body(canvas: Any, _doc: Any) -> None:
        canvas.saveState()
        # Running header
        canvas.setStrokeColor(BORDER)
        canvas.setLineWidth(0.6)
        canvas.line(margin, page_h - 0.52 * inch, page_w - margin, page_h - 0.52 * inch)
        canvas.setFont("Helvetica-Bold", 8)
        canvas.setFillColor(NAVY)
        canvas.drawString(margin, page_h - 0.44 * inch, "ADA · Autonomous Data Analyst")
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(SLATE_MUTED)
        canvas.drawRightString(page_w - margin, page_h - 0.44 * inch, str(meta.get("report_name", ""))[:55])

        # Running footer
        canvas.line(margin, 0.48 * inch, page_w - margin, 0.48 * inch)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(SLATE_MUTED)
        canvas.drawString(margin, 0.34 * inch, f"{meta.get('confidentiality', 'Confidential')}  |  {snapshot.get('report_id', '')}")
        canvas.drawRightString(page_w - margin, 0.34 * inch, f"Page {_doc.page}")
        canvas.restoreState()

    cover_frame = Frame(margin, margin, usable_w, page_h - 2 * margin, id="cover_frame")
    body_frame = Frame(margin, 0.62 * inch, usable_w, page_h - 1.35 * inch, id="body_frame")

    doc.addPageTemplates(
        [
            PageTemplate(id="Cover", frames=[cover_frame], onPage=_draw_cover),
            PageTemplate(id="Body", frames=[body_frame], onPage=_draw_body),
        ]
    )

    styles = getSampleStyleSheet()
    s_eyebrow = ParagraphStyle("Eyebrow", parent=styles["Normal"], fontSize=8.5, textColor=NAVY, fontName="Helvetica-Bold", spaceAfter=6)
    s_cover_title = ParagraphStyle("CoverTitle", parent=styles["Title"], fontSize=24, leading=28, textColor=SLATE_DARK, alignment=0, spaceAfter=8)
    s_cover_sub = ParagraphStyle("CoverSub", parent=styles["Normal"], fontSize=11, leading=15, textColor=SLATE_MUTED, spaceAfter=18)
    s_sec = ParagraphStyle("SectionHeading", parent=styles["Heading1"], fontSize=14, leading=18, textColor=NAVY, fontName="Helvetica-Bold", spaceBefore=10, spaceAfter=6)
    s_sub = ParagraphStyle("SubHeading", parent=styles["Heading2"], fontSize=11, leading=14, textColor=TEAL, fontName="Helvetica-Bold", spaceBefore=8, spaceAfter=4)
    s_body = ParagraphStyle("BodyTextADA", parent=styles["Normal"], fontSize=9.5, leading=13.5, textColor=SLATE_TEXT, spaceAfter=5)
    s_cell = ParagraphStyle("CellText", parent=styles["Normal"], fontSize=8, leading=10.5, textColor=SLATE_TEXT)
    s_cell_bold = ParagraphStyle("CellBold", parent=styles["Normal"], fontSize=8, leading=10.5, fontName="Helvetica-Bold", textColor=colors.white)
    s_caption = ParagraphStyle("Caption", parent=styles["Normal"], fontSize=8, leading=11, textColor=SLATE_MUTED, spaceAfter=8)

    def make_table(headers: list[str], rows: list[list[Any]], col_widths: list[float] | None = None) -> Table:
        data = [[Paragraph(_esc(h), s_cell_bold) for h in headers]]
        for r in rows:
            data.append([Paragraph(_esc(c), s_cell) for c in r])
        tbl = Table(data, colWidths=col_widths, repeatRows=1)
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                    ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        return tbl

    def sec_heading(title: str, sec_id: str) -> Paragraph:
        p = Paragraph(f'<a name="sec_{sec_id}"/>{_esc(title)}', s_sec)
        p._bookmark_key = f"sec_{sec_id}"  # type: ignore[attr-defined]
        return p

    story: list[Any] = []

    # ======================== COVER PAGE ========================
    if cfg.get("include_branding", True):
        brand_tbl = Table(
            [
                [
                    Paragraph("<b>ADA</b><br/><font size=8 color='#64748b'>Autonomous Data Analyst</font>", s_body),
                    Paragraph(f"<font size=8 color='#64748b'>{_esc(meta.get('organization_name', 'ENTERPRISE INTELLIGENCE')).upper()}</font>", ParagraphStyle("RightMuted", parent=s_body, alignment=2)),
                ]
            ],
            colWidths=[usable_w * 0.55, usable_w * 0.45],
        )
        story.append(brand_tbl)
        d_line = Drawing(usable_w, 6)
        d_line.add(Line(0, 3, usable_w, 3, strokeColor=NAVY, strokeWidth=2.5))
        story.append(d_line)
        story.append(Spacer(1, 26))

    story.append(Paragraph(f"{str(snapshot.get('report_type', 'comprehensive')).replace('_', ' ').upper()} REPORT", s_eyebrow))
    story.append(Paragraph(_esc(meta.get("report_name", "Comprehensive Data Analysis")), s_cover_title))
    story.append(Paragraph(f"Autonomous, provenance-verified intelligence analysis for {_esc(meta.get('dataset_id', ''))}.", s_cover_sub))
    story.append(_cover_graphic(usable_w))
    story.append(Spacer(1, 24))

    ds_prof = (snapshot.get("dataset_profiles") or [{}])[0]
    cover_meta = [
        ["Dataset", meta.get("dataset_id", ""), "Analysis Period", meta.get("analysis_period", "N/A")],
        ["Report ID", snapshot.get("report_id", ""), "Generated By", meta.get("generated_by", "ADA Intelligence Engine")],
        ["Records Analyzed", f"{ds_prof.get('row_count', 0):,}", "Report Version", f"v{snapshot.get('report_version', 1)}.0"],
        ["Validation Status", str(snapshot.get("validation_status", "verified")).upper(), "Oversight", str(meta.get("oversight_status", "pending_review")).upper()],
    ]
    c_tbl = Table(
        [[Paragraph(f"<font size=8 color='#64748b'>{_esc(r[0])}</font><br/><b>{_esc(r[1])}</b>", s_body),
          Paragraph(f"<font size=8 color='#64748b'>{_esc(r[2])}</font><br/><b>{_esc(r[3])}</b>", s_body)] for r in cover_meta],
        colWidths=[usable_w * 0.5, usable_w * 0.5],
    )
    c_tbl.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), 0.5, BORDER), ("LINEBELOW", (0, -1), (-1, -1), 0.5, BORDER), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    story.append(c_tbl)
    story.append(Spacer(1, 28))
    story.append(Paragraph(f"<font size=8 color='#64748b'>{_esc(meta.get('confidentiality', ''))} &nbsp;•&nbsp; {_esc(meta.get('generated_at', '')[:10])}</font>", s_body))

    story.append(NextPageTemplate("Body"))
    story.append(PageBreak())

    # ======================== TABLE OF CONTENTS ========================
    story.append(Paragraph("Table of Contents", s_sec))
    toc = TableOfContents()
    toc.levelStyles = [
        ParagraphStyle(fontName="Helvetica", fontSize=10, name="TOCHeading1", leftIndent=0, firstLineIndent=0, spaceBefore=3, leading=14, textColor=SLATE_TEXT)
    ]
    story.append(toc)
    story.append(Spacer(1, 14))

    # Section Coverage Register
    story.append(Paragraph("Section Coverage Register", s_sub))
    cov_rows = [
        [s["title"], s["status"].upper(), s.get("reason") or "Included"]
        for s in snapshot.get("sections", [])
    ]
    story.append(make_table(["Section", "Status", "Notes / Coverage"], cov_rows, [usable_w * 0.34, usable_w * 0.2, usable_w * 0.46]))
    story.append(PageBreak())

    sec_map = {s["section_id"]: s for s in snapshot.get("sections", [])}
    charts_by_sec: dict[str, list[dict[str, Any]]] = {}
    for ch in snapshot.get("charts", []):
        charts_by_sec.setdefault(ch["section_id"], []).append(ch)

    def add_section_charts(sec_id: str) -> None:
        for ch in charts_by_sec.get(sec_id, []):
            png = _render_chart_png(ch)
            if png:
                img = Image(io.BytesIO(png), width=min(usable_w, 6.4 * inch), height=3.1 * inch)
                cap = Paragraph(
                    f"<b>{_esc(ch['chart_id'])}: {_esc(ch['title'])}</b> — {_esc(ch['interpretation'])} "
                    f"(<i>n={ch.get('observation_count', 0):,}; cols: {_esc(', '.join(ch.get('source_columns', [])))}</i>)",
                    s_caption,
                )
                story.append(KeepTogether([img, Spacer(1, 3), cap]))

    # ======================== EXECUTIVE SUMMARY ========================
    if sec_map.get("exec", {}).get("status") == "completed":
        story.append(sec_heading("1. Executive Summary", "exec"))
        exec_data = snapshot.get("executive_summary") or {}
        primary_kpis = exec_data.get("primary_kpis") or []
        if primary_kpis:
            cards = []
            row_cards: list[Any] = []
            for kpi in primary_kpis[:6]:
                cell_p = Paragraph(
                    f"<font size=7.5 color='#64748b'>{_esc(kpi['name'])}</font><br/>"
                    f"<font size=13 color='#123456'><b>{_esc(kpi['display_value'])}</b></font><br/>"
                    f"<font size=7 color='#047857'>{_esc(kpi['metric_id'])} · Verified</font>",
                    s_body,
                )
                row_cards.append(cell_p)
                if len(row_cards) == 3:
                    cards.append(row_cards)
                    row_cards = []
            if row_cards:
                while len(row_cards) < 3:
                    row_cards.append(Paragraph("", s_body))
                cards.append(row_cards)
            kpi_tbl = Table(cards, colWidths=[usable_w / 3.0] * 3)
            kpi_tbl.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, BORDER), ("INNERGRID", (0, 0), (-1, -1), 0.5, BORDER), ("BACKGROUND", (0, 0), (-1, -1), BG_LIGHT), ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("LEFTPADDING", (0, 0), (-1, -1), 8)]))
            story.append(kpi_tbl)
            story.append(Spacer(1, 10))
        story.append(Paragraph(_esc(exec_data.get("summary", "")), s_body))
        if meta.get("reviewer_note"):
            story.append(Paragraph(f"<b>Human Reviewer Note:</b> {_esc(meta['reviewer_note'])}", s_body))
        add_section_charts("exec")

    # ======================== DATASET OVERVIEW ========================
    if sec_map.get("profile", {}).get("status") == "completed":
        story.append(sec_heading("2. Dataset Overview & Objectives", "profile"))
        scope_rows = [
            ["User Query", scope.get("query", "")],
            ["Scope / Granularity", f"{scope.get('scope', '')} · {scope.get('granularity', '')}"],
            ["Dataset SHA-256", meta.get("dataset_hash", "")[:24] + "..."],
            ["Columns / Rows", f"{ds_prof.get('column_count', 0)} columns · {ds_prof.get('row_count', 0):,} rows"],
            ["Masked Columns", ", ".join(scope.get("masked_columns") or []) or "None"],
        ]
        story.append(make_table(["Scope Parameter", "Value"], scope_rows, [usable_w * 0.3, usable_w * 0.7]))
        story.append(Spacer(1, 8))

        col_rows = [
            [c["name"], c["dtype"], c["analytical_role"], c["unique_values"], f"{c['missing_pct']}%", c["bounds"]]
            for c in ds_prof.get("columns", [])
        ]
        if col_rows:
            story.append(make_table(["Column", "Type", "Role", "Distinct", "Missing", "Bounds"], col_rows, [usable_w * 0.22, usable_w * 0.14, usable_w * 0.16, usable_w * 0.11, usable_w * 0.11, usable_w * 0.26]))

    # ======================== DATA QUALITY ========================
    if sec_map.get("quality", {}).get("status") == "completed":
        story.append(sec_heading("3. Data Quality Assessment", "quality"))
        dq = snapshot.get("data_quality") or {}
        story.append(Paragraph(f"Composite Quality Score: <b>{dq.get('overall_score', 0)}/100</b> (Grade {dq.get('grade', '-')}) · Duplicate Rows: {dq.get('duplicate_rows', 0)} · Missing Cells: {dq.get('missing_cells', 0)}", s_body))
        dim_rows = [[d["name"], f"{d['score']}%" if d["score"] is not None else "Unavailable", d["status"].upper(), d["detail"]] for d in dq.get("dimensions", [])]
        story.append(make_table(["Dimension", "Score", "Status", "Detail"], dim_rows, [usable_w * 0.2, usable_w * 0.14, usable_w * 0.14, usable_w * 0.52]))
        if dq.get("issues"):
            story.append(Spacer(1, 6))
            iss_rows = [[i["issue"], i["affected_records"], i["severity"], i["recommended_action"]] for i in dq["issues"]]
            story.append(make_table(["Issue", "Affected", "Severity", "Recommended Action"], iss_rows, [usable_w * 0.25, usable_w * 0.12, usable_w * 0.13, usable_w * 0.5]))

    # ======================== KPI ANALYSIS ========================
    if sec_map.get("kpi", {}).get("status") == "completed" and snapshot.get("kpis"):
        story.append(sec_heading("4. Key Performance Indicators", "kpi"))
        kpi_rows = [[k["metric_id"], k["name"], k["display_value"], k["formula"], k["definition"]] for k in snapshot["kpis"]]
        story.append(make_table(["ID", "KPI", "Value", "Formula", "Definition"], kpi_rows, [usable_w * 0.12, usable_w * 0.22, usable_w * 0.16, usable_w * 0.2, usable_w * 0.3]))

    # ======================== DESCRIPTIVE & EDA ========================
    if sec_map.get("eda", {}).get("status") == "completed":
        story.append(sec_heading("5. Descriptive & Exploratory Analysis", "eda"))
        stats_rows = [
            [d["column"], d["count"], d["mean"], d["median"], d["std"], d["min"], d["max"], d["iqr"]]
            for d in snapshot.get("descriptive_statistics", [])
        ]
        if stats_rows:
            story.append(make_table(["Variable", "Count", "Mean", "Median", "Std Dev", "Min", "Max", "IQR"], stats_rows))
            story.append(Spacer(1, 6))
        add_section_charts("eda")

    # ======================== TREND ANALYSIS ========================
    if sec_map.get("trend", {}).get("status") == "completed" and snapshot.get("trend_analysis"):
        story.append(sec_heading("6. Trend & Time-Series Analysis", "trend"))
        ta = snapshot["trend_analysis"]
        story.append(Paragraph(f"Grain: <b>{ta.get('grain')}</b> · Peak: <b>{ta.get('highest_period')}</b> ({ta.get('highest_value')}) · Lowest: <b>{ta.get('lowest_period')}</b> ({ta.get('lowest_value')})", s_body))
        t_rows = [[r["period"], r["value"], r["prev_value"] if r["prev_value"] is not None else "—", f"{r['growth_pct']}%" if r["growth_pct"] is not None else "—", r["cumulative"]] for r in ta.get("rows", [])[:24]]
        story.append(make_table(["Period", "Value", "Prior", "Growth %", "Cumulative"], t_rows))
        story.append(Spacer(1, 6))
        add_section_charts("trend")

    # ======================== CORRELATION ========================
    if sec_map.get("corr", {}).get("status") == "completed" and snapshot.get("correlation_analysis"):
        story.append(sec_heading("7. Correlation & Statistical Relationships", "corr"))
        ca = snapshot["correlation_analysis"]
        pair_rows = [[p["var_x"], p["var_y"], p["pearson_r"], p["p_value"], p["sample_size"], p["interpretation"]] for p in ca.get("pairs", [])[:15]]
        if pair_rows:
            story.append(make_table(["Variable X", "Variable Y", "Pearson r", "p-value", "n", "Interpretation"], pair_rows))
            story.append(Spacer(1, 6))
        add_section_charts("corr")

    # ======================== SEGMENTATION ========================
    if sec_map.get("segment", {}).get("status") == "completed" and snapshot.get("segment_analysis"):
        story.append(sec_heading("8. Segmentation & Comparative Analysis", "segment"))
        for seg in snapshot["segment_analysis"]:
            story.append(Paragraph(f"Breakdown by <b>{_esc(seg['dimension'])}</b> (Total: {seg['grand_total']:,.2f})", s_sub))
            s_rows = [[r["rank"], r["segment"], r["count"], r["total"], r["average"], f"{r['share_pct']}%"] for r in seg["rows"]]
            story.append(make_table(["Rank", seg["dimension"], "Records", "Total", "Average", "Share %"], s_rows))
            story.append(Spacer(1, 6))
        add_section_charts("segment")

    # ======================== ANOMALIES ========================
    if sec_map.get("anomaly", {}).get("status") == "completed":
        story.append(sec_heading("9. Anomaly & Outlier Register", "anomaly"))
        anom = snapshot.get("anomalies", [])
        if anom:
            a_rows = [[a["record_id"], a["metric"], a["observed_value"], a["expected_range"], a["z_score"], a["severity"]] for a in anom[:20]]
            story.append(make_table(["Record ID", "Metric", "Observed", "Expected IQR Range", "Z-Score", "Severity"], a_rows))
        else:
            story.append(Paragraph("No statistical outliers exceeded IQR / Z-score thresholds.", s_body))

    # ======================== FORECASTING ========================
    if sec_map.get("forecast", {}).get("status") == "completed" and snapshot.get("predictions"):
        story.append(sec_heading("10. Predictive Analytics & Forecasting", "forecast"))
        me = snapshot.get("model_evaluation") or {}
        story.append(Paragraph(f"Model: <b>{_esc(me.get('model_used'))}</b> · Validation: {_esc(me.get('validation_strategy'))} · MAE: {me.get('mae')} vs Naive MAE: {me.get('naive_baseline_mae')}", s_body))
        f_rows = [[p["period"], p["predicted_value"], p["lower_95"], p["upper_95"]] for p in snapshot["predictions"]]
        story.append(make_table(["Horizon Period", "Point Forecast", "Lower 95%", "Upper 95%"], f_rows))
        story.append(Spacer(1, 6))
        add_section_charts("forecast")

    # ======================== INSIGHTS & RECOMMENDATIONS ========================
    if sec_map.get("insights", {}).get("status") == "completed":
        story.append(sec_heading("11. AI Findings & Action Plan", "insights"))
        for ins in snapshot.get("insights", []):
            story.append(Paragraph(f"<b>{_esc(ins['insight_id'])} [{_esc(ins['severity'])}]: {_esc(ins['title'])}</b> — {_esc(ins['statement'])} <font color='#047857'>(Refs: {_esc(', '.join(ins.get('provenance_refs') or []))})</font>", s_body))
        if snapshot.get("recommendations"):
            story.append(Spacer(1, 6))
            rec_rows = [[r["priority"], r["action"], r["supporting_finding"], r["suggested_owner"], r["timeline"]] for r in snapshot["recommendations"]]
            story.append(make_table(["Priority", "Recommended Action", "Finding", "Owner", "Timeline"], rec_rows, [usable_w * 0.11, usable_w * 0.38, usable_w * 0.23, usable_w * 0.16, usable_w * 0.12]))

    # ======================== PROVENANCE & METHODOLOGY ========================
    story.append(sec_heading("12. Mathematical Provenance & Methodology", "prov"))
    meth = snapshot.get("methodology") or {}
    story.append(Paragraph(f"<b>Methodology:</b> {_esc(meth.get('summary', ''))} {_esc(meth.get('outlier_method', ''))} {_esc(meth.get('rounding_policy', ''))}", s_body))
    if snapshot.get("limitations"):
        for lim in snapshot["limitations"]:
            story.append(Paragraph(f"• <i>Limitation:</i> {_esc(lim)}", s_caption))

    prov_rows = [[p["metric_id"], p["name"], p["expression"], p["formatted_value"], p["validation_status"]] for p in snapshot.get("provenance", [])]
    if prov_rows:
        story.append(make_table(["Metric ID", "Metric", "Formula / Expression", "Computed Value", "Status"], prov_rows, [usable_w * 0.12, usable_w * 0.24, usable_w * 0.30, usable_w * 0.20, usable_w * 0.14]))

    # Security Audit table
    sa = snapshot.get("security_audit") or {}
    story.append(Spacer(1, 8))
    story.append(Paragraph("Observed Security & Privacy Audit", s_sub))
    story.append(make_table(["Control", "Observed Status"], [[k.replace("_", " ").title(), v] for k, v in sa.items()], [usable_w * 0.35, usable_w * 0.65]))

    # Optional Technical Appendix
    if sec_map.get("tech", {}).get("status") == "completed":
        story.append(sec_heading("13. Technical Appendix", "tech"))
        ex_meta = snapshot.get("execution_metadata") or {}
        if ex_meta.get("executed_code"):
            story.append(Paragraph("Executed Sandbox Script (AST-Verified):", s_sub))
            story.append(Paragraph(f"<font face='Courier' size='7.5'>{_esc(ex_meta['executed_code']).replace(chr(10), '<br/>')}</font>", s_cell))

    doc.multiBuild(story)

    if output_path:
        return output_path.read_bytes()
    buf.seek(0)
    return buf.read()
