"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Database,
  Upload,
  Send,
  Shield,
  Cpu,
  ChevronDown,
  Activity,
  CheckSquare,
  Webhook,
  BarChart3,
  Download,
  FileText,
  FileSpreadsheet,
  SlidersHorizontal,
  FileCheck2,
  Sun,
  Moon,
  LayoutDashboard,
  Network,
  GitCompare,
  Sliders,
  FlaskConical,
  ShieldCheck,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Sparkles,
} from "lucide-react";
import { AdaLogo } from "./AdaLogo";
import type {
  DatasetListItem,
  DatasetProfile,
  ExecutiveBriefData,
  HealthStatus,
  MonitorAlert,
  MonitorScanResult,
  PipelineEvent,
  PlotlyFigure,
  PreparationResult,
  ReadinessReport,
  ReportJobRecord,
  WatchRule,
  WorkflowDelivery,
  WorkflowIntegration,
} from "@/types/ada";
import { InteractiveChart } from "./InteractiveChart";
import { TerminalLog } from "./TerminalLog";
import { ExecutiveBrief } from "./ExecutiveBrief";
import { MonitorPanel } from "./MonitorPanel";
import { ReadinessPanel } from "./ReadinessPanel";
import { WorkflowsPanel } from "./WorkflowsPanel";
import { ReportsHistoryPanel } from "./ReportsHistoryPanel";
import { ExportReportModal } from "./ExportReportModal";
import { KnowledgeGraphPanel, type GraphNode, type GraphEdge } from "./KnowledgeGraphPanel";
import { ResearchLabPanel, type BenchmarkReport, type PaperRefItem } from "./ResearchLabPanel";
import { ExecutionLabPanel, type AttemptRecord, type RunSummary } from "./ExecutionLabPanel";
import { SecurityAuditPanel, type SecurityPosture } from "./SecurityAuditPanel";
import { DatasetManagerPanel, type CatalogEntry } from "./DatasetManagerPanel";
import { WhatIfPanel } from "./WhatIfPanel";

export type ActiveTab =
  | "overview"
  | "studio"
  | "datasets"
  | "readiness"
  | "graphrag"
  | "monitor"
  | "execution"
  | "whatif"
  | "reports"
  | "workflows"
  | "research"
  | "security"
  | "settings";

interface DashboardGridProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  health: HealthStatus | null;
  datasets: DatasetListItem[];
  selectedDatasetId: string;
  onSelectDataset: (id: string) => void;
  onUploadFile: (file: File) => Promise<void>;
  profile: DatasetProfile | null;
  query: string;
  onQueryChange: (q: string) => void;
  onRunAnalysis: (overrideQuery?: string) => void;
  isRunning: boolean;
  events: PipelineEvent[];
  chart: PlotlyFigure | null;
  generatedCode: string | null;
  provenance: Record<string, unknown> | null;
  brief: ExecutiveBriefData | null;
  routingInfo: { tier?: string; model?: string } | null;
  oversightStatus: "pending_review" | "approved" | "flagged";
  reviewerNote: string;
  onOversightChange: (status: "pending_review" | "approved" | "flagged") => void;
  onReviewerNoteChange: (note: string) => void;
  onExportPdf: () => Promise<void>;
  onDispatchWorkflow: () => Promise<void>;
  isExportingPdf: boolean;
  monitorScan: MonitorScanResult | null;
  suggestedQueries: string[];
  watches: WatchRule[];
  alerts: MonitorAlert[];
  isScanning: boolean;
  onRescanMonitor: () => void;
  onCreateWatch: (payload: {
    dataset_id: string;
    name: string;
    interval_seconds: number;
    min_severity: string;
    readiness_threshold: number;
  }) => Promise<void>;
  onRunWatchNow: (watchId: string) => Promise<void>;
  onDeleteWatch: (watchId: string) => Promise<void>;
  onAckAlert: (alertId: string) => Promise<void>;
  readiness: ReadinessReport | null;
  prepResult: PreparationResult | null;
  isReadinessLoading: boolean;
  onRefreshReadiness: () => void;
  onAutoPrepare: () => Promise<void>;
  integrations: WorkflowIntegration[];
  deliveries: WorkflowDelivery[];
  onCreateIntegration: (payload: {
    name: string;
    channel: "webhook" | "slack" | "teams" | "discord";
    target_url: string;
    trigger_on: string[];
  }) => Promise<void>;
  onTestIntegration: (id: string) => Promise<void>;
  onDeleteIntegration: (id: string) => Promise<void>;
  apiBase: string;
  reports: ReportJobRecord[];
  onRefreshReports: () => void;
  onDeleteReport: (id: string) => Promise<void>;
  onQuickExport: (fmt: "pdf" | "xlsx") => Promise<void>;
  isQuickExporting: boolean;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  // Research & Enterprise Additions
  dagNodes: Record<string, unknown>[];
  currentRunId: string | null;
  currentAttempts: AttemptRecord[];
  runs: RunSummary[];
  onRefreshRuns: () => void;
  lineageResult: Record<string, unknown> | null;
  onTraceChartClick: (xVal: string, yVal: unknown) => void;
  catalog: CatalogEntry[];
  onRefreshCatalog: () => void;
  graphData: { nodes: GraphNode[]; edges: GraphEdge[] } | null;
  onRefreshGraph: () => void;
  securityPosture: SecurityPosture | null;
  onRefreshSecurity: () => void;
  benchmarkData: { latest_measured: BenchmarkReport | null; paper_reference_figure_4: PaperRefItem[] } | null;
  onRefreshBenchmarks: () => void;
  llmStatus: Record<string, unknown> | null;
  autoDashboard: Record<string, unknown> | null;
  onGenerateAutoDashboard: (datasetId?: string) => Promise<void>;
  isAutoDashLoading: boolean;
}

export function DashboardGrid(props: DashboardGridProps) {
  const {
    activeTab,
    onTabChange,
    health,
    datasets,
    selectedDatasetId,
    onSelectDataset,
    onUploadFile,
    profile,
    query,
    onQueryChange,
    onRunAnalysis,
    isRunning,
    events,
    chart,
    generatedCode,
    provenance,
    brief,
    routingInfo,
    oversightStatus,
    reviewerNote,
    onOversightChange,
    onReviewerNoteChange,
    onExportPdf,
    onDispatchWorkflow,
    isExportingPdf,
    monitorScan,
    suggestedQueries,
    watches,
    alerts,
    isScanning,
    onRescanMonitor,
    onCreateWatch,
    onRunWatchNow,
    onDeleteWatch,
    onAckAlert,
    readiness,
    prepResult,
    isReadinessLoading,
    onRefreshReadiness,
    onAutoPrepare,
    integrations,
    deliveries,
    onCreateIntegration,
    onTestIntegration,
    onDeleteIntegration,
    apiBase,
    reports,
    onRefreshReports,
    onDeleteReport,
    onQuickExport,
    isQuickExporting,
    theme,
    onToggleTheme,
    dagNodes,
    currentRunId,
    currentAttempts,
    runs,
    onRefreshRuns,
    lineageResult,
    onTraceChartClick,
    catalog,
    onRefreshCatalog,
    graphData,
    onRefreshGraph,
    securityPosture,
    onRefreshSecurity,
    benchmarkData,
    onRefreshBenchmarks,
    llmStatus,
    autoDashboard,
    onGenerateAutoDashboard,
    isAutoDashLoading,
  } = props;

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [colSearch, setColSearch] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    window.scrollTo(0, 0);
  }, [activeTab]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      await onUploadFile(file);
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const unackCount = alerts.filter((a) => !a.acknowledged).length;

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: string | number }[] = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
    { id: "studio", label: "Analyst Studio", icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
    { id: "datasets", label: "Dataset Manager", icon: <Database className="h-4 w-4 shrink-0" />, badge: datasets.length },
    { id: "readiness", label: "Data Readiness", icon: <CheckSquare className="h-4 w-4 shrink-0" />, badge: readiness ? `${readiness.overall_score}%` : undefined },
    { id: "graphrag", label: "Knowledge Graph", icon: <Network className="h-4 w-4 shrink-0" /> },
    { id: "monitor", label: "AI Monitor", icon: <Activity className="h-4 w-4 shrink-0" />, badge: unackCount > 0 ? unackCount : undefined },
    { id: "execution", label: "Execution Lab", icon: <GitCompare className="h-4 w-4 shrink-0" /> },
    { id: "whatif", label: "What-if Analysis", icon: <Sliders className="h-4 w-4 shrink-0" /> },
    { id: "reports", label: "Reports", icon: <FileCheck2 className="h-4 w-4 shrink-0" />, badge: reports.length || undefined },
    { id: "workflows", label: "Workflows", icon: <Webhook className="h-4 w-4 shrink-0" /> },
    { id: "research", label: "Research Lab", icon: <FlaskConical className="h-4 w-4 shrink-0" /> },
    { id: "security", label: "Security & Audit", icon: <ShieldCheck className="h-4 w-4 shrink-0" /> },
    { id: "settings", label: "Settings & Demo", icon: <Settings className="h-4 w-4 shrink-0" /> },
  ];

  const filteredCols = (profile?.columns || []).filter((c) =>
    c.name.toLowerCase().includes(colSearch.toLowerCase())
  );

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-[#060913] dark:bg-[radial-gradient(ellipse_at_top,#0f172a_0%,#060913_60%,#04060d_100%)] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#060913]/90 backdrop-blur-xl">
        <div className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:border-cyan-500"
              title="Toggle Sidebar"
            >
              {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
            <AdaLogo className="h-8 w-8 rounded-xl shadow-md shadow-cyan-500/20" />
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                Autonomous Data Analyst
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Multi-Agent Enterprise Intelligence Engine
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={selectedDatasetId}
              onChange={(e) => onSelectDataset(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              {datasets.map((d) => (
                <option key={d.dataset_id} value={d.dataset_id}>
                  {d.file_name}
                </option>
              ))}
            </select>

            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-700 dark:text-emerald-300">
              <Shield className="h-3 w-3" />
              {health?.sandbox_mode || "local"}
            </span>

            {routingInfo?.model && (
              <span className="hidden lg:inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-700 dark:text-cyan-300">
                <Cpu className="h-3 w-3" />
                {routingInfo.model}
              </span>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-indigo-600" />}
            </button>

            <div className="relative">
              <button
                type="button"
                disabled={!selectedDatasetId || isQuickExporting}
                onClick={() => setShowExportMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-600 px-3 py-1.5 text-xs font-semibold text-white shadow-md disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {isQuickExporting ? "Exporting..." : "Export Report"}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {showExportMenu && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1526] p-1.5 shadow-2xl z-50">
                  <button
                    type="button"
                    onClick={() => { setShowExportMenu(false); onQuickExport("pdf"); }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileText className="h-4 w-4 text-rose-500" />
                    <div><p className="font-semibold">Export as PDF</p><p className="text-[10px] text-slate-400">Executive A4 report</p></div>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowExportMenu(false); onQuickExport("xlsx"); }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
                    <div><p className="font-semibold">Export as Excel</p><p className="text-[10px] text-slate-400">Multi-sheet workbook</p></div>
                  </button>
                  <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => { setShowExportMenu(false); setIsExportModalOpen(true); }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-cyan-600 dark:text-cyan-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    <div><p className="font-semibold">Customize &amp; Export</p><p className="text-[10px] text-slate-400">Sections, format &amp; privacy</p></div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Body with Collapsible Sidebar */}
      <div className="flex flex-1 overflow-hidden">
        {sidebarOpen && (
          <aside className="w-56 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white/70 dark:bg-slate-950/60 p-3 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-cyan-500/10 text-cyan-700 dark:text-cyan-200 border border-cyan-500/40"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-cyan-700 dark:text-cyan-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
              <label className="cursor-pointer w-full flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500">
                <Upload className="h-3.5 w-3.5" />
                {isUploading ? "Uploading..." : "Upload Dataset"}
                <input
                  type="file"
                  accept=".csv,.tsv,.parquet,.pq,.sqlite,.db,.sqlite3,.xlsx,.xls,.json,.jsonl,.xml,.log"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </aside>
        )}

        <main ref={mainScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* OVERVIEW */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-6 shadow-lg flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Enterprise Intelligence Overview — {selectedDatasetId}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Autonomous HL-G / LL-G multi-chart dashboard generation, provenance verification &amp; research benchmarking
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onGenerateAutoDashboard(selectedDatasetId)}
                  disabled={isAutoDashLoading}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
                >
                  <Sparkles className="h-4 w-4" />
                  {isAutoDashLoading ? "Generating Auto-Dashboard..." : "Generate Autonomous Dashboard"}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                  <span className="text-[11px] text-slate-500">Records / Columns</span>
                  <p className="text-2xl font-bold mt-1">{profile ? `${profile.row_count.toLocaleString()} × ${profile.column_count}` : "—"}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                  <span className="text-[11px] text-slate-500">Data Readiness</span>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{readiness ? `${readiness.overall_score}% (${readiness.grade})` : "—"}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                  <span className="text-[11px] text-slate-500">Proactive Signals</span>
                  <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{monitorScan?.anomaly_count ?? 0}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                  <span className="text-[11px] text-slate-500">Active AI Model</span>
                  <p className="text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400 mt-2 truncate">{health?.fast_model || "—"}</p>
                </div>
              </div>

              {autoDashboard && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Autonomous Two-Stage Dashboard (Domain: {String(autoDashboard.domain)})
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {String((autoDashboard.executive_summary as Record<string, unknown>)?.summary || "")}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {((autoDashboard.charts as { chart_id: string; plotly_spec: PlotlyFigure }[]) || []).slice(0, 4).map((ch) => (
                      <InteractiveChart
                        key={ch.chart_id}
                        chart={ch.plotly_spec}
                        generatedCode={null}
                        isLoading={false}
                        theme={theme}
                        onElementClick={onTraceChartClick}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3-PANEL ANALYST STUDIO */}
          {activeTab === "studio" && (
            <div className="space-y-4">
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-4 shadow-lg space-y-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onRunAnalysis();
                  }}
                  className="flex flex-wrap gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => setLeftPanelOpen((v) => !v)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-xs text-slate-600 dark:text-slate-300"
                    title="Toggle Data Explorer"
                  >
                    {leftPanelOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
                  </button>
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => onQueryChange(e.target.value)}
                    placeholder="Ask an analytical question..."
                    className="flex-1 min-w-[220px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={isRunning || !query.trim() || !selectedDatasetId}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {isRunning ? "Analyzing..." : "Analyze"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightPanelOpen((v) => !v)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-xs text-slate-600 dark:text-slate-300"
                    title="Toggle AI Intelligence Panel"
                  >
                    {rightPanelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
                  </button>
                </form>

                {suggestedQueries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Contextual Suggestions:</span>
                    {suggestedQueries.slice(0, 3).map((sq) => (
                      <button
                        key={sq}
                        type="button"
                        onClick={() => onQueryChange(sq)}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:border-cyan-500/40"
                      >
                        {sq}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Panel: Data Explorer */}
                {leftPanelOpen && (
                  <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-4 shadow-lg space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Data Explorer</h3>
                      <span className="text-[11px] font-mono text-cyan-600 dark:text-cyan-400">{profile?.row_count || 0} rows</span>
                    </div>
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
                      <input
                        type="text"
                        value={colSearch}
                        onChange={(e) => setColSearch(e.target.value)}
                        placeholder="Filter columns..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800/60 text-xs">
                      {filteredCols.map((c) => (
                        <div key={c.name} className="py-2 flex items-center justify-between gap-2">
                          <span className="font-mono text-cyan-700 dark:text-cyan-300 truncate">{c.name}</span>
                          <span className="text-[10px] text-slate-500 shrink-0">{c.dtype}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Center Panel: Analysis Workspace */}
                <div className={`${leftPanelOpen && rightPanelOpen ? "lg:col-span-5" : leftPanelOpen || rightPanelOpen ? "lg:col-span-8" : "lg:col-span-12"} space-y-5`}>
                  <InteractiveChart
                    chart={chart}
                    generatedCode={generatedCode}
                    isLoading={isRunning}
                    theme={theme}
                    onElementClick={onTraceChartClick}
                  />

                  {lineageResult && (
                    <div className="rounded-2xl border border-cyan-500/40 bg-white dark:bg-slate-900/70 p-4 shadow-lg space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-cyan-700 dark:text-cyan-300">
                          Bidirectional Lineage ({String(lineageResult.granularity)})
                        </span>
                        <span className="text-slate-500">
                          {String(lineageResult.matching_row_count || 0)} matching source rows
                        </span>
                      </div>
                      {Array.isArray(lineageResult.records) && lineageResult.records.length > 0 ? (
                        <div className="max-h-40 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 p-2 font-mono text-[11px]">
                          {lineageResult.records.slice(0, 8).map((r: Record<string, unknown>, idx: number) => (
                            <div key={idx} className="py-0.5 border-b border-slate-100 dark:border-slate-800/50 truncate">
                              {JSON.stringify(r)}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-slate-500">{String(lineageResult.reason || "Click a chart bar or point to inspect source rows.")}</p>
                      )}
                    </div>
                  )}

                  <TerminalLog events={events} isRunning={isRunning} />
                </div>

                {/* Right Panel: AI Intelligence & 5-Agent Activity */}
                {rightPanelOpen && (
                  <div className="lg:col-span-4 space-y-5">
                    {dagNodes.length > 0 && (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-4 shadow-lg space-y-2.5">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Live 5-Agent Execution
                        </h3>
                        <div className="space-y-1.5">
                          {dagNodes.map((n, i) => (
                            <div key={i} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-1.5 text-xs">
                              <span className="font-medium truncate">{String(n.title || n.agent)}</span>
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                n.status === "completed"
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                                  : n.status === "running" || n.status === "retrying"
                                  ? "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300"
                                  : "bg-slate-200 dark:bg-slate-800 text-slate-500"
                              }`}>
                                {String(n.status)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <ExecutiveBrief
                      brief={brief}
                      provenance={provenance}
                      isLoading={isRunning}
                      oversightStatus={oversightStatus}
                      reviewerNote={reviewerNote}
                      onOversightChange={onOversightChange}
                      onReviewerNoteChange={onReviewerNoteChange}
                      onExportPdf={onExportPdf}
                      onDispatchWorkflow={onDispatchWorkflow}
                      isExportingPdf={isExportingPdf}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "datasets" && (
            <DatasetManagerPanel
              apiBase={apiBase}
              catalog={catalog}
              selectedDatasetId={selectedDatasetId}
              onSelectDataset={onSelectDataset}
              onUploadFile={onUploadFile}
              onRefresh={onRefreshCatalog}
              onGenerateAutoDashboard={async (id) => {
                await onGenerateAutoDashboard(id);
                onTabChange("overview");
              }}
            />
          )}

          {activeTab === "readiness" && (
            <ReadinessPanel
              readiness={readiness}
              prepResult={prepResult}
              isLoading={isReadinessLoading}
              onRefresh={onRefreshReadiness}
              onAutoPrepare={onAutoPrepare}
            />
          )}

          {activeTab === "graphrag" && (
            <KnowledgeGraphPanel
              apiBase={apiBase}
              datasetId={selectedDatasetId}
              graph={graphData}
              onRefresh={onRefreshGraph}
            />
          )}

          {activeTab === "monitor" && (
            <MonitorPanel
              datasetId={selectedDatasetId}
              scan={monitorScan}
              watches={watches}
              alerts={alerts}
              suggestedQueries={suggestedQueries}
              isScanning={isScanning}
              onRescan={onRescanMonitor}
              onInvestigateQuery={(q) => {
                onQueryChange(q);
                onTabChange("studio");
                onRunAnalysis(q);
              }}
              onCreateWatch={onCreateWatch}
              onRunWatchNow={onRunWatchNow}
              onDeleteWatch={onDeleteWatch}
              onAckAlert={onAckAlert}
            />
          )}

          {activeTab === "execution" && (
            <ExecutionLabPanel
              apiBase={apiBase}
              currentRunId={currentRunId}
              currentAttempts={currentAttempts}
              runs={runs}
              onRefreshRuns={onRefreshRuns}
            />
          )}

          {activeTab === "whatif" && <WhatIfPanel />}

          {activeTab === "reports" && (
            <ReportsHistoryPanel
              apiBase={apiBase}
              reports={reports}
              onRefresh={onRefreshReports}
              onDelete={onDeleteReport}
              onOpenExportModal={() => setIsExportModalOpen(true)}
            />
          )}

          {activeTab === "workflows" && (
            <WorkflowsPanel
              datasetId={selectedDatasetId}
              integrations={integrations}
              deliveries={deliveries}
              onCreateIntegration={onCreateIntegration}
              onTestIntegration={onTestIntegration}
              onDeleteIntegration={onDeleteIntegration}
            />
          )}

          {activeTab === "research" && (
            <ResearchLabPanel
              apiBase={apiBase}
              measured={benchmarkData?.latest_measured ?? null}
              paperRef={benchmarkData?.paper_reference_figure_4 || []}
              onRefresh={onRefreshBenchmarks}
            />
          )}

          {activeTab === "security" && (
            <SecurityAuditPanel
              apiBase={apiBase}
              posture={securityPosture}
              onRefresh={onRefreshSecurity}
            />
          )}

          {activeTab === "settings" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-6 shadow-lg space-y-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  AI Provider &amp; Model Configuration (Server-Side)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <span className="text-slate-500">Provider</span>
                    <p className="font-mono font-bold mt-1">{String(llmStatus?.provider_name || "—")}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <span className="text-slate-500">Fast / Reasoning Models</span>
                    <p className="font-mono font-bold mt-1">{String(llmStatus?.fast_model || "—")} / {String(llmStatus?.reasoning_model || "—")}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <span className="text-slate-500">API Key Policy</span>
                    <p className="font-semibold text-emerald-600 dark:text-emerald-400 mt-1">Server-Side Only (Never Exposed)</p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-6 shadow-lg space-y-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Final-Year Project Demonstration Mode (Synthetic Datasets)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  {[
                    { title: "1. Sales Revenue & Margin", ds: "sample_enterprise_sales.csv", q: "Total revenue and average profit margin by region" },
                    { title: "2. Finance Cash-Flow Volatility", ds: "demo_financial_transactions.csv", q: "Analyze weekly revenue, expense, and cash_flow trend by business_unit" },
                    { title: "3. Healthcare Readmissions", ds: "demo_hospital_readmissions.csv", q: "Compare 30-day readmitted_30d rate and length_of_stay across departments" },
                    { title: "4. Manufacturing IoT Anomalies", ds: "demo_manufacturing_iot.csv", q: "Detect temperature_c and vibration_mm_s anomalies across machine_line" },
                    { title: "5. Multi-Table GraphRAG SQLite", ds: "demo_sales_relational.sqlite", q: "Compare total revenue across customer segments and product categories" },
                  ].map((sc) => (
                    <button
                      key={sc.title}
                      type="button"
                      onClick={() => {
                        onSelectDataset(sc.ds);
                        onQueryChange(sc.q);
                        onTabChange("studio");
                      }}
                      className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 hover:border-cyan-500 transition"
                    >
                      <p className="font-semibold text-cyan-700 dark:text-cyan-300">{sc.title}</p>
                      <p className="text-[11px] text-slate-500 mt-1">{sc.ds}</p>
                      <p className="text-slate-700 dark:text-slate-300 mt-1.5">{sc.q}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      <ExportReportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        apiBase={apiBase}
        datasetId={selectedDatasetId}
        query={query}
        tableName={profile?.table_name}
        oversightStatus={oversightStatus}
        reviewerNote={reviewerNote}
        sessionBrief={brief as unknown as Record<string, unknown> | null}
        sessionProvenance={provenance}
        sessionChart={chart as unknown as Record<string, unknown> | null}
        sessionCode={generatedCode}
        sessionEvents={events as unknown as Record<string, unknown>[]}
        onReportCreated={async () => {
          onRefreshReports();
        }}
      />
    </div>
  );
}
