"use client";

import React, { useState } from "react";
import { Database, Search, Trash2, Upload, Eye, Sparkles } from "lucide-react";

export interface CatalogEntry {
  dataset_id: string;
  file_name: string;
  file_format: string;
  source_type: string;
  size_bytes: number;
  row_count: number;
  column_count: number;
  schema_version: number;
  sha256: string;
  domain: string;
  domain_override?: string | null;
  uploaded_at: string;
  tables: string[];
}

interface DatasetManagerPanelProps {
  apiBase: string;
  catalog: CatalogEntry[];
  selectedDatasetId: string;
  onSelectDataset: (id: string) => void;
  onUploadFile: (file: File) => Promise<void>;
  onRefresh: () => void;
  onGenerateAutoDashboard: (datasetId: string) => Promise<void>;
}

const DOMAINS = [
  "general",
  "sales_retail",
  "finance",
  "healthcare",
  "education",
  "manufacturing",
  "hr",
  "marketing",
  "logistics",
];

export function DatasetManagerPanel({
  apiBase,
  catalog,
  selectedDatasetId,
  onSelectDataset,
  onUploadFile,
  onRefresh,
  onGenerateAutoDashboard,
}: DatasetManagerPanelProps) {
  const [search, setSearch] = useState("");
  const [previewRows, setPreviewRows] = useState<{ columns: string[]; rows: Record<string, unknown>[] } | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const filtered = catalog.filter((c) =>
    c.file_name.toLowerCase().includes(search.toLowerCase()) ||
    (c.domain_override || c.domain).toLowerCase().includes(search.toLowerCase())
  );

  const handlePreview = async (id: string) => {
    setPreviewId(id);
    const res = await fetch(`${apiBase}/datasets/${encodeURIComponent(id)}/preview?limit=15`);
    if (res.ok) setPreviewRows(await res.json());
  };

  const handleDomainOverride = async (id: string, domain: string) => {
    await fetch(`${apiBase}/datasets/${encodeURIComponent(id)}/domain`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain }),
    });
    onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(`Delete dataset "${id}"?`)) return;
    const res = await fetch(`${apiBase}/datasets/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) onRefresh();
    else {
      const err = await res.json().catch(() => ({}));
      alert(err.detail || "Failed to delete dataset.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Dataset Manager &amp; Multi-Source Catalog
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Supports CSV, TSV, Parquet, SQLite, Excel (XLSX/XLS), JSON/JSONL, XML &amp; structured logs
              </p>
            </div>
          </div>

          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-white">
            <Upload className="h-3.5 w-3.5" />
            Upload Multi-Format Dataset
            <input
              type="file"
              accept=".csv,.tsv,.parquet,.pq,.sqlite,.db,.sqlite3,.xlsx,.xls,.json,.jsonl,.xml,.log"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  await onUploadFile(f);
                  onRefresh();
                }
              }}
              className="hidden"
            />
          </label>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search datasets by filename or domain..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-white"
          />
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Dataset</th>
                <th className="px-3 py-2.5">Format / Source</th>
                <th className="px-3 py-2.5">Dimensions</th>
                <th className="px-3 py-2.5">Domain (Override)</th>
                <th className="px-3 py-2.5">Version / Hash</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((c) => (
                <tr key={c.dataset_id} className={c.dataset_id === selectedDatasetId ? "bg-cyan-500/5" : ""}>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectDataset(c.dataset_id)}
                      className="font-semibold text-cyan-700 dark:text-cyan-300 hover:underline text-left"
                    >
                      {c.file_name}
                    </button>
                    {c.tables.length > 0 && (
                      <p className="text-[10px] text-slate-500">Tables: {c.tables.join(", ")}</p>
                    )}
                  </td>
                  <td className="px-3 py-2.5 uppercase font-mono text-[11px]">{c.file_format} • {c.source_type}</td>
                  <td className="px-3 py-2.5">{c.row_count.toLocaleString()} × {c.column_count}</td>
                  <td className="px-3 py-2.5">
                    <select
                      value={c.domain_override || c.domain}
                      onChange={(e) => handleDomainOverride(c.dataset_id, e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                    >
                      {DOMAINS.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                    v{c.schema_version} • {c.sha256.slice(0, 8)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onGenerateAutoDashboard(c.dataset_id)}
                        title="Generate Automatic Dashboard"
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-300"
                      >
                        <Sparkles className="h-3 w-3" /> Auto-Dashboard
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePreview(c.dataset_id)}
                        title="Preview records"
                        className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c.dataset_id)}
                        title="Delete dataset"
                        className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {previewRows && previewId && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2 overflow-x-auto">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Preview: {previewId} (first {previewRows.rows.length} rows)
            </p>
            <table className="w-full text-left text-[11px] font-mono">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  {previewRows.columns.map((col) => (
                    <th key={col} className="py-1 pr-4">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                {previewRows.rows.map((r, idx) => (
                  <tr key={idx}>
                    {previewRows.columns.map((col) => (
                      <td key={col} className="py-1 pr-4 text-slate-700 dark:text-slate-300 truncate max-w-[160px]">
                        {String(r[col] ?? "")}
                      </td>
                    ))}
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
