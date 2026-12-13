"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Table2,
  Search,
  ArrowUpDown,
  Download,
  RefreshCw,
  Columns3,
  BarChart2,
} from "lucide-react";
import type { DatasetProfile } from "@/types/ada";

interface DataExplorerPanelProps {
  apiBase: string;
  datasetId: string;
  profile: DatasetProfile | null;
  onAskAiAboutColumn?: (columnName: string) => void;
}

export function DataExplorerPanel({
  apiBase,
  datasetId,
  profile,
  onAskAiAboutColumn,
}: DataExplorerPanelProps) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [globalSearch, setGlobalSearch] = useState("");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  const [selectedCol, setSelectedCol] = useState<string | null>(null);
  const [rowLimit, setRowLimit] = useState(100);

  const fetchRows = async () => {
    if (!datasetId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBase}/datasets/${encodeURIComponent(datasetId)}/preview?limit=${rowLimit}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setColumns(Array.isArray(data.columns) ? data.columns : []);
      setRows(Array.isArray(data.rows) ? data.rows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dataset preview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setHiddenCols(new Set());
    setSortCol(null);
    setSelectedCol(null);
    fetchRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetId, rowLimit]);

  const visibleCols = useMemo(
    () => columns.filter((c) => !hiddenCols.has(c)),
    [columns, hiddenCols]
  );

  const processedRows = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    let list = rows;
    if (q) {
      list = list.filter((r) =>
        visibleCols.some((c) => String(r[c] ?? "").toLowerCase().includes(q))
      );
    }
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        const na = Number(va);
        const nb = Number(vb);
        if (!Number.isNaN(na) && !Number.isNaN(nb) && va !== "" && vb !== "") {
          return sortAsc ? na - nb : nb - na;
        }
        return sortAsc
          ? String(va ?? "").localeCompare(String(vb ?? ""))
          : String(vb ?? "").localeCompare(String(va ?? ""));
      });
    }
    return list;
  }, [rows, visibleCols, globalSearch, sortCol, sortAsc]);

  const selectedColMeta = useMemo(
    () => (profile?.columns || []).find((c) => c.name === selectedCol) || null,
    [profile, selectedCol]
  );

  const toggleSort = (col: string) => {
    if (sortCol === col) {
      setSortAsc((v) => !v);
    } else {
      setSortCol(col);
      setSortAsc(true);
    }
  };

  const toggleHideCol = (col: string) => {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });
  };

  const exportCsv = () => {
    const header = visibleCols.join(",");
    const body = processedRows
      .map((r) =>
        visibleCols
          .map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([`${header}\n${body}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${datasetId || "dataset"}_view.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Table2 className="h-4 w-4 text-[#0891B2]" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Data Explorer — {datasetId || "No dataset selected"}
            </h3>
            <p className="text-[11px] text-slate-500">
              Showing {processedRows.length} of {profile?.row_count ?? rows.length} total rows • {visibleCols.length}/{columns.length} columns visible
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search rows..."
              className="h-9 w-48 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={rowLimit}
            onChange={(e) => setRowLimit(Number(e.target.value))}
            className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-white"
          >
            <option value={50}>50 rows</option>
            <option value={100}>100 rows</option>
            <option value={250}>250 rows</option>
            <option value={500}>500 rows</option>
          </select>

          <button
            type="button"
            onClick={fetchRows}
            className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0891B2]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={exportCsv}
            disabled={processedRows.length === 0}
            className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-3 text-xs font-semibold text-white disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export View CSV
          </button>
        </div>
      </div>

      {/* Column Visibility Pills */}
      {columns.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 px-3 py-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 mr-1">
            <Columns3 className="h-3 w-3" /> Columns:
          </span>
          {columns.map((c) => {
            const hidden = hiddenCols.has(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() => toggleHideCol(c)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-mono border transition ${
                  hidden
                    ? "border-slate-200 dark:border-slate-800 text-slate-400 line-through"
                    : "border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Main Spreadsheet Table */}
        <div className={`${selectedColMeta ? "lg:col-span-9" : "lg:col-span-12"} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden`}>
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2.5 text-[11px] font-mono text-slate-400 w-10">#</th>
                  {visibleCols.map((col) => (
                    <th key={col} className="px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedCol(col)}
                          className="hover:text-[#0891B2] underline-offset-2 hover:underline"
                          title="Inspect column profile"
                        >
                          {col}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSort(col)}
                          className="text-slate-400 hover:text-[#0891B2]"
                          aria-label={`Sort by ${col}`}
                        >
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {processedRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-400">{idx + 1}</td>
                    {visibleCols.map((col) => (
                      <td key={col} className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap max-w-[240px] truncate">
                        {row[col] === null || row[col] === undefined ? (
                          <span className="text-slate-400 italic">null</span>
                        ) : (
                          String(row[col])
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Column Profiling Drawer */}
        {selectedColMeta && (
          <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold font-mono text-[#0891B2] truncate">
                {selectedColMeta.name}
              </h4>
              <button
                type="button"
                onClick={() => setSelectedCol(null)}
                className="text-[11px] text-slate-400 hover:text-slate-600"
              >
                Close
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Type</span>
                <span className="font-mono font-medium">{selectedColMeta.dtype}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Null %</span>
                <span className="font-mono">{selectedColMeta.null_pct}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Distinct</span>
                <span className="font-mono">{selectedColMeta.distinct_count}</span>
              </div>
              {selectedColMeta.mean_val !== null && selectedColMeta.mean_val !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Mean</span>
                  <span className="font-mono">{Number(selectedColMeta.mean_val).toFixed(2)}</span>
                </div>
              )}
              {selectedColMeta.min_val !== null && selectedColMeta.min_val !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Min / Max</span>
                  <span className="font-mono">
                    {String(selectedColMeta.min_val)} / {String(selectedColMeta.max_val)}
                  </span>
                </div>
              )}
            </div>
            {onAskAiAboutColumn && (
              <button
                type="button"
                onClick={() => onAskAiAboutColumn(selectedColMeta.name)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] hover:bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
              >
                <BarChart2 className="h-3.5 w-3.5" />
                Analyze Column with AI
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
