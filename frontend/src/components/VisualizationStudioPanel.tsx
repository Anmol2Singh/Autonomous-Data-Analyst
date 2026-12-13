"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BarChart3, Pin, Maximize2, Minimize2, Sparkles } from "lucide-react";
import type { DatasetProfile, PlotlyFigure } from "@/types/ada";
import { InteractiveChart } from "./InteractiveChart";

interface VisualizationStudioPanelProps {
  apiBase: string;
  datasetId: string;
  profile: DatasetProfile | null;
  theme: "dark" | "light";
  onPinToDashboard?: (widget: { title: string; chart: PlotlyFigure }) => Promise<void>;
}

const CHART_TYPES = [
  { id: "bar", label: "Bar Chart" },
  { id: "line", label: "Line Chart" },
  { id: "area", label: "Area Chart" },
  { id: "scatter", label: "Scatter Plot" },
  { id: "pie", label: "Pie / Donut Chart" },
  { id: "histogram", label: "Histogram" },
  { id: "box", label: "Box Plot" },
];

export function VisualizationStudioPanel({
  apiBase,
  datasetId,
  profile,
  theme,
  onPinToDashboard,
}: VisualizationStudioPanelProps) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [chartType, setChartType] = useState<string>("bar");
  const [xCol, setXCol] = useState<string>("");
  const [yCol, setYCol] = useState<string>("");
  const [agg, setAgg] = useState<"sum" | "mean" | "count" | "max" | "min">("sum");
  const [title, setTitle] = useState<string>("");
  const [fullscreen, setFullscreen] = useState(false);
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const columns = useMemo(() => profile?.columns || [], [profile]);
  const numericCols = useMemo(
    () =>
      columns.filter((c) =>
        /int|float|double|decimal|number/i.test(c.dtype)
      ),
    [columns]
  );

  useEffect(() => {
    if (columns.length > 0 && !xCol) {
      const cat = columns.find((c) => !/int|float|double/i.test(c.dtype));
      setXCol((cat || columns[0]).name);
    }
    if (numericCols.length > 0 && !yCol) {
      setYCol(numericCols[0].name);
    }
  }, [columns, numericCols, xCol, yCol]);

  useEffect(() => {
    if (!datasetId) return;
    fetch(`${apiBase}/datasets/${encodeURIComponent(datasetId)}/preview?limit=300`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.rows)) setRows(d.rows);
      })
      .catch(() => {});
  }, [apiBase, datasetId]);

  const figure: PlotlyFigure | null = useMemo(() => {
    if (!rows.length || !xCol) return null;
    const chartTitle = title.trim() || `${chartType.toUpperCase()} — ${yCol || xCol} by ${xCol}`;

    if (chartType === "histogram") {
      const vals = rows.map((r) => Number(r[xCol])).filter((v) => !Number.isNaN(v));
      return {
        data: [{ type: "histogram", x: vals, marker: { color: "#0891B2" } }],
        layout: { title: chartTitle, xaxis: { title: xCol }, yaxis: { title: "Count" } },
      };
    }

    if (chartType === "scatter") {
      return {
        data: [
          {
            type: "scatter",
            mode: "markers",
            x: rows.map((r) => r[xCol]),
            y: rows.map((r) => Number(r[yCol] ?? 0)),
            marker: { color: "#0891B2", size: 8 },
          },
        ],
        layout: { title: chartTitle, xaxis: { title: xCol }, yaxis: { title: yCol } },
      };
    }

    if (chartType === "box") {
      return {
        data: [
          {
            type: "box",
            x: rows.map((r) => String(r[xCol] ?? "")),
            y: rows.map((r) => Number(r[yCol] ?? 0)),
            marker: { color: "#0891B2" },
          },
        ],
        layout: { title: chartTitle, xaxis: { title: xCol }, yaxis: { title: yCol } },
      };
    }

    // Group & aggregate by xCol
    const groups = new Map<string, number[]>();
    for (const r of rows) {
      const key = String(r[xCol] ?? "Unknown");
      const val = yCol ? Number(r[yCol] ?? 0) : 1;
      if (!groups.has(key)) groups.set(key, []);
      if (!Number.isNaN(val)) groups.get(key)!.push(val);
    }

    const labels = Array.from(groups.keys()).slice(0, 30);
    const values = labels.map((k) => {
      const arr = groups.get(k) || [0];
      if (agg === "count") return arr.length;
      if (agg === "min") return Math.min(...arr);
      if (agg === "max") return Math.max(...arr);
      const sum = arr.reduce((a, b) => a + b, 0);
      return agg === "mean" ? Number((sum / Math.max(1, arr.length)).toFixed(2)) : Number(sum.toFixed(2));
    });

    if (chartType === "pie") {
      return {
        data: [{ type: "pie", labels, values, hole: 0.4 }],
        layout: { title: chartTitle },
      };
    }

    return {
      data: [
        {
          type: chartType === "area" ? "scatter" : chartType,
          mode: chartType === "line" || chartType === "area" ? "lines+markers" : undefined,
          fill: chartType === "area" ? "tozeroy" : undefined,
          x: labels,
          y: values,
          marker: { color: "#0891B2" },
        },
      ],
      layout: {
        title: chartTitle,
        xaxis: { title: xCol },
        yaxis: { title: `${agg}(${yCol || "count"})` },
      },
    };
  }, [rows, xCol, yCol, chartType, agg, title]);

  const handlePin = async () => {
    if (!figure || !onPinToDashboard) return;
    await onPinToDashboard({
      title: String((figure.layout as Record<string, unknown>)?.title || "Pinned Chart"),
      chart: figure,
    });
    setPinMsg("Pinned to Dashboards!");
    setTimeout(() => setPinMsg(null), 2500);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Dimensions & Measures */}
      <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#0891B2]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Fields &amp; Encodings
          </h3>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Chart Type</label>
            <select
              value={chartType}
              onChange={(e) => setChartType(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5"
            >
              {CHART_TYPES.map((ct) => (
                <option key={ct.id} value={ct.id}>
                  {ct.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-500 mb-1">X-Axis / Dimension</label>
            <select
              value={xCol}
              onChange={(e) => setXCol(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 font-mono"
            >
              {columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.dtype})
                </option>
              ))}
            </select>
          </div>

          {chartType !== "histogram" && (
            <div>
              <label className="block text-slate-500 mb-1">Y-Axis / Measure</label>
              <select
                value={yCol}
                onChange={(e) => setYCol(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 font-mono"
              >
                {numericCols.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {["bar", "line", "area", "pie"].includes(chartType) && (
            <div>
              <label className="block text-slate-500 mb-1">Aggregation</label>
              <select
                value={agg}
                onChange={(e) => setAgg(e.target.value as typeof agg)}
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5"
              >
                <option value="sum">Sum</option>
                <option value="mean">Average (Mean)</option>
                <option value="count">Count</option>
                <option value="max">Maximum</option>
                <option value="min">Minimum</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-slate-500 mb-1">Chart Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-generated title..."
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5"
            />
          </div>
        </div>
      </div>

      {/* Center/Right: Live Interactive Canvas */}
      <div className={`${fullscreen ? "fixed inset-4 z-50" : "lg:col-span-9"} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-3 shadow-lg`}>
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-[#6366F1]" />
            <span>Live Plotly.js Builder • Based on {rows.length} loaded rows</span>
          </div>
          <div className="flex items-center gap-2">
            {pinMsg && <span className="text-xs text-emerald-500 font-medium">{pinMsg}</span>}
            {onPinToDashboard && figure && (
              <button
                type="button"
                onClick={handlePin}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Pin className="h-3.5 w-3.5" /> Pin to Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300"
              aria-label="Toggle fullscreen"
            >
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-[420px]">
          <InteractiveChart
            chart={figure}
            generatedCode={null}
            isLoading={false}
            theme={theme}
          />
        </div>
      </div>
    </div>
  );
}
