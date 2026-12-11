"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { MonitorAlert, MonitorScanResult, WatchRule } from "@/types/ada";

interface MonitorPanelProps {
  datasetId: string;
  scan: MonitorScanResult | null;
  watches: WatchRule[];
  alerts: MonitorAlert[];
  suggestedQueries: string[];
  isScanning: boolean;
  onRescan: () => void;
  onInvestigateQuery: (query: string) => void;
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
}

export function MonitorPanel({
  datasetId,
  scan,
  watches,
  alerts,
  suggestedQueries,
  isScanning,
  onRescan,
  onInvestigateQuery,
  onCreateWatch,
  onRunWatchNow,
  onDeleteWatch,
  onAckAlert,
}: MonitorPanelProps) {
  const [watchName, setWatchName] = useState("Hourly Anomaly Watch");
  const [intervalSec, setIntervalSec] = useState(300);
  const [minSeverity, setMinSeverity] = useState("medium");
  const [threshold, setThreshold] = useState(80);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!datasetId || !watchName.trim()) return;
    setCreating(true);
    try {
      await onCreateWatch({
        dataset_id: datasetId,
        name: watchName.trim(),
        interval_seconds: intervalSec,
        min_severity: minSeverity,
        readiness_threshold: threshold,
      });
    } finally {
      setCreating(false);
    }
  };

  const severityBadge = (sev: string) => {
    if (sev === "high")
      return "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300";
    if (sev === "medium")
      return "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300";
    return "border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300";
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Proactive Context-Aware Insights & Auto-Pilot */}
      <div className="lg:col-span-7 space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-5 shadow-lg dark:shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  AI-Driven Monitoring &amp; Context-Aware Insights
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Proactively detects anomalies, correlations, trends &amp; skew with context-rich explanations
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRescan}
              disabled={isScanning}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? "animate-spin" : ""}`} />
              {isScanning ? "Scanning..." : "Run Scan Now"}
            </button>
          </div>

          {scan && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-2.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Health:{" "}
                <strong
                  className={
                    scan.health_status === "critical"
                      ? "text-rose-600 dark:text-rose-400"
                      : scan.health_status === "attention"
                      ? "text-amber-600 dark:text-amber-300"
                      : "text-emerald-600 dark:text-emerald-400"
                  }
                >
                  {scan.health_status.toUpperCase()}
                </strong>
              </span>
              <span className="text-slate-400 dark:text-slate-600">•</span>
              <span className="text-slate-700 dark:text-slate-300">
                {scan.anomaly_count} proactive insight(s) detected
              </span>
              <span className="text-slate-400 dark:text-slate-600">•</span>
              <span className="text-slate-500 dark:text-slate-400">{scan.row_count.toLocaleString()} rows scanned</span>
            </div>
          )}

          <div className="space-y-3">
            {(!scan || scan.insights.length === 0) && (
              <p className="text-xs text-slate-500 py-4 text-center">
                No anomalies or drift signals detected for this dataset.
              </p>
            )}
            {scan?.insights.map((ins) => (
              <div
                key={ins.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${severityBadge(
                          ins.severity
                        )}`}
                      >
                        {ins.severity}
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                        {ins.category}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{ins.title}</h3>
                  </div>

                  {ins.recommended_query && (
                    <button
                      type="button"
                      onClick={() => onInvestigateQuery(ins.recommended_query)}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Investigate
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{ins.explanation}</p>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {Object.entries(ins.evidence).map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300"
                    >
                      {k}: {String(v)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Auto-Pilot Suggested Deep Dives */}
        {suggestedQueries.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-5 shadow-lg dark:shadow-2xl space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Auto-Pilot Insights Generation (Minimal Manual Input)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {suggestedQueries.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onInvestigateQuery(q)}
                  className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3 text-xs text-slate-800 dark:text-slate-200 hover:border-cyan-500/50 hover:text-cyan-700 dark:hover:text-cyan-200 transition"
                >
                  <span className="block font-medium mb-1 text-cyan-600 dark:text-cyan-400">Run Deep Dive →</span>
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right: Scheduled Monitoring Watch Rules & Live Alert Feed */}
      <div className="lg:col-span-5 space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-5 shadow-lg dark:shadow-2xl space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Scheduled Monitoring Watch Rules
            </h2>
          </div>

          <form onSubmit={handleCreate} className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5">
            <input
              type="text"
              value={watchName}
              onChange={(e) => setWatchName(e.target.value)}
              placeholder="Watch rule name"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Interval (sec)</label>
                <input
                  type="number"
                  min={15}
                  value={intervalSec}
                  onChange={(e) => setIntervalSec(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Min Severity</label>
                <select
                  value={minSeverity}
                  onChange={(e) => setMinSeverity(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Readiness &lt;</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-3 py-2 text-xs font-semibold text-white transition"
            >
              <Plus className="h-3.5 w-3.5" />
              {creating ? "Creating..." : `Add Continuous Watch for ${datasetId}`}
            </button>
          </form>

          <div className="space-y-2 max-h-52 overflow-y-auto">
            {watches.length === 0 ? (
              <p className="text-xs text-slate-500">No active watch rules yet.</p>
            ) : (
              watches.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{w.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {w.dataset_id} • every {w.interval_seconds}s • {w.last_status || "scheduled"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRunWatchNow(w.id)}
                      title="Run watch now"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-cyan-600 dark:text-cyan-300 hover:border-cyan-500"
                    >
                      <Play className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteWatch(w.id)}
                      title="Delete watch"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-rose-500 dark:text-rose-400 hover:border-rose-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Triggered Alerts */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-5 shadow-lg dark:shadow-2xl space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500 dark:text-amber-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Triggered Watch Alerts</h3>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500">No watch alerts triggered yet.</p>
            ) : (
              alerts.map((a) => (
                <div
                  key={a.id}
                  className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                    a.acknowledged
                      ? "border-slate-200 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950/30 opacity-60"
                      : "border-amber-500/30 bg-amber-500/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{a.title}</span>
                    {!a.acknowledged && (
                      <button
                        type="button"
                        onClick={() => onAckAlert(a.id)}
                        className="inline-flex items-center gap-1 rounded bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                      >
                        <Check className="h-2.5 w-2.5" />
                        Ack
                      </button>
                    )}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{a.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
