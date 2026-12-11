"use client";

import React, { useState } from "react";
import { ShieldAlert, ShieldCheck, Lock, Terminal } from "lucide-react";

export interface SecurityPosture {
  isolation_provider: string;
  docker_available: boolean;
  microvm_available: boolean;
  windows_dev_note: string;
  layers: { layer: string; status: string; controls: string[] }[];
  model_verification: Record<string, unknown>;
  ledger_chain: { valid: boolean; checked_entries: number };
  recent_events: {
    event_id: string;
    timestamp: string;
    layer: string;
    action: string;
    outcome: string;
    detail: string;
    entry_hash: string;
  }[];
}

interface SecurityAuditPanelProps {
  apiBase: string;
  posture: SecurityPosture | null;
  onRefresh: () => void;
}

export function SecurityAuditPanel({
  apiBase,
  posture,
  onRefresh,
}: SecurityAuditPanelProps) {
  const [sqlInput, setSqlInput] = useState("SELECT region, SUM(revenue) FROM orders GROUP BY region");
  const [sqlResult, setSqlResult] = useState<{ valid: boolean; violations: string[]; referenced_tables: string[] } | null>(null);

  const handleTestSql = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`${apiBase}/security/validate-sql`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sql: sqlInput }),
    });
    if (res.ok) setSqlResult(await res.json());
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Five-Tier Defense-in-Depth Security &amp; Audit
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active Isolation: <strong className="text-cyan-700 dark:text-cyan-300">{posture?.isolation_provider || "loading..."}</strong> • Ledger Intact: <strong>{posture?.ledger_chain?.valid ? "YES" : "NO"}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            Refresh Audit
          </button>
        </div>

        {posture?.windows_dev_note && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            <strong>Environment Disclosure:</strong> {posture.windows_dev_note}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {posture?.layers.map((l) => (
            <div key={l.layer} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <Lock className="h-3.5 w-3.5 text-emerald-500" />
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                  {l.status}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">{l.layer}</p>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                {l.controls.map((c) => (
                  <li key={c}>• {c}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Model Verification */}
        {posture?.model_verification && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">Signed Model Artifact Policy (ML-DSA-44 / Ed25519): </span>
            <span className="text-slate-600 dark:text-slate-400">{String(posture.model_verification.detail || posture.model_verification.status)}</span>
          </div>
        )}
      </div>

      {/* Live Read-Only SQL Guard Tester */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Terminal className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          Dialect-Aware Read-Only SQL Validator (sqlglot AST)
        </div>
        <form onSubmit={handleTestSql} className="flex gap-2.5">
          <input
            type="text"
            value={sqlInput}
            onChange={(e) => setSqlInput(e.target.value)}
            className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2 text-xs font-semibold text-white"
          >
            Validate SQL
          </button>
        </form>
        {sqlResult && (
          <div className={`rounded-xl border p-3 text-xs ${sqlResult.valid ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>
            {sqlResult.valid
              ? `VALID READ-ONLY SQL • Referenced tables: ${sqlResult.referenced_tables.join(", ") || "none"}`
              : `BLOCKED: ${sqlResult.violations.join("; ")}`}
          </div>
        )}
      </div>

      {/* Hash-Chained Audit Ledger */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
          Tamper-Evident SHA-256 Audit Ledger ({posture?.ledger_chain?.checked_entries || 0} entries)
        </div>
        <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {(posture?.recent_events || []).map((ev) => (
            <div key={ev.event_id} className="flex items-center justify-between gap-4 px-3.5 py-2">
              <div className="min-w-0">
                <span className="font-mono text-[10px] font-bold text-cyan-700 dark:text-cyan-300 mr-2">{ev.layer}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{ev.action}</span>
                <span className="ml-2 text-slate-500 truncate">{ev.detail}</span>
              </div>
              <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase shrink-0 ${ev.outcome === "blocked" ? "bg-rose-500/15 text-rose-600" : "bg-emerald-500/15 text-emerald-600"}`}>
                {ev.outcome}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
