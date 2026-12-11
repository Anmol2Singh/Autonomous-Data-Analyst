"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Globe,
  Lock,
  Settings,
  X,
} from "lucide-react";
import type {
  ReportExportConfig,
  ReportFormat,
  ReportJobRecord,
  ReportPreviewResponse,
  ReportType,
} from "@/types/ada";

interface ExportReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiBase: string;
  datasetId: string;
  query: string;
  tableName?: string | null;
  oversightStatus: string;
  reviewerNote: string;
  sessionBrief: Record<string, unknown> | null;
  sessionProvenance: Record<string, unknown> | null;
  sessionChart: Record<string, unknown> | null;
  sessionCode: string | null;
  sessionEvents: Record<string, unknown>[];
  onReportCreated: () => Promise<void>;
}

const ALL_SECTIONS: { id: string; label: string; mandatory?: boolean }[] = [
  { id: "exec", label: "Executive Summary" },
  { id: "profile", label: "Dataset Overview & Schema" },
  { id: "quality", label: "Data Quality Assessment" },
  { id: "kpi", label: "Key Performance Indicators (KPIs)" },
  { id: "eda", label: "Exploratory & Descriptive Analysis" },
  { id: "trend", label: "Trend & Time-Series Analysis" },
  { id: "corr", label: "Correlation & Hypothesis Tests" },
  { id: "segment", label: "Segmentation Analysis" },
  { id: "anomaly", label: "Anomaly & Outlier Detection" },
  { id: "forecast", label: "Forecasting & Model Evaluation" },
  { id: "insights", label: "AI Insights & Recommendations" },
  { id: "prov", label: "Mathematical Provenance", mandatory: true },
];

const MODE_PRESETS: Record<ReportType, { name: string; sections: string[] }> = {
  comprehensive: {
    name: "Comprehensive Data Analysis",
    sections: ALL_SECTIONS.map((s) => s.id),
  },
  executive_summary: {
    name: "Executive Summary Report",
    sections: ["exec", "kpi", "insights", "prov"],
  },
  data_quality: {
    name: "Data Profiling & Quality Report",
    sections: ["exec", "profile", "quality", "eda", "anomaly", "prov"],
  },
  predictive: {
    name: "Predictive Analytics Report",
    sections: ["exec", "trend", "corr", "forecast", "insights", "prov"],
  },
  technical_audit: {
    name: "Technical & Audit Report",
    sections: ["exec", "profile", "quality", "kpi", "prov", "tech"],
  },
  custom_query: {
    name: "Custom Query Report",
    sections: ["exec", "kpi", "insights", "prov"],
  },
};

export function ExportReportModal(props: ExportReportModalProps) {
  const {
    isOpen,
    onClose,
    apiBase,
    datasetId,
    query,
    tableName,
    oversightStatus,
    reviewerNote,
    sessionBrief,
    sessionProvenance,
    sessionChart,
    sessionCode,
    sessionEvents,
    onReportCreated,
  } = props;

  const [step, setStep] = useState<"config" | "preview" | "generate">("config");
  const [configTab, setConfigTab] = useState<"content" | "layout" | "advanced">("content");

  const [reportName, setReportName] = useState("Comprehensive Data Analysis");
  const [format, setFormat] = useState<ReportFormat>("both");
  const [reportType, setReportType] = useState<ReportType>("comprehensive");
  const [scope, setScope] = useState<"current" | "full_dataset">("current");
  const [sections, setSections] = useState<string[]>(ALL_SECTIONS.map((s) => s.id));
  const [maskSensitive, setMaskSensitive] = useState(true);
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [includeBranding, setIncludeBranding] = useState(true);
  const [includeRawData, setIncludeRawData] = useState(false);
  const [includeTechAppendix, setIncludeTechAppendix] = useState(false);
  const [includeExecLogs, setIncludeExecLogs] = useState(false);
  const [pageSize, setPageSize] = useState<"A4" | "Letter">("A4");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [currency, setCurrency] = useState("USD");
  const [orgName, setOrgName] = useState("ADA Enterprise Intelligence");

  const [previewData, setPreviewData] = useState<ReportPreviewResponse | null>(null);
  const [jobRecord, setJobRecord] = useState<ReportJobRecord | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const buildPayload = (): ReportExportConfig => ({
    dataset_id: datasetId,
    query: query || "Comprehensive Autonomous Dataset Analysis",
    table_name: tableName,
    report_name: reportName,
    format,
    report_type: reportType,
    scope,
    sections,
    mask_sensitive_data: maskSensitive,
    verified_only: verifiedOnly,
    include_branding: includeBranding,
    include_raw_data: includeRawData,
    include_technical_appendix: includeTechAppendix,
    include_execution_logs: includeExecLogs,
    page_size: pageSize,
    orientation,
    currency,
    organization_name: orgName,
    oversight_status: oversightStatus,
    reviewer_note: reviewerNote,
    session_brief: sessionBrief,
    session_provenance: sessionProvenance,
    session_chart: sessionChart,
    session_code: sessionCode,
    session_events: sessionEvents,
  });

  const handleModeChange = (mode: ReportType) => {
    setReportType(mode);
    setReportName(MODE_PRESETS[mode].name);
    setSections(MODE_PRESETS[mode].sections);
  };

  const toggleSection = (id: string) => {
    if (id === "prov") return; // Mandatory
    setSections((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePreview = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${apiBase}/reports/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      if (!res.ok) throw new Error("Failed to generate report preview.");
      setPreviewData(await res.json());
      setStep("preview");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Preview error");
    } finally {
      setIsBusy(false);
    }
  };

  const handleGenerate = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    setStep("generate");
    try {
      const res = await fetch(`${apiBase}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      if (!res.ok) throw new Error("Report generation failed.");
      const job: ReportJobRecord = await res.json();
      setJobRecord(job);
      await onReportCreated();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Generation error");
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0b1120] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4 bg-slate-50 dark:bg-slate-900/70">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Generate Enterprise Report</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Deterministic PDF, Excel, HTML &amp; ZIP exports from verified analysis snapshot ({datasetId})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 overflow-hidden">
          {/* Left Step Sidebar */}
          <aside className="w-44 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2 hidden sm:block">
            {[
              { id: "config", label: "1. Configuration", icon: <Settings className="h-4 w-4" /> },
              { id: "preview", label: "2. Preview", icon: <Eye className="h-4 w-4" /> },
              { id: "generate", label: "3. Generate", icon: <Download className="h-4 w-4" /> },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === "config") setStep("config");
                  if (item.id === "preview" && previewData) setStep("preview");
                }}
                className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition ${
                  step === item.id
                    ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </aside>

          {/* Main Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {errorMsg && (
              <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            {step === "config" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 space-y-5">
                  {/* Sub-tabs */}
                  <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    {[
                      { id: "content", label: "Report Content" },
                      { id: "layout", label: "Format & Layout" },
                      { id: "advanced", label: "Privacy & Advanced" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setConfigTab(t.id as "content" | "layout" | "advanced")}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          configTab === t.id
                            ? "bg-slate-200 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {configTab === "content" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Report Name</label>
                          <input
                            type="text"
                            value={reportName}
                            onChange={(e) => setReportName(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Report Type</label>
                          <select
                            value={reportType}
                            onChange={(e) => handleModeChange(e.target.value as ReportType)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="comprehensive">Comprehensive Analysis</option>
                            <option value="executive_summary">Executive Summary (3–5 pages)</option>
                            <option value="data_quality">Data Profiling &amp; Quality</option>
                            <option value="predictive">Predictive Analytics</option>
                            <option value="technical_audit">Technical &amp; Audit</option>
                            <option value="custom_query">Custom Query Report</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Select Report Sections
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSections(
                              sections.length === ALL_SECTIONS.length
                                ? ["exec", "prov"]
                                : ALL_SECTIONS.map((s) => s.id)
                            )
                          }
                          className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
                        >
                          {sections.length === ALL_SECTIONS.length ? "Minimal Only" : "Select All"}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ALL_SECTIONS.map((sec) => {
                          const checked = sections.includes(sec.id);
                          return (
                            <label
                              key={sec.id}
                              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs cursor-pointer transition ${
                                checked
                                  ? "border-cyan-500/40 bg-cyan-500/10 text-slate-900 dark:text-slate-100"
                                  : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={sec.mandatory}
                                onChange={() => toggleSection(sec.id)}
                                className="accent-cyan-500"
                              />
                              <span className="flex-1">{sec.label}</span>
                              {sec.mandatory && (
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400">Required</span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {configTab === "layout" && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">Export Format</label>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {[
                            { id: "pdf", label: "PDF", icon: <FileText className="h-3.5 w-3.5" /> },
                            { id: "xlsx", label: "Excel", icon: <FileSpreadsheet className="h-3.5 w-3.5" /> },
                            { id: "both", label: "PDF + Excel", icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                            { id: "html", label: "HTML", icon: <Globe className="h-3.5 w-3.5" /> },
                            { id: "zip", label: "Full ZIP", icon: <FolderArchive className="h-3.5 w-3.5" /> },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setFormat(f.id as ReportFormat)}
                              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                                format === f.id
                                  ? "border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200"
                                  : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400"
                              }`}
                            >
                              {f.icon}
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Page Size</label>
                          <select
                            value={pageSize}
                            onChange={(e) => setPageSize(e.target.value as "A4" | "Letter")}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="A4">A4</option>
                            <option value="Letter">Letter</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Orientation</label>
                          <select
                            value={orientation}
                            onChange={(e) => setOrientation(e.target.value as "portrait" | "landscape")}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="portrait">Portrait</option>
                            <option value="landscape">Landscape</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Currency</label>
                          <select
                            value={currency}
                            onChange={(e) => setCurrency(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="USD">USD ($)</option>
                            <option value="INR">INR (₹)</option>
                            <option value="EUR">EUR (€)</option>
                            <option value="GBP">GBP (£)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Scope</label>
                          <select
                            value={scope}
                            onChange={(e) => setScope(e.target.value as "current" | "full_dataset")}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="current">Current Analysis</option>
                            <option value="full_dataset">Full Dataset</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Organization Branding Name</label>
                        <input
                          type="text"
                          value={orgName}
                          onChange={(e) => setOrgName(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}

                  {configTab === "advanced" && (
                    <div className="space-y-2.5">
                      {[
                        { val: maskSensitive, set: setMaskSensitive, title: "Mask sensitive personal information (Recommended)", desc: "Redacts emails, names, phones, SSNs in outputs and Excel raw sheets." },
                        { val: verifiedOnly, set: setVerifiedOnly, title: "Include verified analytical results only", desc: "Enforces provenance registry verification for every numerical claim." },
                        { val: includeBranding, set: setIncludeBranding, title: "Include ADA & Organization branding", desc: "Renders enterprise cover header and branding footer." },
                        { val: includeRawData, set: setIncludeRawData, title: "Include dataset records sheet in Excel (05_Raw_Data)", desc: "Adds formula-injection-safe records sheet (masked per policy)." },
                        { val: includeTechAppendix, set: setIncludeTechAppendix, title: "Include Technical Code Appendix", desc: "Appends AST-verified Python script when available." },
                        { val: includeExecLogs, set: setIncludeExecLogs, title: "Include Sanitized Execution Telemetry", desc: "Exports agent SSE timeline in Excel 22_Execution_Log." },
                      ].map((opt, idx) => (
                        <label
                          key={idx}
                          className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={opt.val}
                            onChange={(e) => opt.set(e.target.checked)}
                            className="mt-0.5 accent-cyan-500"
                          />
                          <div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{opt.title}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Summary Card */}
                <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 p-4 space-y-3 h-fit">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                    <Lock className="h-3.5 w-3.5" />
                    Export Summary
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Format:</dt>
                      <dd className="font-semibold uppercase text-slate-900 dark:text-white">{format}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Mode:</dt>
                      <dd className="text-slate-700 dark:text-slate-200">{reportType.replace("_", " ")}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Sections:</dt>
                      <dd className="font-mono text-cyan-700 dark:text-cyan-300">{sections.length} selected</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">PII Masking:</dt>
                      <dd className="text-emerald-600 dark:text-emerald-400">{maskSensitive ? "Enabled" : "Disabled"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Verified Only:</dt>
                      <dd className="text-emerald-600 dark:text-emerald-400">{verifiedOnly ? "Enforced" : "Off"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Page Layout:</dt>
                      <dd className="text-slate-700 dark:text-slate-200">{pageSize} · {orientation}</dd>
                    </div>
                  </dl>
                  <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-800">
                    All figures are computed deterministically from your dataset and frozen into an immutable snapshot before rendering.
                  </p>
                </div>
              </div>
            )}

            {step === "preview" && previewData && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                    <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Records</span>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">{previewData.row_count.toLocaleString()}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                    <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Charts</span>
                    <p className="text-lg font-bold text-cyan-600 dark:text-cyan-300">{previewData.chart_count}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                    <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Est. PDF Pages</span>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">~{previewData.estimated_pdf_pages}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                    <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Est. Excel Sheets</span>
                    <p className="text-lg font-bold text-emerald-600 dark:text-emerald-300">{previewData.estimated_excel_sheets}</p>
                  </div>
                </div>

                {previewData.masked_columns.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                    Privacy Filter active — masked columns: {previewData.masked_columns.join(", ")}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Section</th>
                        <th className="px-3 py-2">Planner Status</th>
                        <th className="px-3 py-2">Coverage Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                      {previewData.sections.map((s) => (
                        <tr key={s.section_id}>
                          <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">{s.title}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                s.status === "completed"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                              }`}
                            >
                              {s.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{s.reason || "Ready to render"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {step === "generate" && (
              <div className="space-y-4">
                {isBusy && (
                  <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-6 text-center space-y-2">
                    <p className="text-sm font-semibold text-cyan-700 dark:text-cyan-200">
                      Building immutable snapshot &amp; rendering report artifacts...
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Validating PDF/XLSX signatures, provenance links, and privacy masking.
                    </p>
                  </div>
                )}

                {!isBusy && jobRecord && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                          Report Generated ({jobRecord.report_id})
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          Snapshot: {jobRecord.snapshot_id} · Status: {jobRecord.status.toUpperCase()}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {Object.values(jobRecord.artifacts).map((art) => (
                        <div
                          key={art.format}
                          className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4"
                        >
                          <div>
                            <p className="text-xs font-bold uppercase text-slate-900 dark:text-white">
                              {art.format} Artifact
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {(art.size_bytes / 1024).toFixed(1)} KB · SHA256 {art.sha256.slice(0, 10)}...
                            </p>
                          </div>
                          {art.status === "completed" ? (
                            <a
                              href={`${apiBase}/reports/${jobRecord.report_id}/download/${art.format}`}
                              download={art.filename}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-white transition"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </a>
                          ) : (
                            <span className="text-xs text-rose-500 dark:text-rose-400">Failed: {art.error}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-6 py-3.5 bg-slate-50 dark:bg-slate-900/70">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            Close
          </button>

          <div className="flex items-center gap-2.5">
            {step === "config" && (
              <button
                type="button"
                onClick={handlePreview}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 transition"
              >
                <Eye className="h-3.5 w-3.5" />
                {isBusy ? "Checking..." : "Preview Report"}
              </button>
            )}
            {step !== "generate" && (
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 transition"
              >
                <Download className="h-3.5 w-3.5" />
                Generate Report
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
