"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { DashboardGrid, type ActiveTab } from "@/components/DashboardGrid";
import type { AttemptRecord, RunSummary } from "@/components/ExecutionLabPanel";
import type { CatalogEntry } from "@/components/DatasetManagerPanel";
import type { GraphNode, GraphEdge } from "@/components/KnowledgeGraphPanel";
import type { SecurityPosture } from "@/components/SecurityAuditPanel";
import type { BenchmarkReport, PaperRefItem } from "@/components/ResearchLabPanel";
import type { SemanticMetric } from "@/components/SemanticLayerPanel";
import type { SavedDashboard } from "@/components/DashboardBuilderPanel";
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

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api/v1";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [datasets, setDatasets] = useState<DatasetListItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>("");
  const [profile, setProfile] = useState<DatasetProfile | null>(null);

  // Analyst Studio state
  const [query, setQuery] = useState<string>("");
  const [isRunning, setIsRunning] = useState(false);
  const [events, setEvents] = useState<PipelineEvent[]>([]);
  const [chart, setChart] = useState<PlotlyFigure | null>(null);
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [provenance, setProvenance] = useState<Record<string, unknown> | null>(null);
  const [brief, setBrief] = useState<ExecutiveBriefData | null>(null);
  const [routingInfo, setRoutingInfo] = useState<{ tier?: string; model?: string } | null>(null);
  const [oversightStatus, setOversightStatus] = useState<"pending_review" | "approved" | "flagged">("pending_review");
  const [reviewerNote, setReviewerNote] = useState("");
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Monitor & Auto-Insights state
  const [monitorScan, setMonitorScan] = useState<MonitorScanResult | null>(null);
  const [suggestedQueries, setSuggestedQueries] = useState<string[]>([]);
  const [watches, setWatches] = useState<WatchRule[]>([]);
  const [alerts, setAlerts] = useState<MonitorAlert[]>([]);
  const [isScanning, setIsScanning] = useState(false);

  // Readiness state
  const [readiness, setReadiness] = useState<ReadinessReport | null>(null);
  const [prepResult, setPrepResult] = useState<PreparationResult | null>(null);
  const [isReadinessLoading, setIsReadinessLoading] = useState(false);

  // Workflows state
  const [integrations, setIntegrations] = useState<WorkflowIntegration[]>([]);
  const [deliveries, setDeliveries] = useState<WorkflowDelivery[]>([]);

  // Enterprise Reports state
  const [reports, setReports] = useState<ReportJobRecord[]>([]);
  const [isQuickExporting, setIsQuickExporting] = useState(false);

  // Theme state ("dark" | "light")
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  // Research & Enterprise state
  const [dagNodes, setDagNodes] = useState<Record<string, unknown>[]>([]);
  const [currentRunId, setCurrentRunId] = useState<string | null>(null);
  const [currentAttempts, setCurrentAttempts] = useState<AttemptRecord[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [lineageResult, setLineageResult] = useState<Record<string, unknown> | null>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [graphData, setGraphData] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] } | null>(null);
  const [securityPosture, setSecurityPosture] = useState<SecurityPosture | null>(null);
  const [benchmarkData, setBenchmarkData] = useState<{ latest_measured: BenchmarkReport | null; paper_reference_figure_4: PaperRefItem[] } | null>(null);
  const [llmStatus, setLlmStatus] = useState<Record<string, unknown> | null>(null);
  const [autoDashboard, setAutoDashboard] = useState<Record<string, unknown> | null>(null);
  const [isAutoDashLoading, setIsAutoDashLoading] = useState(false);

  // ADA 2.0 state
  const [semanticMetrics, setSemanticMetrics] = useState<SemanticMetric[]>([]);
  const [dashboards, setDashboards] = useState<SavedDashboard[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("default-workspace");
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("ada_theme");
    const initial = saved === "light" ? "light" : "dark";
    setTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");
  }, []);

  const handleSetTheme = (mode: "dark" | "light" | "system") => {
    const resolved =
      mode === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : mode;
    setTheme(resolved);
    document.documentElement.classList.toggle("dark", resolved === "dark");
    window.localStorage.setItem("ada_theme", resolved);
  };

  const handleToggleTheme = () => {
    handleSetTheme(theme === "dark" ? "light" : "dark");
  };

  const loadGlobalMetadata = useCallback(async () => {
    const [wRes, aRes, wfRes, dRes, repRes, catRes, runsRes, graphRes, secRes, bmRes, llmRes, semRes, dashRes, projRes] = await Promise.all([
      fetch(`${API_BASE}/monitor/watches`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/monitor/alerts`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/workflows`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/workflows/deliveries`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/reports`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/datasets/catalog`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/runs`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/graphrag`).then((r) => r.json()).catch(() => null),
      fetch(`${API_BASE}/security/posture`).then((r) => r.json()).catch(() => null),
      fetch(`${API_BASE}/research/benchmarks`).then((r) => r.json()).catch(() => null),
      fetch(`${API_BASE}/llm/status`).then((r) => r.json()).catch(() => null),
      fetch(`${API_BASE}/semantic/metrics`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/dashboards`).then((r) => r.json()).catch(() => []),
      fetch(`${API_BASE}/projects`).then((r) => r.json()).catch(() => []),
    ]);
    setWatches(Array.isArray(wRes) ? wRes : []);
    setAlerts(Array.isArray(aRes) ? aRes : []);
    setIntegrations(Array.isArray(wfRes) ? wfRes : []);
    setDeliveries(Array.isArray(dRes) ? dRes : []);
    setReports(Array.isArray(repRes) ? repRes : []);
    setCatalog(Array.isArray(catRes) ? catRes : []);
    setRuns(Array.isArray(runsRes) ? runsRes : []);
    if (graphRes) setGraphData(graphRes);
    if (secRes) setSecurityPosture(secRes);
    if (bmRes) setBenchmarkData(bmRes);
    if (llmRes) setLlmStatus(llmRes);
    setSemanticMetrics(Array.isArray(semRes) ? semRes : []);
    setDashboards(Array.isArray(dashRes) ? dashRes : []);
    setProjects(Array.isArray(projRes) ? projRes : []);
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/health`)
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => null);

    fetch(`${API_BASE}/datasets`)
      .then((r) => r.json())
      .then((list: DatasetListItem[]) => {
        setDatasets(list);
        if (list.length > 0) {
          setSelectedDatasetId(list[0].dataset_id);
        }
      })
      .catch(() => null);

    loadGlobalMetadata();
  }, [loadGlobalMetadata]);

  const loadDatasetIntelligence = useCallback(async (datasetId: string) => {
    if (!datasetId) return;
    setIsScanning(true);
    setIsReadinessLoading(true);
    setPrepResult(null);

    try {
      const encoded = encodeURIComponent(datasetId);
      const [prof, ready, autoIns] = await Promise.all([
        fetch(`${API_BASE}/datasets/${encoded}/profile`).then((r) => r.json()).catch(() => null),
        fetch(`${API_BASE}/datasets/${encoded}/readiness`).then((r) => r.json()).catch(() => null),
        fetch(`${API_BASE}/datasets/${encoded}/auto-insights`).then((r) => r.json()).catch(() => null),
      ]);
      if (prof) setProfile(prof);
      if (ready) setReadiness(ready);
      if (autoIns) {
        setMonitorScan({
          dataset_id: datasetId,
          scanned_at: autoIns.generated_at,
          row_count: ready?.row_count || 0,
          anomaly_count: (autoIns.proactive_insights || []).length,
          health_status: autoIns.health_status || "healthy",
          insights: autoIns.proactive_insights || [],
        });
        setSuggestedQueries(autoIns.suggested_deep_dives || []);
      }
    } finally {
      setIsScanning(false);
      setIsReadinessLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedDatasetId) {
      loadDatasetIntelligence(selectedDatasetId);
    }
  }, [selectedDatasetId, loadDatasetIntelligence]);

  const handleUploadFile = async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API_BASE}/datasets/upload`, {
      method: "POST",
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Upload failed" }));
      alert(err.detail || "Upload failed");
      return;
    }
    const uploadedProfile: DatasetProfile = await res.json();
    const listRes = await fetch(`${API_BASE}/datasets`);
    if (listRes.ok) {
      setDatasets(await listRes.json());
    }
    setSelectedDatasetId(uploadedProfile.dataset_id);
    setProfile(uploadedProfile);
  };

  const handleRunAnalysis = async (overrideQuery?: string) => {
    const activeQuery = (overrideQuery ?? query).trim();
    if (!selectedDatasetId || !activeQuery || isRunning) return;

    setIsRunning(true);
    setEvents([]);
    setChart(null);
    setGeneratedCode(null);
    setProvenance(null);
    setBrief(null);
    setRoutingInfo(null);
    setOversightStatus("pending_review");
    setDagNodes([]);
    setCurrentAttempts([]);
    setLineageResult(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(`${API_BASE}/analyze/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          dataset_id: selectedDatasetId,
          query: activeQuery,
          table_name: profile?.table_name || null,
        }),
      });

      if (!response.body) {
        throw new Error("No SSE stream returned from backend.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const processBuffer = (rawChunk: string) => {
        const lines = rawChunk.split("\n");
        const dataLines = lines
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trim());
        if (dataLines.length === 0) return;

        const jsonStr = dataLines.join("\n").trim();
        if (!jsonStr) return;

        const ev: PipelineEvent = JSON.parse(jsonStr);
        setEvents((prev) => [...prev, ev]);

        if (ev.data.dag && Array.isArray((ev.data.dag as { nodes?: Record<string, unknown>[] }).nodes)) {
          setDagNodes((ev.data.dag as { nodes: Record<string, unknown>[] }).nodes);
        }
        if (ev.data.run_id) setCurrentRunId(String(ev.data.run_id));
        if (ev.data.attempt_record) {
          setCurrentAttempts((prev) => [...prev, ev.data.attempt_record as never]);
        }
        if (ev.stage === "routed") {
          setRoutingInfo({
            tier: String(ev.data.tier || ""),
            model: String(ev.data.model || ""),
          });
        } else if (ev.stage === "code_generated" && ev.data.code) {
          setGeneratedCode(String(ev.data.code));
        } else if (ev.stage === "completed") {
          if (ev.data.chart) setChart(ev.data.chart as PlotlyFigure);
          if (ev.data.provenance)
            setProvenance(ev.data.provenance as Record<string, unknown>);
          if (ev.data.brief) setBrief(ev.data.brief as ExecutiveBriefData);
          if (ev.data.code) setGeneratedCode(String(ev.data.code));
          if (Array.isArray(ev.data.attempts)) setCurrentAttempts(ev.data.attempts as never[]);
          loadGlobalMetadata();
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        }

        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";

        for (const chunk of parts) {
          processBuffer(chunk);
        }

        if (done) {
          if (buffer.trim()) {
            processBuffer(buffer);
          }
          break;
        }
      }
    } catch (err) {
      setEvents((prev) => [
        ...prev,
        {
          stage: "failed",
          status: "error",
          message: err instanceof Error ? err.message : "Stream connection error",
          data: {},
          timestamp_ms: 0,
        },
      ]);
    } finally {
      setIsRunning(false);
    }
  };

  const handleExportPdf = async () => {
    if (!brief || !selectedDatasetId) return;
    setIsExportingPdf(true);
    try {
      const res = await fetch(`${API_BASE}/reports/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset_id: selectedDatasetId,
          query,
          brief,
          provenance: provenance || {},
          chart,
          readiness,
          anomalies: monitorScan?.insights || [],
          oversight_status: oversightStatus,
          reviewer_note: reviewerNote,
        }),
      });
      if (!res.ok) throw new Error("PDF export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ADA_Report_${selectedDatasetId.replace(/\.[^.]+$/, "")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "PDF export failed");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDispatchWorkflow = async () => {
    if (!brief) return;
    await fetch(`${API_BASE}/workflows/dispatch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event_type: "insight_approved",
        title: `${brief.headline} (${oversightStatus.toUpperCase()})`,
        payload: {
          dataset_id: selectedDatasetId,
          oversight_status: oversightStatus,
          reviewer_note: reviewerNote,
          summary: brief.summary,
          provenance: provenance || {},
        },
      }),
    });
    await loadGlobalMetadata();
    setActiveTab("workflows");
  };

  const handleAutoPrepare = async () => {
    if (!selectedDatasetId) return;
    const res = await fetch(
      `${API_BASE}/datasets/${encodeURIComponent(selectedDatasetId)}/prepare`,
      { method: "POST" }
    );
    if (!res.ok) return;
    const result: PreparationResult = await res.json();
    setPrepResult(result);
    const listRes = await fetch(`${API_BASE}/datasets`);
    if (listRes.ok) setDatasets(await listRes.json());
    setSelectedDatasetId(result.prepared_dataset_id);
  };

  const handleQuickExport = async (fmt: "pdf" | "xlsx") => {
    if (!selectedDatasetId) return;
    setIsQuickExporting(true);
    try {
      const res = await fetch(`${API_BASE}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset_id: selectedDatasetId,
          query: query || "Comprehensive Autonomous Dataset Analysis",
          table_name: profile?.table_name || null,
          report_name: "Comprehensive Data Analysis",
          format: fmt,
          report_type: "comprehensive",
          scope: "current",
          sections: [
            "exec", "profile", "quality", "kpi", "eda", "trend",
            "corr", "segment", "anomaly", "forecast", "insights", "prov",
          ],
          mask_sensitive_data: true,
          verified_only: true,
          include_branding: true,
          oversight_status: oversightStatus,
          reviewer_note: reviewerNote,
          session_brief: brief,
          session_provenance: provenance,
          session_chart: chart,
          session_code: generatedCode,
          session_events: events,
        }),
      });
      if (!res.ok) throw new Error("Quick export failed");
      const job: ReportJobRecord = await res.json();
      await loadGlobalMetadata();
      const art = job.artifacts[fmt];
      if (art && art.status === "completed") {
        const a = document.createElement("a");
        a.href = `${API_BASE}/reports/${job.report_id}/download/${fmt}`;
        a.download = art.filename;
        a.click();
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : "Export failed");
    } finally {
      setIsQuickExporting(false);
    }
  };

  return (
    <DashboardGrid
      activeTab={activeTab}
      onTabChange={setActiveTab}
      health={health}
      datasets={datasets}
      selectedDatasetId={selectedDatasetId}
      onSelectDataset={setSelectedDatasetId}
      onUploadFile={handleUploadFile}
      profile={profile}
      query={query}
      onQueryChange={setQuery}
      onRunAnalysis={handleRunAnalysis}
      isRunning={isRunning}
      events={events}
      chart={chart}
      generatedCode={generatedCode}
      provenance={provenance}
      brief={brief}
      routingInfo={routingInfo}
      oversightStatus={oversightStatus}
      reviewerNote={reviewerNote}
      onOversightChange={setOversightStatus}
      onReviewerNoteChange={setReviewerNote}
      onExportPdf={handleExportPdf}
      onDispatchWorkflow={handleDispatchWorkflow}
      isExportingPdf={isExportingPdf}
      monitorScan={monitorScan}
      suggestedQueries={suggestedQueries}
      watches={watches}
      alerts={alerts}
      isScanning={isScanning}
      onRescanMonitor={() => loadDatasetIntelligence(selectedDatasetId)}
      onCreateWatch={async (payload) => {
        await fetch(`${API_BASE}/monitor/watches`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        await loadGlobalMetadata();
      }}
      onRunWatchNow={async (watchId) => {
        await fetch(`${API_BASE}/monitor/watches/${watchId}/run`, { method: "POST" });
        await loadGlobalMetadata();
      }}
      onDeleteWatch={async (watchId) => {
        await fetch(`${API_BASE}/monitor/watches/${watchId}`, { method: "DELETE" });
        await loadGlobalMetadata();
      }}
      onAckAlert={async (alertId) => {
        await fetch(`${API_BASE}/monitor/alerts/${alertId}/ack`, { method: "POST" });
        await loadGlobalMetadata();
      }}
      readiness={readiness}
      prepResult={prepResult}
      isReadinessLoading={isReadinessLoading}
      onRefreshReadiness={() => loadDatasetIntelligence(selectedDatasetId)}
      onAutoPrepare={handleAutoPrepare}
      integrations={integrations}
      deliveries={deliveries}
      onCreateIntegration={async (payload) => {
        await fetch(`${API_BASE}/workflows`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        await loadGlobalMetadata();
      }}
      onTestIntegration={async (id) => {
        await fetch(`${API_BASE}/workflows/${id}/test`, { method: "POST" });
        await loadGlobalMetadata();
      }}
      onDeleteIntegration={async (id) => {
        await fetch(`${API_BASE}/workflows/${id}`, { method: "DELETE" });
        await loadGlobalMetadata();
      }}
      apiBase={API_BASE}
      reports={reports}
      onRefreshReports={loadGlobalMetadata}
      onDeleteReport={async (id) => {
        await fetch(`${API_BASE}/reports/${id}`, { method: "DELETE" });
        await loadGlobalMetadata();
      }}
      onQuickExport={handleQuickExport}
      isQuickExporting={isQuickExporting}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      dagNodes={dagNodes}
      currentRunId={currentRunId}
      currentAttempts={currentAttempts}
      runs={runs}
      onRefreshRuns={loadGlobalMetadata}
      lineageResult={lineageResult}
      onTraceChartClick={async (xVal, yVal) => {
        if (!selectedDatasetId) return;
        const res = await fetch(`${API_BASE}/lineage/trace`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dataset_id: selectedDatasetId,
            x_value: xVal,
            y_value: yVal,
            chart,
            table_name: profile?.table_name || null,
          }),
        });
        if (res.ok) setLineageResult(await res.json());
      }}
      catalog={catalog}
      onRefreshCatalog={loadGlobalMetadata}
      graphData={graphData}
      onRefreshGraph={loadGlobalMetadata}
      securityPosture={securityPosture}
      onRefreshSecurity={loadGlobalMetadata}
      benchmarkData={benchmarkData}
      onRefreshBenchmarks={loadGlobalMetadata}
      llmStatus={llmStatus}
      autoDashboard={autoDashboard}
      onGenerateAutoDashboard={async (dsId) => {
        const target = dsId || selectedDatasetId;
        if (!target) return;
        setIsAutoDashLoading(true);
        try {
          const res = await fetch(`${API_BASE}/datasets/${encodeURIComponent(target)}/dashboard`, { method: "POST" });
          if (res.ok) {
            const dashData = await res.json();
            setAutoDashboard(dashData);
            const charts = Array.isArray(dashData.charts) ? dashData.charts : [];
            const widgets = charts.map((c: { chart_id?: string; title?: string; plotly_spec?: unknown; figure?: unknown }, idx: number) => ({
              id: c.chart_id || `auto-${Date.now()}-${idx}`,
              kind: "chart",
              title: c.title || `Chart ${idx + 1}`,
              chart: c.plotly_spec || c.figure,
            }));
            if (widgets.length > 0) {
              await fetch(`${API_BASE}/dashboards`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  id: `auto-${target}`,
                  name: `Auto-Dashboard — ${target}`,
                  template: "HL-G / LL-G Autonomous",
                  dataset_id: target,
                  widgets,
                }),
              });
              await loadGlobalMetadata();
            }
          }
        } finally {
          setIsAutoDashLoading(false);
        }
      }}
      isAutoDashLoading={isAutoDashLoading}
      onStopAnalysis={() => {
        abortControllerRef.current?.abort();
        setIsRunning(false);
      }}
      onRefreshLlmStatus={loadGlobalMetadata}
      onSetTheme={handleSetTheme}
      semanticMetrics={semanticMetrics}
      onSaveSemanticMetric={async (metric) => {
        await fetch(`${API_BASE}/semantic/metrics`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(metric),
        });
        await loadGlobalMetadata();
      }}
      onDeleteSemanticMetric={async (id) => {
        await fetch(`${API_BASE}/semantic/metrics/${id}`, { method: "DELETE" });
        await loadGlobalMetadata();
      }}
      dashboards={dashboards}
      onSaveDashboard={async (dash) => {
        await fetch(`${API_BASE}/dashboards`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(dash),
        });
        await loadGlobalMetadata();
      }}
      onDeleteDashboard={async (id) => {
        await fetch(`${API_BASE}/dashboards/${id}`, { method: "DELETE" });
        await loadGlobalMetadata();
      }}
      projects={projects}
      activeProjectId={activeProjectId}
      onSelectProject={setActiveProjectId}
      onCreateProject={async (name) => {
        const res = await fetch(`${API_BASE}/projects`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        if (res.ok) {
          const created = await res.json();
          setActiveProjectId(created.id);
          await loadGlobalMetadata();
        }
      }}
    />
  );
}
