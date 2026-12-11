"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  FileText,
  Database,
  Download,
  CheckCircle2,
  Flag,
  Send,
} from "lucide-react";
import type { ExecutiveBriefData } from "@/types/ada";

interface ExecutiveBriefProps {
  brief: ExecutiveBriefData | null;
  provenance: Record<string, unknown> | null;
  isLoading: boolean;
  oversightStatus: "pending_review" | "approved" | "flagged";
  reviewerNote: string;
  onOversightChange: (status: "pending_review" | "approved" | "flagged") => void;
  onReviewerNoteChange: (note: string) => void;
  onExportPdf: () => Promise<void>;
  onDispatchWorkflow: () => Promise<void>;
  isExportingPdf: boolean;
}

export function ExecutiveBrief({
  brief,
  provenance,
  isLoading,
  oversightStatus,
  reviewerNote,
  onOversightChange,
  onReviewerNoteChange,
  onExportPdf,
  onDispatchWorkflow,
  isExportingPdf,
}: ExecutiveBriefProps) {
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl shadow-lg dark:shadow-2xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800/80 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Executive Brief &amp; Provenance Audit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Human-oversight ready • 100% linked to provenance.json
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {brief && (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified
              </span>
              <button
                type="button"
                onClick={onExportPdf}
                disabled={isExportingPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 dark:bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-700 dark:text-cyan-200 hover:bg-cyan-500/20 dark:hover:bg-cyan-500/25 disabled:opacity-50 transition"
              >
                <Download className="h-3.5 w-3.5" />
                {isExportingPdf ? "Generating PDF..." : "Export PDF"}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {isLoading && !brief && (
          <div className="space-y-3 animate-pulse">
            <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-full rounded bg-slate-200/80 dark:bg-slate-800/70" />
            <div className="h-4 w-5/6 rounded bg-slate-200/80 dark:bg-slate-800/70" />
          </div>
        )}

        {!isLoading && !brief && (
          <p className="text-xs text-slate-500">
            Run an analysis query to generate a provenance-verified executive brief and PDF report.
          </p>
        )}

        {brief && (
          <>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white tracking-tight">
                {brief.headline}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {brief.summary}
              </p>
            </div>

            {brief.insights.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Verified Key Findings
                </h4>
                <ul className="space-y-2">
                  {brief.insights.map((ins, i) => (
                    <li
                      key={i}
                      className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/50 p-3 text-sm text-slate-800 dark:text-slate-200 space-y-2"
                    >
                      <p>{ins.statement}</p>
                      {ins.provenance_keys.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {ins.provenance_keys.map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() =>
                                setHighlightedKey((prev) => (prev === k ? null : k))
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                                highlightedKey === k
                                  ? "border-cyan-500 bg-cyan-500/20 text-cyan-800 dark:text-cyan-200"
                                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500"
                              }`}
                            >
                              <Database className="h-2.5 w-2.5" />
                              {k}: {JSON.stringify(ins.verified_values[k])}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Human-in-the-Loop Oversight Controls */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Human Oversight &amp; Workflow Sign-Off
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                    oversightStatus === "approved"
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : oversightStatus === "flagged"
                      ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {oversightStatus.replace("_", " ").toUpperCase()}
                </span>
              </div>

              <input
                type="text"
                value={reviewerNote}
                onChange={(e) => onReviewerNoteChange(e.target.value)}
                placeholder="Optional reviewer note (included in exported PDF)..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOversightChange("approved")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => onOversightChange("flagged")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Flag
                </button>
                <button
                  type="button"
                  onClick={onDispatchWorkflow}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 dark:bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/20 dark:hover:bg-indigo-500/25 transition"
                >
                  <Send className="h-3.5 w-3.5" />
                  Push to Workflows
                </button>
              </div>
            </div>
          </>
        )}

        {provenance && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Provenance Registry (provenance.json)
            </h4>
            <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 divide-y divide-slate-200 dark:divide-slate-800/60">
              {Object.entries(provenance).map(([key, val]) => {
                const isHighlighted =
                  highlightedKey === key ||
                  (highlightedKey !== null && highlightedKey.startsWith(`${key}.`));
                return (
                  <div
                    key={key}
                    className={`flex items-start justify-between gap-4 px-3.5 py-2 text-xs font-mono transition ${
                      isHighlighted ? "bg-cyan-500/15" : ""
                    }`}
                  >
                    <span className="text-cyan-700 dark:text-cyan-300 shrink-0">{key}</span>
                    <span className="text-slate-800 dark:text-slate-200 text-right break-all">
                      {typeof val === "object" ? JSON.stringify(val) : String(val)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
