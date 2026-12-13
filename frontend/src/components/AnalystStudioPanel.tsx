"use client";

import React, { useMemo, useState } from "react";
import {
  Send,
  Square,
  RotateCcw,
  Trash2,
  Plus,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Search,
  BarChart3,
  MessageSquare,
  Code2,
  Sparkles,
  FileText,
  Maximize2,
  Minimize2,
} from "lucide-react";
import type {
  DatasetProfile,
  ExecutiveBriefData,
  PipelineEvent,
  PlotlyFigure,
} from "@/types/ada";
import { InteractiveChart } from "./InteractiveChart";
import { ExecutiveBrief } from "./ExecutiveBrief";

export type StudioMode = "analyst" | "chat" | "developer";
export type AnalysisMode =
  | "auto"
  | "quick"
  | "deep"
  | "eda"
  | "statistical"
  | "predictive"
  | "sql"
  | "python";

export interface StudioSession {
  id: string;
  title: string;
  query: string;
  mode: StudioMode;
  analysisMode: AnalysisMode;
}

interface AnalystStudioPanelProps {
  datasetId: string;
  profile: DatasetProfile | null;
  theme: "dark" | "light";
  query: string;
  onQueryChange: (q: string) => void;
  onRunAnalysis: (overrideQuery?: string) => void;
  onStopAnalysis: () => void;
  isRunning: boolean;
  suggestedQueries: string[];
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
  events: PipelineEvent[];
  dagNodes: Record<string, unknown>[];
  lineageResult: Record<string, unknown> | null;
  onTraceChartClick: (xVal: string, yVal: unknown) => void;
  onOpenDataExplorer: () => void;
}

const ANALYSIS_MODES: { id: AnalysisMode; label: string; prefix: string }[] = [
  { id: "auto", label: "Auto", prefix: "" },
  { id: "quick", label: "Quick Analysis", prefix: "Quick summary: " },
  { id: "deep", label: "Deep Analysis", prefix: "Deep multi-dimensional analysis: " },
  { id: "eda", label: "Exploratory (EDA)", prefix: "Exploratory data analysis: " },
  { id: "statistical", label: "Statistical", prefix: "Statistical significance & correlation analysis: " },
  { id: "predictive", label: "Predictive", prefix: "Predictive modeling & trend forecast: " },
  { id: "sql", label: "SQL / Aggregation", prefix: "SQL-style grouped aggregation: " },
  { id: "python", label: "Python Script", prefix: "Python statistical script: " },
];

export function AnalystStudioPanel(props: AnalystStudioPanelProps) {
  const {
    datasetId,
    profile,
    theme,
    query,
    onQueryChange,
    onRunAnalysis,
    onStopAnalysis,
    isRunning,
    suggestedQueries,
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
    events,
    dagNodes,
    lineageResult,
    onTraceChartClick,
    onOpenDataExplorer,
  } = props;

  const [sessions, setSessions] = useState<StudioSession[]>([
    { id: "sess-1", title: "Session 1", query: "", mode: "analyst", analysisMode: "auto" },
  ]);
  const [activeSessionId, setActiveSessionId] = useState("sess-1");
  const [studioMode, setStudioMode] = useState<StudioMode>("analyst");
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>("auto");
  const [centerTab, setCenterTab] = useState<"overview" | "code" | "provenance">("overview");
  const [copilotTab, setCopilotTab] = useState<"agents" | "brief" | "lineage">("agents");

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [colSearch, setColSearch] = useState("");
  const [chartFullscreen, setChartFullscreen] = useState(false);

  const filteredCols = useMemo(
    () =>
      (profile?.columns || []).filter((c) =>
        c.name.toLowerCase().includes(colSearch.toLowerCase())
      ),
    [profile, colSearch]
  );

  // @mention autocomplete for columns
  const mentionSuggestions = useMemo(() => {
    const match = query.match(/@([a-zA-Z0-9_]*)$/);
    if (!match) return [];
    const term = match[1].toLowerCase();
    return (profile?.columns || [])
      .map((c) => c.name)
      .filter((n) => n.toLowerCase().includes(term))
      .slice(0, 6);
  }, [query, profile]);

  const insertMention = (colName: string) => {
    onQueryChange(query.replace(/@([a-zA-Z0-9_]*)$/, `${colName} `));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim() || !datasetId || isRunning) return;
    const modeMeta = ANALYSIS_MODES.find((m) => m.id === analysisMode);
    const effective =
      modeMeta && modeMeta.prefix && !query.startsWith(modeMeta.prefix)
        ? `${modeMeta.prefix}${query.trim()}`
        : query.trim();
    onRunAnalysis(effective);
  };

  const addSession = () => {
    const id = `sess-${Date.now()}`;
    const nextNum = sessions.length + 1;
    setSessions((prev) => [
      ...prev,
      { id, title: `Session ${nextNum}`, query: "", mode: studioMode, analysisMode },
    ]);
    setActiveSessionId(id);
    onQueryChange("");
  };

  const closeSession = (id: string) => {
    if (sessions.length <= 1) return;
    const next = sessions.filter((s) => s.id !== id);
    setSessions(next);
    if (activeSessionId === id) {
      setActiveSessionId(next[0].id);
      onQueryChange(next[0].query);
    }
  };

  const switchSession = (sess: StudioSession) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSessionId ? { ...s, query } : s))
    );
    setActiveSessionId(sess.id);
    onQueryChange(sess.query);
  };

  return (
    <div className="space-y-3">
      {/* Top Session Tabs & Workspace Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs border ${
                activeSessionId === s.id
                  ? "border-[#0891B2] bg-[#0891B2]/10 text-[#0891B2] font-semibold"
                  : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
              }`}
            >
              <button type="button" onClick={() => switchSession(s)}>
                {s.title}
              </button>
              {sessions.length > 1 && (
                <button
                  type="button"
                  onClick={() => closeSession(s.id)}
                  className="text-slate-400 hover:text-rose-500"
                  aria-label="Close session"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addSession}
            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] text-slate-500 hover:border-[#0891B2]"
          >
            <Plus className="h-3 w-3" /> New Session
          </button>
        </div>

        {/* Workspace Modes: Analyst | Chat | Developer */}
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setStudioMode("analyst")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
              studioMode === "analyst"
                ? "bg-white dark:bg-slate-800 text-[#0891B2] shadow-sm"
                : "text-slate-500"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" /> Analyst
          </button>
          <button
            type="button"
            onClick={() => setStudioMode("chat")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
              studioMode === "chat"
                ? "bg-white dark:bg-slate-800 text-[#0891B2] shadow-sm"
                : "text-slate-500"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" /> Chat
          </button>
          <button
            type="button"
            onClick={() => setStudioMode("developer")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
              studioMode === "developer"
                ? "bg-white dark:bg-slate-800 text-[#0891B2] shadow-sm"
                : "text-slate-500"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" /> Developer
          </button>
        </div>
      </div>

      {/* Multiline AI Analytical Composer */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3.5 shadow-sm space-y-2.5 relative"
      >
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 mt-0.5"
            title="Toggle Schema Explorer"
          >
            {leftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>

          <div className="flex-1 relative">
            <textarea
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={2}
              placeholder="Ask an analytical question... (Tip: type @column to mention a column, Ctrl+Enter to run)"
              className="w-full resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-[#0891B2]"
            />
            {mentionSuggestions.length > 0 && (
              <div className="absolute left-0 top-full mt-1 z-30 w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1">
                {mentionSuggestions.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => insertMention(col)}
                    className="w-full text-left rounded px-2.5 py-1.5 text-xs font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    @{col}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 mt-0.5">
            {isRunning ? (
              <button
                type="button"
                onClick={onStopAnalysis}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!query.trim() || !datasetId}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> Analyze
              </button>
            )}
            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300"
              title="Toggle AI Copilot Panel"
            >
              {rightOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mode Selector & Contextual Suggestions */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={analysisMode}
              onChange={(e) => setAnalysisMode(e.target.value as AnalysisMode)}
              className="h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-[11px] font-medium"
            >
              {ANALYSIS_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  Mode: {m.label}
                </option>
              ))}
            </select>

            {query && (
              <>
                <button
                  type="button"
                  onClick={() => handleSubmit()}
                  disabled={isRunning}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-[#0891B2]"
                >
                  <RotateCcw className="h-3 w-3" /> Retry
                </button>
                <button
                  type="button"
                  onClick={() => onQueryChange("")}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-500"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              </>
            )}
          </div>

          {suggestedQueries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400">Suggestions:</span>
              {suggestedQueries.slice(0, 3).map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => onQueryChange(sq)}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-2 py-0.5 text-slate-700 dark:text-slate-300 hover:border-[#0891B2]"
                >
                  {sq}
                </button>
              ))}
            </div>
          )}
        </div>
      </form>

      {/* Main 3-Panel Studio */}
      <div className="grid gap-4 lg:grid-cols-12 items-start">
        {/* Left: Compact Schema Explorer */}
        {leftOpen && studioMode !== "chat" && (
          <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Schema Explorer
              </span>
              <button
                type="button"
                onClick={onOpenDataExplorer}
                className="text-[11px] font-medium text-[#0891B2] hover:underline"
              >
                Full Grid →
              </button>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={colSearch}
                onChange={(e) => setColSearch(e.target.value)}
                placeholder="Filter columns..."
                className="w-full h-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-2 text-xs"
              />
            </div>
            <div className="max-h-[380px] overflow-y-auto space-y-1">
              {filteredCols.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() =>
                    onQueryChange(query ? `${query} ${c.name}` : `Analyze ${c.name}`)
                  }
                  className="w-full flex items-center justify-between rounded-md px-2 py-1 text-left text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span className="font-mono text-[#0891B2] truncate">{c.name}</span>
                  <span className="text-[10px] text-slate-400 uppercase">{c.dtype}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Center Results Canvas */}
        <div
          className={`${
            leftOpen && rightOpen && studioMode !== "chat"
              ? "lg:col-span-5"
              : leftOpen || rightOpen
              ? "lg:col-span-8"
              : "lg:col-span-12"
          } space-y-4`}
        >
          {/* Canvas Sub-Tabs */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5">
              {(["overview", "code", "provenance"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCenterTab(t)}
                  className={`rounded-md px-2.5 py-1 font-medium capitalize ${
                    centerTab === t
                      ? "bg-[#0891B2]/10 text-[#0891B2]"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {t === "overview" ? "Visualization & Output" : t === "code" ? "Python & SQL" : "Provenance JSON"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setChartFullscreen((v) => !v)}
              className="text-slate-400 hover:text-slate-600"
              title="Fullscreen Chart"
            >
              {chartFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>

          {centerTab === "overview" && (
            <div className={chartFullscreen ? "fixed inset-4 z-50 rounded-xl bg-white dark:bg-slate-900 p-4 shadow-2xl border border-slate-200 dark:border-slate-700" : ""}>
              {chartFullscreen && (
                <div className="flex justify-end mb-2">
                  <button
                    type="button"
                    onClick={() => setChartFullscreen(false)}
                    className="rounded-lg border px-2.5 py-1 text-xs"
                  >
                    Exit Fullscreen
                  </button>
                </div>
              )}
              <InteractiveChart
                chart={chart}
                generatedCode={generatedCode}
                isLoading={isRunning}
                theme={theme}
                onElementClick={onTraceChartClick}
              />
            </div>
          )}

          {centerTab === "code" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
              <pre className="font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto max-h-[420px]">
                {generatedCode || "// Run an analysis to inspect the AST-verified Python script."}
              </pre>
            </div>
          )}

          {centerTab === "provenance" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
              <pre className="font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto max-h-[420px]">
                {provenance ? JSON.stringify(provenance, null, 2) : "// No provenance artifact generated yet."}
              </pre>
            </div>
          )}
        </div>

        {/* Right: Persistent AI Copilot & Intelligence Panel */}
        {rightOpen && (
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-1.5 text-xs">
              <button
                type="button"
                onClick={() => setCopilotTab("agents")}
                className={`flex-1 rounded-lg py-1.5 font-medium ${
                  copilotTab === "agents" ? "bg-[#0891B2] text-white" : "text-slate-500"
                }`}
              >
                <Sparkles className="h-3 w-3 inline mr-1" /> Copilot &amp; Agents
              </button>
              <button
                type="button"
                onClick={() => setCopilotTab("brief")}
                className={`flex-1 rounded-lg py-1.5 font-medium ${
                  copilotTab === "brief" ? "bg-[#0891B2] text-white" : "text-slate-500"
                }`}
              >
                <FileText className="h-3 w-3 inline mr-1" /> Brief
              </button>
              <button
                type="button"
                onClick={() => setCopilotTab("lineage")}
                className={`flex-1 rounded-lg py-1.5 font-medium ${
                  copilotTab === "lineage" ? "bg-[#0891B2] text-white" : "text-slate-500"
                }`}
              >
                Lineage
              </button>
            </div>

            {copilotTab === "agents" && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    5-Agent Execution Pipeline
                  </span>
                  {routingInfo?.model && (
                    <span className="font-mono text-[10px] text-[#0891B2]">
                      {routingInfo.model}
                    </span>
                  )}
                </div>
                {(dagNodes.length > 0
                  ? dagNodes
                  : [
                      { id: "orchestrator", agent: "Query Orchestrator", status: isRunning ? "running" : "waiting" },
                      { id: "ingestion", agent: "Data Ingestion & GraphRAG", status: "waiting" },
                      { id: "analyst", agent: "Data Analyst Agent", status: "waiting" },
                      { id: "critic", agent: "Insight / Critic Agent", status: "waiting" },
                      { id: "visualizer", agent: "Visualization & Reporting", status: "waiting" },
                    ]
                ).map((n) => (
                  <div
                    key={String(n.id)}
                    className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {String(n.agent)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        n.status === "completed"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : n.status === "running" || n.status === "retrying"
                          ? "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300"
                          : n.status === "failed"
                          ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-500"
                      }`}
                    >
                      {String(n.status)}
                    </span>
                  </div>
                ))}
                {events.length > 0 && (
                  <p className="text-[11px] text-slate-500 pt-1">
                    Latest: {events[events.length - 1].message}
                  </p>
                )}
              </div>
            )}

            {copilotTab === "brief" && (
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
            )}

            {copilotTab === "lineage" && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 text-xs space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Bidirectional Chart-to-Source Lineage
                </h4>
                {!lineageResult ? (
                  <p className="text-slate-500">
                    Click any bar or data point on the Plotly chart to inspect the contributing source records.
                  </p>
                ) : (
                  <>
                    <p className="font-mono text-[#0891B2]">
                      {String(lineageResult.granularity)} • {String(lineageResult.matched_count)} matching rows
                    </p>
                    <pre className="max-h-64 overflow-auto rounded-lg bg-slate-50 dark:bg-slate-950 p-2 font-mono text-[11px]">
                      {JSON.stringify(lineageResult.sample_records, null, 2)}
                    </pre>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
