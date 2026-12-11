"use client";

import React, { useState } from "react";
import { FlaskConical, Play, CheckCircle2, XCircle, ArrowRight } from "lucide-react";

export interface BenchmarkReport {
  executed_at: string;
  sample_size: number;
  total_duration_ms: number;
  baseline_a_success_rate_pct: number;
  proposed_b_success_rate_pct: number;
  recovery_gain_pp: number;
  average_retries: number;
  tasks: {
    task_id: string;
    domain: string;
    dataset: string;
    baseline_a_passed: boolean;
    proposed_b_passed: boolean;
    attempts: number;
    diagnosis: string;
  }[];
  note: string;
}

export interface PaperRefItem {
  domain: string;
  first_pass_pct: number;
  after_loop_pct: number;
  improvement_pp: number;
  source: string;
}

interface ResearchLabPanelProps {
  apiBase: string;
  measured: BenchmarkReport | null;
  paperRef: PaperRefItem[];
  onRefresh: () => void;
}

export function ResearchLabPanel({
  apiBase,
  measured,
  paperRef,
  onRefresh,
}: ResearchLabPanelProps) {
  const [running, setRunning] = useState(false);

  const handleRunBenchmark = async () => {
    setRunning(true);
    try {
      await fetch(`${apiBase}/research/benchmarks/run`, { method: "POST" });
      onRefresh();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 5-Agent Architecture Flow */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <FlaskConical className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Research Lab — Baseline A vs. Proposed B (Loop Engineering)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Experimental evaluation comparing Single-Pass execution against Closed-Loop Critic Repair across domains
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRunBenchmark}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-lg disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? "Running Sandbox Benchmark..." : "Run Live Benchmark"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-xs">
          {[
            "1. Query Orchestrator (TDAG + HCS)",
            "2. Data Ingestion (GraphRAG)",
            "3. Data Analyst (10% Sample + Full)",
            "4. Insight / Critic (AST + Levenshtein)",
            "5. Visualization (3-Expert + Provenance)",
          ].map((step, i) => (
            <React.Fragment key={step}>
              <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-medium text-cyan-800 dark:text-cyan-200">
                {step}
              </span>
              {i < 4 && <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Measured Experimental Results */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Measured Application Benchmark Results
        </h3>

        {!measured ? (
          <p className="text-xs text-slate-500 py-4">
            Not Evaluated yet — click <strong>Run Live Benchmark</strong> above to execute controlled sandboxed tasks across Sales, Finance, Healthcare, and Manufacturing datasets.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
                <span className="text-[11px] text-slate-500">Baseline A (Single-Pass)</span>
                <p className="text-2xl font-bold text-slate-900 dark:text-white">{measured.baseline_a_success_rate_pct}%</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
                <span className="text-[11px] text-slate-500">Proposed B (Loop Eng.)</span>
                <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{measured.proposed_b_success_rate_pct}%</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
                <span className="text-[11px] text-slate-500">Measured Gain</span>
                <p className="text-2xl font-bold text-cyan-600 dark:text-cyan-400">+{measured.recovery_gain_pp} pp</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
                <span className="text-[11px] text-slate-500">Avg Retries / Runtime</span>
                <p className="text-lg font-bold text-slate-900 dark:text-white">{measured.average_retries} • {measured.total_duration_ms}ms</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Task</th>
                    <th className="px-3 py-2">Domain / Dataset</th>
                    <th className="px-3 py-2">Baseline A</th>
                    <th className="px-3 py-2">Proposed B</th>
                    <th className="px-3 py-2">Attempts</th>
                    <th className="px-3 py-2">Critic Diagnosis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {measured.tasks.map((t) => (
                    <tr key={t.task_id}>
                      <td className="px-3 py-2 font-mono font-semibold text-cyan-700 dark:text-cyan-300">{t.task_id}</td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{t.domain} ({t.dataset})</td>
                      <td className="px-3 py-2">
                        {t.baseline_a_passed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" /> Pass</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-500"><XCircle className="h-3.5 w-3.5" /> Fail</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {t.proposed_b_passed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" /> Pass</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-500"><XCircle className="h-3.5 w-3.5" /> Fail</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono">{t.attempts}</td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{t.diagnosis}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500">{measured.note}</p>
          </>
        )}
      </div>

      {/* Literature Reference Table (Figure 4 — Strictly Labeled Reference Only) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Literature Reference Values (Review Paper Figure 4)
          </h3>
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
            Reference Literature Only — Not Measured Locally
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          {paperRef.map((r) => (
            <div key={r.domain} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white">{r.domain}</p>
              <p className="text-slate-500">First-pass: {r.first_pass_pct}% → After Loop: <strong className="text-cyan-600 dark:text-cyan-400">{r.after_loop_pct}%</strong></p>
              <p className="text-emerald-600 dark:text-emerald-400 font-mono">+{r.improvement_pp} pp</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
