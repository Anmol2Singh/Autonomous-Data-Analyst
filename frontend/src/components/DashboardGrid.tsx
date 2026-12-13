"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Database,
  Upload,
  Shield,
  Cpu,
  ChevronDown,
  ChevronRight,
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
  Search,
  Sparkles,
  Table2,
  LayoutGrid,
  BookOpen,
  BrainCircuit,
  Palette,
  Terminal,
  HelpCircle,
  FolderKanban,
  ChevronUp,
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
import { SettingsPanel } from "./SettingsPanel";
import { CommandPalette, type CommandItem } from "./CommandPalette";
import { DataExplorerPanel } from "./DataExplorerPanel";
import { VisualizationStudioPanel } from "./VisualizationStudioPanel";
import { DashboardBuilderPanel, type SavedDashboard } from "./DashboardBuilderPanel";
import { PredictiveAnalyticsPanel } from "./PredictiveAnalyticsPanel";
import { SemanticLayerPanel, type SemanticMetric } from "./SemanticLayerPanel";
import { AnalystStudioPanel } from "./AnalystStudioPanel";

export type ActiveTab =
  | "overview"
  | "studio"
  | "dashboards"
  | "reports"
  | "datasets"
  | "explorer"
  | "readiness"
  | "graphrag"
  | "semantic"
  | "vizstudio"
  | "execution"
  | "predictive"
  | "whatif"
  | "research"
  | "workflows"
  | "monitor"
  | "security"
  | "settings"
  | "help";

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
  onStopAnalysis: () => void;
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
  onSetTheme: (theme: "dark" | "light" | "system") => void;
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
  onRefreshLlmStatus: () => void;
  autoDashboard: Record<string, unknown> | null;
  onGenerateAutoDashboard: (datasetId?: string) => Promise<void>;
  isAutoDashLoading: boolean;
  semanticMetrics: SemanticMetric[];
  onSaveSemanticMetric: (metric: Partial<SemanticMetric>) => Promise<void>;
  onDeleteSemanticMetric: (id: string) => Promise<void>;
  dashboards: SavedDashboard[];
  onSaveDashboard: (dash: Partial<SavedDashboard>) => Promise<void>;
  onDeleteDashboard: (id: string) => Promise<void>;
  projects: { id: string; name: string }[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => Promise<void>;
}

interface NavGroup {
  group: string;
  items: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: string | number }[];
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
    onStopAnalysis,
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
    onSetTheme,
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
    onRefreshLlmStatus,
    autoDashboard,
    onGenerateAutoDashboard,
    isAutoDashLoading,
    semanticMetrics,
    onSaveSemanticMetric,
    onDeleteSemanticMetric,
    dashboards,
    onSaveDashboard,
    onDeleteDashboard,
    projects,
    activeProjectId,
    onSelectProject,
    onCreateProject,
  } = props;

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleTab, setConsoleTab] = useState<"logs" | "sql" | "python">("logs");
  const [paletteOpen, setPaletteOpen] = useState(false);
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

  // Global keyboard shortcuts: Ctrl+K (Palette), Ctrl+B (Sidebar)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        group: "WORKSPACE",
        items: [
          { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
          { id: "studio", label: "Analyst Studio", icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
          { id: "dashboards", label: "Dashboards", icon: <LayoutGrid className="h-4 w-4 shrink-0" />, badge: dashboards.length || undefined },
          { id: "reports", label: "Reports", icon: <FileCheck2 className="h-4 w-4 shrink-0" />, badge: reports.length || undefined },
        ],
      },
      {
        group: "DATA MANAGEMENT",
        items: [
          { id: "datasets", label: "Dataset Manager", icon: <Database className="h-4 w-4 shrink-0" />, badge: datasets.length || undefined },
          { id: "explorer", label: "Data Explorer", icon: <Table2 className="h-4 w-4 shrink-0" /> },
          { id: "readiness", label: "Data Readiness", icon: <CheckSquare className="h-4 w-4 shrink-0" />, badge: readiness ? `${readiness.overall_score}%` : undefined },
          { id: "graphrag", label: "Knowledge Graph", icon: <Network className="h-4 w-4 shrink-0" /> },
          { id: "semantic", label: "Semantic Layer", icon: <BookOpen className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        group: "ANALYTICAL TOOLS",
        items: [
          { id: "vizstudio", label: "Visualization Studio", icon: <Palette className="h-4 w-4 shrink-0" /> },
          { id: "execution", label: "Execution Lab", icon: <GitCompare className="h-4 w-4 shrink-0" /> },
          { id: "predictive", label: "Predictive & Stats", icon: <BrainCircuit className="h-4 w-4 shrink-0" /> },
          { id: "whatif", label: "What-if Analysis", icon: <Sliders className="h-4 w-4 shrink-0" /> },
          { id: "research", label: "Research Lab", icon: <FlaskConical className="h-4 w-4 shrink-0" /> },
          { id: "workflows", label: "Workflows", icon: <Webhook className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        group: "GOVERNANCE",
        items: [
          { id: "monitor", label: "AI Monitor", icon: <Activity className="h-4 w-4 shrink-0" />, badge: unackCount > 0 ? unackCount : undefined },
          { id: "security", label: "Security & Audit", icon: <ShieldCheck className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        group: "SYSTEM",
        items: [
          { id: "settings", label: "Settings", icon: <Settings className="h-4 w-4 shrink-0" /> },
          { id: "help", label: "Help & Docs", icon: <HelpCircle className="h-4 w-4 shrink-0" /> },
        ],
      },
    ],
    [dashboards.length, reports.length, datasets.length, readiness, unackCount]
  );

  const commandItems: CommandItem[] = useMemo(() => {
    const list: CommandItem[] = [];
    for (const grp of navGroups) {
      for (const it of grp.items) {
        list.push({
          id: `nav-${it.id}`,
          label: it.label,
          category: grp.group,
          onSelect: () => onTabChange(it.id),
        });
      }
    }
    for (const ds of datasets) {
      list.push({
        id: `ds-${ds.dataset_id}`,
        label: `Switch dataset: ${ds.file_name}`,
        category: "Dataset",
        hint: ds.file_format,
        onSelect: () => onSelectDataset(ds.dataset_id),
      });
    }
    list.push({
      id: "act-theme",
      label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Theme`,
      category: "Action",
      onSelect: onToggleTheme,
    });
    return list;
  }, [navGroups, datasets, theme, onTabChange, onSelectDataset, onToggleTheme]);

  const toggleGroup = (g: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  };

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-[#F8FAFC] dark:bg-[#060913] text-[#0F172A] dark:text-[#F1F5F9] transition-colors">
      {/* Global Header (56–64px) */}
      <header className="h-14 shrink-0 z-30 border-b border-[#E2E8F0] dark:border-slate-800 bg-white/95 dark:bg-[#060913]/95 backdrop-blur-md px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:border-[#0891B2]"
            title="Toggle Sidebar (Ctrl+B)"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <AdaLogo className="h-8 w-8 rounded-lg shrink-0" />
          <div className="hidden sm:block leading-tight">
            <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              Autonomous Data Analyst
            </h1>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              ADA 2.0 • Multi-Agent Enterprise Intelligence
            </p>
          </div>

          {/* Project Selector */}
          <div className="hidden xl:flex items-center gap-1.5 ml-2 pl-3 border-l border-slate-200 dark:border-slate-800">
            <FolderKanban className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={activeProjectId}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  const name = window.prompt("New Project Name:");
                  if (name && name.trim()) onCreateProject(name.trim());
                } else {
                  onSelectProject(e.target.value);
                }
              }}
              className="h-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 text-xs text-slate-800 dark:text-slate-200"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="__new__">+ New Project...</option>
            </select>
          </div>
        </div>

        {/* Global Search / Ctrl+K */}
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="hidden md:flex items-center justify-between gap-4 w-64 lg:w-80 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-500 hover:border-[#0891B2] transition"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5" />
            Search workspaces, datasets...
          </span>
          <kbd className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-mono">
            Ctrl+K
          </kbd>
        </button>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <select
            value={selectedDatasetId}
            onChange={(e) => onSelectDataset(e.target.value)}
            className="h-9 max-w-[180px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            {datasets.map((d) => (
              <option key={d.dataset_id} value={d.dataset_id}>
                {d.file_name}
              </option>
            ))}
          </select>

          <span className="hidden lg:inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-700 dark:text-emerald-300">
            <Shield className="h-3 w-3" />
            {health?.sandbox_mode || "local"}
          </span>

          <button
            type="button"
            onClick={onToggleTheme}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
            title="Toggle Light / Dark Theme"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
          </button>

          <button
            type="button"
            onClick={() => onTabChange("settings")}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-[#0891B2]"
            title="Settings & API Key"
          >
            <Settings className="h-4 w-4" />
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={!selectedDatasetId || isQuickExporting}
              onClick={() => setShowExportMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-3 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isQuickExporting ? "Exporting..." : "Export"}</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1526] p-1.5 shadow-xl z-50">
                <button
                  type="button"
                  onClick={() => { setShowExportMenu(false); onQuickExport("pdf"); }}
                  className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileText className="h-4 w-4 text-rose-500" /> Export as PDF
                </button>
                <button
                  type="button"
                  onClick={() => { setShowExportMenu(false); onQuickExport("xlsx"); }}
                  className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-500" /> Export as Excel
                </button>
                <button
                  type="button"
                  onClick={() => { setShowExportMenu(false); setIsExportModalOpen(true); }}
                  className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <SlidersHorizontal className="h-4 w-4 text-cyan-500" /> Customize &amp; Export
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Grouped Collapsible Sidebar (~230px expanded, ~60px collapsed) */}
        <aside
          className={`${
            sidebarCollapsed ? "w-[60px]" : "w-[230px]"
          } shrink-0 border-r border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-950/70 p-2 flex flex-col justify-between overflow-y-auto transition-all duration-150`}
        >
          <div className="space-y-3">
            {navGroups.map((grp) => {
              const isGrpCollapsed = collapsedGroups.has(grp.group);
              return (
                <div key={grp.group} className="space-y-0.5">
                  {!sidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(grp.group)}
                      className="w-full flex items-center justify-between px-2 py-1 text-[10px] font-bold tracking-wider text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <span>{grp.group}</span>
                      {isGrpCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  )}
                  {(!isGrpCollapsed || sidebarCollapsed) &&
                    grp.items.map((item) => {
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={item.label}
                          onClick={() => onTabChange(item.id)}
                          className={`w-full flex items-center ${
                            sidebarCollapsed ? "justify-center px-0" : "justify-between px-2.5"
                          } gap-2 rounded-lg py-1.5 text-xs font-medium transition ${
                            active
                              ? "bg-[#0891B2]/10 text-[#0891B2] dark:text-cyan-300 border border-[#0891B2]/30"
                              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-200"
                          }`}
                        >
                          <span className="flex items-center gap-2.5 truncate">
                            {item.icon}
                            {!sidebarCollapsed && <span>{item.label}</span>}
                          </span>
                          {!sidebarCollapsed && item.badge !== undefined && (
                            <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-[#0891B2]">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              );
            })}
          </div>

          <div className="pt-2 mt-2 border-t border-slate-200 dark:border-slate-800">
            <label
              title="Upload Dataset"
              className="cursor-pointer w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0891B2]"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              {!sidebarCollapsed && <span>{isUploading ? "Uploading..." : "Connect Dataset"}</span>}
              <input
                type="file"
                accept=".csv,.tsv,.parquet,.pq,.sqlite,.db,.sqlite3,.xlsx,.xls,.json,.jsonl,.xml,.log"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </aside>

        {/* Central Workspace */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <main ref={mainScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            {activeTab === "overview" && (
              <div className="space-y-6">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      Enterprise Intelligence Overview
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Active dataset: <span className="font-mono text-[#0891B2]">{selectedDatasetId || "None"}</span> • {profile ? `${profile.row_count.toLocaleString()} rows × ${profile.column_count} columns` : "Select or upload a dataset"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onTabChange("studio")}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:border-[#0891B2]"
                    >
                      Open Analyst Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => onGenerateAutoDashboard(selectedDatasetId)}
                      disabled={isAutoDashLoading || !selectedDatasetId}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {isAutoDashLoading ? "Generating..." : "Generate Auto-Dashboard"}
                    </button>
                  </div>
                </div>

                {/* Live System Summary Cards */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                    <p className="text-xs text-slate-500">Available Datasets</p>
                    <p className="mt-1 text-2xl font-bold">{datasets.length}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                    <p className="text-xs text-slate-500">Data Readiness</p>
                    <p className="mt-1 text-2xl font-bold text-[#0891B2]">
                      {readiness ? `${readiness.overall_score}%` : "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                    <p className="text-xs text-slate-500">Executed Runs</p>
                    <p className="mt-1 text-2xl font-bold">{runs.length}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                    <p className="text-xs text-slate-500">Generated Reports</p>
                    <p className="mt-1 text-2xl font-bold">{reports.length}</p>
                  </div>
                </div>

                {autoDashboard && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-5 space-y-1.5">
                      <p className="text-xs font-bold uppercase text-[#0891B2]">
                        HL-G / LL-G Autonomous Executive Summary
                      </p>
                      {typeof autoDashboard.executive_summary === "object" &&
                      autoDashboard.executive_summary !== null ? (
                        <>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            {String((autoDashboard.executive_summary as Record<string, unknown>).headline || "")}
                          </h3>
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {String((autoDashboard.executive_summary as Record<string, unknown>).summary || "")}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-slate-800 dark:text-slate-200">
                          {String(autoDashboard.executive_summary || "")}
                        </p>
                      )}
                    </div>

                    {Array.isArray(autoDashboard.kpis) && autoDashboard.kpis.length > 0 && (
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {(autoDashboard.kpis as { label?: string; name?: string; formatted_value?: string; value?: unknown }[]).slice(0, 4).map((kpi, idx) => (
                          <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3.5">
                            <p className="text-[11px] text-slate-500">{kpi.label || kpi.name || `KPI ${idx + 1}`}</p>
                            <p className="mt-1 text-lg font-bold text-[#0891B2]">
                              {kpi.formatted_value ?? String(kpi.value ?? "—")}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      {((autoDashboard.charts as { title?: string; plotly_spec?: PlotlyFigure; figure?: PlotlyFigure }[]) || []).map((c, idx) => (
                        <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                          <h3 className="text-xs font-semibold mb-2">{c.title || `Chart ${idx + 1}`}</h3>
                          <InteractiveChart
                            chart={c.plotly_spec || c.figure || null}
                            generatedCode={null}
                            isLoading={false}
                            theme={theme}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === "studio" && (
              <AnalystStudioPanel
                datasetId={selectedDatasetId}
                profile={profile}
                theme={theme}
                query={query}
                onQueryChange={onQueryChange}
                onRunAnalysis={onRunAnalysis}
                onStopAnalysis={onStopAnalysis}
                isRunning={isRunning}
                suggestedQueries={suggestedQueries}
                chart={chart}
                generatedCode={generatedCode}
                provenance={provenance}
                brief={brief}
                routingInfo={routingInfo}
                oversightStatus={oversightStatus}
                reviewerNote={reviewerNote}
                onOversightChange={onOversightChange}
                onReviewerNoteChange={onReviewerNoteChange}
                onExportPdf={onExportPdf}
                onDispatchWorkflow={onDispatchWorkflow}
                isExportingPdf={isExportingPdf}
                events={events}
                dagNodes={dagNodes}
                lineageResult={lineageResult}
                onTraceChartClick={onTraceChartClick}
                onOpenDataExplorer={() => onTabChange("explorer")}
              />
            )}

            {activeTab === "dashboards" && (
              <DashboardBuilderPanel
                dashboards={dashboards}
                selectedDatasetId={selectedDatasetId}
                theme={theme}
                onSaveDashboard={onSaveDashboard}
                onDeleteDashboard={onDeleteDashboard}
                onGenerateAutoDashboard={onGenerateAutoDashboard}
                isAutoDashLoading={isAutoDashLoading}
              />
            )}

            {activeTab === "reports" && (
              <ReportsHistoryPanel
                reports={reports}
                apiBase={apiBase}
                onRefresh={onRefreshReports}
                onDelete={onDeleteReport}
                onOpenExportModal={() => setIsExportModalOpen(true)}
              />
            )}

            {activeTab === "datasets" && (
              <DatasetManagerPanel
                apiBase={apiBase}
                catalog={catalog}
                selectedDatasetId={selectedDatasetId}
                onSelectDataset={onSelectDataset}
                onUploadFile={onUploadFile}
                onRefresh={onRefreshCatalog}
                onGenerateAutoDashboard={async (dsId) => {
                  await onGenerateAutoDashboard(dsId);
                  onTabChange("overview");
                }}
              />
            )}

            {activeTab === "explorer" && (
              <DataExplorerPanel
                apiBase={apiBase}
                datasetId={selectedDatasetId}
                profile={profile}
                onAskAiAboutColumn={(col) => {
                  onQueryChange(`Analyze distribution, anomalies, and key relationships for ${col}`);
                  onTabChange("studio");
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

            {activeTab === "semantic" && (
              <SemanticLayerPanel
                metrics={semanticMetrics}
                onSaveMetric={onSaveSemanticMetric}
                onDeleteMetric={onDeleteSemanticMetric}
              />
            )}

            {activeTab === "vizstudio" && (
              <VisualizationStudioPanel
                apiBase={apiBase}
                datasetId={selectedDatasetId}
                profile={profile}
                theme={theme}
                onPinToDashboard={async (widget) => {
                  const target = dashboards[0];
                  const nextWidgets = [
                    ...(target?.widgets || []),
                    { id: `w-${Date.now()}`, kind: "chart" as const, title: widget.title, chart: widget.chart },
                  ];
                  await onSaveDashboard({
                    id: target?.id,
                    name: target?.name || `${selectedDatasetId || "Analytics"} Dashboard`,
                    template: target?.template || "General Exploratory Analysis",
                    dataset_id: selectedDatasetId,
                    widgets: nextWidgets,
                  });
                }}
              />
            )}

            {activeTab === "execution" && (
              <ExecutionLabPanel
                apiBase={apiBase}
                datasetId={selectedDatasetId}
                theme={theme}
                currentRunId={currentRunId}
                currentAttempts={currentAttempts}
                runs={runs}
                onRefreshRuns={onRefreshRuns}
              />
            )}

            {activeTab === "predictive" && (
              <PredictiveAnalyticsPanel
                apiBase={apiBase}
                datasetId={selectedDatasetId}
                profile={profile}
              />
            )}

            {activeTab === "whatif" && (
              <WhatIfPanel baselineMetricName={selectedDatasetId || "Primary Metric"} />
            )}

            {activeTab === "research" && (
              <ResearchLabPanel
                apiBase={apiBase}
                measured={benchmarkData?.latest_measured || null}
                paperRef={benchmarkData?.paper_reference_figure_4 || []}
                onRefresh={onRefreshBenchmarks}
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

            {activeTab === "monitor" && (
              <MonitorPanel
                datasetId={selectedDatasetId}
                scan={monitorScan}
                suggestedQueries={suggestedQueries}
                watches={watches}
                alerts={alerts}
                isScanning={isScanning}
                onRescan={onRescanMonitor}
                onInvestigateQuery={(q: string) => {
                  onQueryChange(q);
                  onTabChange("studio");
                }}
                onCreateWatch={onCreateWatch}
                onRunWatchNow={onRunWatchNow}
                onDeleteWatch={onDeleteWatch}
                onAckAlert={onAckAlert}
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
              <SettingsPanel
                apiBase={apiBase}
                llmStatus={llmStatus}
                onRefreshLlmStatus={onRefreshLlmStatus}
                theme={theme}
                onSetTheme={onSetTheme}
                sandboxMode={health?.sandbox_mode || "local"}
                onRunDemoScenario={(ds, q) => {
                  onSelectDataset(ds);
                  onQueryChange(q);
                  onTabChange("studio");
                }}
              />
            )}

            {activeTab === "help" && (
              <div className="max-w-4xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 space-y-4 text-xs">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  ADA 2.0 Help &amp; Keyboard Shortcuts
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <p className="font-mono font-bold text-[#0891B2]">Ctrl + K</p>
                    <p className="text-slate-500 mt-1">Open global Command Palette &amp; search</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <p className="font-mono font-bold text-[#0891B2]">Ctrl + Enter</p>
                    <p className="text-slate-500 mt-1">Run current query in Analyst Studio</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <p className="font-mono font-bold text-[#0891B2]">Ctrl + B</p>
                    <p className="text-slate-500 mt-1">Collapse / Expand left navigation sidebar</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <p className="font-mono font-bold text-[#0891B2]">Esc</p>
                    <p className="text-slate-500 mt-1">Close Command Palette or active modal</p>
                  </div>
                </div>
              </div>
            )}
          </main>

          {/* Collapsible Bottom Agent Execution Console */}
          {consoleOpen && (
            <div className="h-72 shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col">
              <div className="flex items-center justify-between px-4 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs">
                <div className="flex items-center gap-2">
                  {(["logs", "sql", "python"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setConsoleTab(t)}
                      className={`rounded px-2 py-0.5 font-medium uppercase text-[11px] ${
                        consoleTab === t ? "bg-[#0891B2] text-white" : "text-slate-500"
                      }`}
                    >
                      {t === "logs" ? `SSE Telemetry (${events.length})` : t}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setConsoleOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                {consoleTab === "logs" ? (
                  <TerminalLog events={events} isRunning={isRunning} />
                ) : consoleTab === "python" ? (
                  <pre className="p-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                    {generatedCode || "// No Python execution output yet."}
                  </pre>
                ) : (
                  <pre className="p-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                    // Use Execution Lab → SQL Workspace for interactive DuckDB queries.
                  </pre>
                )}
              </div>
            </div>
          )}

          {/* Global Status Bar */}
          <footer className="h-8 shrink-0 border-t border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-950 px-4 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-3 truncate">
              <span className="font-mono text-[#0891B2] truncate">
                {selectedDatasetId || "No dataset"}
              </span>
              {profile && (
                <span>
                  {profile.row_count.toLocaleString()} rows × {profile.column_count} cols
                </span>
              )}
              <span className="hidden sm:inline">Engine: DuckDB + Pandas</span>
              <span className="hidden md:inline">
                Model: {String(llmStatus?.fast_model || routingInfo?.model || "gemini-3.5-flash-lite")}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className={isRunning ? "text-[#0891B2] font-semibold" : ""}>
                {isRunning ? "Running Analysis..." : "Ready"}
              </span>
              <button
                type="button"
                onClick={() => setConsoleOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
              >
                <Terminal className="h-3 w-3" />
                Console
                {consoleOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
              </button>
            </div>
          </footer>
        </div>
      </div>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={commandItems}
      />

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
