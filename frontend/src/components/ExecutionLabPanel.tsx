"use client";

import React, { useState } from "react";
import {
  Cpu,
  RotateCcw,
  CheckCircle2,
  XCircle,
  GitCompare,
  Database,
  Play,
  Terminal,
  Plus,
  Trash2,
} from "lucide-react";
import type { PlotlyFigure } from "@/types/ada";
import { InteractiveChart } from "./InteractiveChart";

export interface AttemptRecord {
  attempt: number;
  phase: string;
  code: string;
  code_diff_summary: string;
  ast_valid: boolean;
  exit_code: number;
  error_category?: string | null;
  sanitized_stderr: string;
  levenshtein_similarity?: number | null;
  critic_diagnosis: string;
  duration_ms: number;
  passed: boolean;
}

export interface RunSummary {
  run_id: string;
  query: string;
  dataset_id: string;
  model_used: string;
  total_time_ms: number;
  attempts_count: number;
  recovered_via_loop: boolean;
  created_at: string;
}

interface ExecutionLabPanelProps {
  apiBase: string;
  datasetId?: string;
  theme?: "dark" | "light";
  currentRunId: string | null;
  currentAttempts: AttemptRecord[];
  runs: RunSummary[];
  onRefreshRuns: () => void;
}

interface NotebookCell {
  id: string;
  code: string;
  running: boolean;
  output?: {
    success: boolean;
    stdout: string;
    stderr: string;
    chart?: PlotlyFigure | null;
    execution_time_ms: number;
    ast_violations?: string[];
  };
}

export function ExecutionLabPanel({
  apiBase,
  datasetId,
  theme = "dark",
  currentRunId,
  currentAttempts,
  runs,
  onRefreshRuns,
}: ExecutionLabPanelProps) {
  const [labTab, setLabTab] = useState<"sql" | "python" | "loop">("sql");
  const [replayResult, setReplayResult] = useState<Record<string, unknown> | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);

  // SQL Workspace state
  const [sqlText, setSqlText] = useState(
    "SELECT * FROM dataset LIMIT 25;"
  );
  const [sqlRunning, setSqlRunning] = useState(false);
  const [sqlResult, setSqlResult] = useState<{
    success: boolean;
    error?: string | null;
    columns: string[];
    rows: Record<string, unknown>[];
    row_count: number;
    duration_ms: number;
  } | null>(null);

  // Python Notebook state
  const [cells, setCells] = useState<NotebookCell[]>([
    {
      id: "cell-1",
      code: "import pandas as pd\ndf = pd.read_csv(DATA_PATH)\nprint('Shape:', df.shape)\nprint(df.head(5).to_string())",
      running: false,
    },
  ]);

  const handleRunSql = async () => {
    if (!datasetId || !sqlText.trim()) return;
    setSqlRunning(true);
    try {
      const res = await fetch(`${apiBase}/sql/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset_id: datasetId, sql: sqlText }),
      });
      setSqlResult(await res.json());
    } finally {
      setSqlRunning(false);
    }
  };

  const handleRunCell = async (cellId: string) => {
    if (!datasetId) return;
    const cell = cells.find((c) => c.id === cellId);
    if (!cell) return;
    setCells((prev) => prev.map((c) => (c.id === cellId ? { ...c, running: true } : c)));
    try {
      const res = await fetch(`${apiBase}/python/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset_id: datasetId, code: cell.code }),
      });
      const data = await res.json();
      setCells((prev) =>
        prev.map((c) => (c.id === cellId ? { ...c, running: false, output: data } : c))
      );
    } catch (err) {
      setCells((prev) =>
        prev.map((c) =>
          c.id === cellId
            ? {
                ...c,
                running: false,
                output: {
                  success: false,
                  stdout: "",
                  stderr: err instanceof Error ? err.message : "Execution failed",
                  execution_time_ms: 0,
                },
              }
            : c
        )
      );
    }
  };

  const handleAddCell = () => {
    setCells((prev) => [
      ...prev,
      {
        id: `cell-${Date.now()}`,
        code: "# Write Python using pandas, numpy, plotly.express, DATA_PATH\n",
        running: false,
      },
    ]);
  };

  const handleReplay = async (runId: string) => {
    setReplayingId(runId);
    try {
      const res = await fetch(`${apiBase}/runs/${runId}/replay`, { method: "POST" });
      if (res.ok) {
        setReplayResult(await res.json());
        onRefreshRuns();
      }
    } finally {
      setReplayingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Tabs */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLabTab("sql")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              labTab === "sql"
                ? "bg-[#0891B2] text-white"
                : "border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <Database className="h-3.5 w-3.5" /> SQL Workspace (Read-Only)
          </button>
          <button
            type="button"
            onClick={() => setLabTab("python")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              labTab === "python"
                ? "bg-[#6366F1] text-white"
                : "border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" /> Python Notebook (Sandboxed)
          </button>
          <button
            type="button"
            onClick={() => setLabTab("loop")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              labTab === "loop"
                ? "bg-slate-800 dark:bg-slate-700 text-white"
                : "border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <GitCompare className="h-3.5 w-3.5" /> Loop Engineering &amp; Replay ({runs.length})
          </button>
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          Active Table: <span className="text-[#0891B2]">dataset</span> ({datasetId || "none"})
        </span>
      </div>

      {/* SQL WORKSPACE */}
      {labTab === "sql" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Read-Only DuckDB SQL Editor (Validated by sqlglot)
              </span>
              <button
                type="button"
                onClick={handleRunSql}
                disabled={sqlRunning || !datasetId}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {sqlRunning ? "Executing..." : "Run SQL"}
              </button>
            </div>
            <textarea
              value={sqlText}
              onChange={(e) => setSqlText(e.target.value)}
              rows={5}
              spellCheck={false}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          {sqlResult && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className={sqlResult.success ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"}>
                  {sqlResult.success
                    ? `Returned ${sqlResult.row_count} row(s) in ${sqlResult.duration_ms}ms`
                    : `Blocked / Error: ${sqlResult.error}`}
                </span>
              </div>
              {sqlResult.success && sqlResult.columns.length > 0 && (
                <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-950 sticky top-0">
                      <tr>
                        {sqlResult.columns.map((c) => (
                          <th key={c} className="px-3 py-2 font-mono font-semibold border-b border-slate-200 dark:border-slate-800">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {sqlResult.rows.map((r, i) => (
                        <tr key={i}>
                          {sqlResult.columns.map((c) => (
                            <td key={c} className="px-3 py-1.5 font-mono whitespace-nowrap">
                              {String(r[c] ?? "")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PYTHON NOTEBOOK */}
      {labTab === "python" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleAddCell}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" /> Add Python Cell
            </button>
          </div>
          {cells.map((cell, idx) => (
            <div
              key={cell.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-slate-500">In [{idx + 1}]</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunCell(cell.id)}
                    disabled={cell.running || !datasetId}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#6366F1] hover:bg-indigo-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" />
                    {cell.running ? "Running..." : "Run Cell"}
                  </button>
                  {cells.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setCells((prev) => prev.filter((c) => c.id !== cell.id))}
                      className="text-slate-400 hover:text-rose-500"
                      aria-label="Delete cell"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <textarea
                value={cell.code}
                onChange={(e) =>
                  setCells((prev) =>
                    prev.map((c) => (c.id === cell.id ? { ...c, code: e.target.value } : c))
                  )
                }
                rows={4}
                spellCheck={false}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
              {cell.output && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2 text-xs font-mono">
                  <div className="flex justify-between text-[11px]">
                    <span className={cell.output.success ? "text-emerald-600" : "text-rose-600"}>
                      {cell.output.success ? "Executed cleanly" : "Blocked / Error"}
                    </span>
                    <span className="text-slate-400">{cell.output.execution_time_ms}ms</span>
                  </div>
                  {cell.output.ast_violations && cell.output.ast_violations.length > 0 && (
                    <p className="text-rose-500">AST Guard: {cell.output.ast_violations.join("; ")}</p>
                  )}
                  {cell.output.stdout && (
                    <pre className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{cell.output.stdout}</pre>
                  )}
                  {cell.output.stderr && (
                    <pre className="whitespace-pre-wrap text-rose-500">{cell.output.stderr}</pre>
                  )}
                  {cell.output.chart && (
                    <div className="h-[300px]">
                      <InteractiveChart
                        chart={cell.output.chart}
                        generatedCode={cell.code}
                        isLoading={false}
                        theme={theme}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* LOOP ENGINEERING & RUN REPLAY */}
      {labTab === "loop" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-[#0891B2]" />
                  Live Loop Engineering Attempts
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  10% stratified sample rapid prototyping, AST gate, sanitized traceback diagnosis &amp; Levenshtein oscillation guard
                </p>
              </div>
              {currentRunId && (
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-mono text-cyan-700 dark:text-cyan-300">
                  Run ID: {currentRunId}
                </span>
              )}
            </div>

            {currentAttempts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Run an analysis in Analyst Studio to inspect live Generate → Execute → Critic attempts and code diffs.
              </p>
            ) : (
              <div className="space-y-3">
                {currentAttempts.map((att) => (
                  <div
                    key={`${att.attempt}-${att.phase}`}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {att.passed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-500" />
                        )}
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Attempt #{att.attempt} — {att.phase.toUpperCase()}
                        </span>
                        <span className="rounded bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-mono">
                          {att.code_diff_summary}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        AST: {att.ast_valid ? "PASS" : "BLOCKED"} • {att.duration_ms.toFixed(1)}ms
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">{att.critic_diagnosis}</p>
                    {att.sanitized_stderr && (
                      <pre className="rounded-lg bg-rose-950/30 border border-rose-500/30 p-2.5 text-[11px] font-mono text-rose-300 overflow-x-auto">
                        {att.sanitized_stderr}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-indigo-500" />
                Persisted Runs &amp; Deterministic Replay
              </h3>
              <button
                type="button"
                onClick={onRefreshRuns}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs"
              >
                Refresh
              </button>
            </div>

            {runs.length === 0 ? (
              <p className="text-xs text-slate-500">No persisted runs recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {runs.slice(0, 10).map((r) => (
                  <div
                    key={r.run_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#0891B2]">{r.run_id}</span>
                      <span className="mx-2 text-slate-400">•</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{r.query}</span>
                      <span className="ml-2 text-[11px] text-slate-500">
                        ({r.dataset_id} • {r.model_used} • {r.attempts_count} attempt{r.attempts_count === 1 ? "" : "s"})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReplay(r.run_id)}
                      disabled={replayingId === r.run_id}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/10 border border-indigo-500/30 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {replayingId === r.run_id ? "Replaying..." : "Deterministic Replay"}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {replayResult && (
              <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                  Deterministic Replay ({String(replayResult.replay_mode)}):{" "}
                  {replayResult.success ? "Matched & Succeeded" : String(replayResult.stderr)}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
