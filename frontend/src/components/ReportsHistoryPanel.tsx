"use client";

import React from "react";
import { Download, FileCheck2, RefreshCw, Trash2 } from "lucide-react";
import type { ReportJobRecord } from "@/types/ada";

interface ReportsHistoryPanelProps {
  apiBase: string;
  reports: ReportJobRecord[];
  onRefresh: () => void;
  onDelete: (reportId: string) => Promise<void>;
  onOpenExportModal: () => void;
}

export function ReportsHistoryPanel({
  apiBase,
  reports,
  onRefresh,
  onDelete,
  onOpenExportModal,
}: ReportsHistoryPanelProps) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-6 shadow-lg dark:shadow-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
            <FileCheck2 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Generated Reports &amp; Audit History
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Immutable verified report artifacts (PDF, Multi-Sheet Excel, Interactive HTML &amp; ZIP packages)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenExportModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 transition"
          >
            New Report
          </button>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No reports generated yet</p>
          <p className="text-xs text-slate-500">
            Click &ldquo;Export Report&rdquo; or &ldquo;New Report&rdquo; to generate a verified PDF, Excel workbook, or complete ZIP package.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">Report ID &amp; Name</th>
                <th className="px-4 py-3">Dataset</th>
                <th className="px-4 py-3">Mode / Scope</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Downloads</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
              {reports.map((rep) => (
                <tr key={rep.report_id} className="hover:bg-slate-100/70 dark:hover:bg-slate-900/40">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900 dark:text-white">{rep.report_name}</p>
                    <p className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                      {rep.report_id} · {rep.snapshot_id}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{rep.dataset_id}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                    {rep.report_type.replace("_", " ")} · {rep.scope}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                      {rep.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {Object.values(rep.artifacts)
                        .filter((a) => a.status === "completed")
                        .map((art) => (
                          <a
                            key={art.format}
                            href={`${apiBase}/reports/${rep.report_id}/download/${art.format}`}
                            download={art.filename}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold uppercase text-cyan-700 dark:text-cyan-300 hover:border-cyan-500"
                          >
                            <Download className="h-3 w-3" />
                            {art.format}
                          </a>
                        ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onDelete(rep.report_id)}
                      className="rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 text-rose-500 dark:text-rose-400 hover:border-rose-500/50"
                      title="Delete report"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
