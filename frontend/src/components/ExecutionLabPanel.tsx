"use client";

import React, { useState } from "react";
import { Cpu, RotateCcw, CheckCircle2, XCircle, GitCompare } from "lucide-react";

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
  currentRunId: string | null;
  currentAttempts: AttemptRecord[];
  runs: RunSummary[];
  onRefreshRuns: () => void;
}

export function ExecutionLabPanel({
  apiBase,
  currentRunId,
  currentAttempts,
  runs,
  onRefreshRuns,
}: ExecutionLabPanelProps) {
  const [replayResult, setReplayResult] = useState<Record<string, unknown> | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);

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
    <div className="space-y-6">
      {/* Live Loop Engineering Attempts */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
              <GitCompare className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Execution Lab — Loop Engineering &amp; Replay
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                10% sample rapid prototyping, full-dataset execution, Levenshtein circuit breaker &amp; deterministic replay
              </p>
            </div>
          </div>
          {currentRunId && (
            <span className="font-mono text-xs text-cyan-700 dark:text-cyan-300">{currentRunId}</span>
          )}
        </div>

        {currentAttempts.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            Run an analysis in Analyst Studio to inspect live Loop Engineering attempts, code diffs, and Critic diagnostics.
          </p>
        ) : (
          <div className="space-y-3">
            {currentAttempts.map((a) => (
              <div key={a.attempt} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {a.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-500" />
                    )}
                    <span className="font-bold text-slate-900 dark:text-white">Attempt {a.attempt}</span>
                    <span className="rounded bg-slate-200 dark:bg-slate-800 px-2 py-0.5 font-mono text-[10px]">{a.phase}</span>
                    <span className="text-slate-500">{a.code_diff_summary}</span>
                  </div>
                  <span className="font-mono text-slate-500">{a.duration_ms.toFixed(1)}ms • AST: {a.ast_valid ? "PASS" : "BLOCKED"}</span>
                </div>
                {!a.passed && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2.5 space-y-1">
                    <p className="font-semibold text-rose-700 dark:text-rose-300">
                      {a.error_category}: {a.critic_diagnosis}
                      {a.levenshtein_similarity !== null && a.levenshtein_similarity !== undefined && ` (Levenshtein sim: ${a.levenshtein_similarity})`}
                    </p>
                    <pre className="text-[11px] font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap">{a.sanitized_stderr}</pre>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Run History & Deterministic Replay */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recorded Run Bundles &amp; Deterministic Replay</h3>
          </div>
          <button
            type="button"
            onClick={onRefreshRuns}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs text-slate-700 dark:text-slate-300"
          >
            Refresh
          </button>
        </div>

        {replayResult && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs space-y-1">
            <p className="font-semibold text-emerald-700 dark:text-emerald-300">
              Deterministic Replay ({String(replayResult.run_id)}): {replayResult.success ? "PASSED" : "FAILED"} in {String(replayResult.execution_time_ms)}ms
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              Differences from original snapshot: {Array.isArray(replayResult.differences_from_original) ? replayResult.differences_from_original.length : 0}
            </p>
          </div>
        )}

        {runs.length === 0 ? (
          <p className="text-xs text-slate-500">No recorded runs yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">Run ID</th>
                  <th className="px-3 py-2">Query</th>
                  <th className="px-3 py-2">Model</th>
                  <th className="px-3 py-2">Attempts</th>
                  <th className="px-3 py-2 text-right">Replay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {runs.map((r) => (
                  <tr key={r.run_id}>
                    <td className="px-3 py-2 font-mono text-cyan-700 dark:text-cyan-300">{r.run_id}</td>
                    <td className="px-3 py-2 text-slate-800 dark:text-slate-200 max-w-xs truncate">{r.query}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{r.model_used}</td>
                    <td className="px-3 py-2">{r.attempts_count} {r.recovered_via_loop ? "(Recovered)" : "(1st Pass)"}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleReplay(r.run_id)}
                        disabled={replayingId === r.run_id}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-300 hover:border-cyan-500"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {replayingId === r.run_id ? "Replaying..." : "Replay"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
