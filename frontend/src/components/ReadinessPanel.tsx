"use client";

import React, { useState } from "react";
import { CheckCircle2, ShieldAlert, Wand2, RefreshCw } from "lucide-react";
import type { PreparationResult, ReadinessReport } from "@/types/ada";

interface ReadinessPanelProps {
  readiness: ReadinessReport | null;
  prepResult: PreparationResult | null;
  isLoading: boolean;
  onRefresh: () => void;
  onAutoPrepare: () => Promise<void>;
}

export function ReadinessPanel({
  readiness,
  prepResult,
  isLoading,
  onRefresh,
  onAutoPrepare,
}: ReadinessPanelProps) {
  const [preparing, setPreparing] = useState(false);

  const handlePrepare = async () => {
    setPreparing(true);
    try {
      await onAutoPrepare();
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-6 shadow-lg dark:shadow-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Automated Data Readiness Assessment
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Evaluates Completeness, Uniqueness, Schema Hygiene, Type Consistency &amp; Outlier Stability before AI execution
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Re-Evaluate
            </button>
            <button
              type="button"
              onClick={handlePrepare}
              disabled={preparing || !readiness}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-emerald-500/20 hover:from-emerald-400 hover:to-cyan-500 disabled:opacity-50 transition"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {preparing ? "Preparing Dataset..." : "Auto-Prepare Dataset"}
            </button>
          </div>
        </div>

        {prepResult && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
              <span>
                Created AI-Ready Snapshot: {prepResult.prepared_dataset_id}
              </span>
              <span>
                Score: {prepResult.score_before} → {prepResult.score_after}/100
              </span>
            </div>
            <ul className="list-disc list-inside text-emerald-800 dark:text-emerald-200/90 space-y-0.5">
              {prepResult.actions_taken.map((a, idx) => (
                <li key={idx}>{a}</li>
              ))}
            </ul>
          </div>
        )}

        {readiness && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4">
                <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Readiness Score
                </span>
                <p className="mt-1 text-3xl font-bold text-slate-900 dark:text-white">
                  {readiness.overall_score}
                  <span className="text-sm font-normal text-slate-500 dark:text-slate-400">/100</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4">
                <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Grade &amp; Status
                </span>
                <p className="mt-1 text-2xl font-bold text-cyan-600 dark:text-cyan-400 flex items-center gap-2">
                  {readiness.grade}
                  {readiness.agent_ready ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Agent Ready
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      <ShieldAlert className="h-3 w-3" /> Needs Prep
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4">
                <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Duplicate Rows
                </span>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {readiness.duplicate_rows.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4">
                <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Missing Cells
                </span>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {readiness.missing_cells.toLocaleString()}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {readiness.dimensions.map((d) => {
                const barColor =
                  d.status === "pass"
                    ? "bg-emerald-500"
                    : d.status === "warn"
                    ? "bg-amber-500"
                    : "bg-rose-500";
                return (
                  <div
                    key={d.name}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{d.name}</span>
                      <span className="font-mono text-slate-700 dark:text-slate-300">{d.score}/100</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${barColor} transition-all`}
                        style={{ width: `${Math.min(100, Math.max(0, d.score))}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{d.detail}</p>
                    {d.affected_columns.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {d.affected_columns.map((col) => (
                          <span
                            key={col}
                            className="rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2 py-0.5 font-mono text-[11px] text-cyan-700 dark:text-cyan-300"
                          >
                            {col}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
