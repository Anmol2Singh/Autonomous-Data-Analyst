"use client";

import React, { useState } from "react";
import { LayoutGrid, Plus, Trash2, Copy, Sparkles, Maximize2, Minimize2 } from "lucide-react";
import type { PlotlyFigure } from "@/types/ada";
import { InteractiveChart } from "./InteractiveChart";

export interface DashboardWidget {
  id: string;
  title: string;
  kind: "chart" | "kpi" | "insight";
  chart?: PlotlyFigure;
  value?: string;
  text?: string;
}

export interface SavedDashboard {
  id: string;
  name: string;
  template: string;
  dataset_id: string;
  widgets: DashboardWidget[];
  updated_at?: string;
}

interface DashboardBuilderPanelProps {
  dashboards: SavedDashboard[];
  selectedDatasetId: string;
  theme: "dark" | "light";
  onSaveDashboard: (dash: Partial<SavedDashboard>) => Promise<void>;
  onDeleteDashboard: (id: string) => Promise<void>;
  onGenerateAutoDashboard: (datasetId?: string) => Promise<void>;
  isAutoDashLoading: boolean;
}

const TEMPLATES = [
  "General Exploratory Analysis",
  "Sales Analytics",
  "Financial Performance",
  "Operational Performance",
  "Customer Analytics",
];

export function DashboardBuilderPanel({
  dashboards,
  selectedDatasetId,
  theme,
  onSaveDashboard,
  onDeleteDashboard,
  onGenerateAutoDashboard,
  isAutoDashLoading,
}: DashboardBuilderPanelProps) {
  const [activeId, setActiveId] = useState<string>(dashboards[0]?.id || "");
  const [newName, setNewName] = useState("");
  const [newTemplate, setNewTemplate] = useState(TEMPLATES[0]);
  const [presentationMode, setPresentationMode] = useState(false);

  const activeDash = dashboards.find((d) => d.id === activeId) || dashboards[0] || null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onSaveDashboard({
      name: newName.trim(),
      template: newTemplate,
      dataset_id: selectedDatasetId,
      widgets: [],
    });
    setNewName("");
  };

  const handleDuplicate = async () => {
    if (!activeDash) return;
    await onSaveDashboard({
      name: `${activeDash.name} (Copy)`,
      template: activeDash.template,
      dataset_id: activeDash.dataset_id,
      widgets: activeDash.widgets,
    });
  };

  const handleRemoveWidget = async (widgetId: string) => {
    if (!activeDash) return;
    await onSaveDashboard({
      ...activeDash,
      widgets: activeDash.widgets.filter((w) => w.id !== widgetId),
    });
  };

  return (
    <div className={`${presentationMode ? "fixed inset-0 z-50 bg-slate-50 dark:bg-[#060913] p-6 overflow-y-auto" : "space-y-5"}`}>
      {/* Header Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <LayoutGrid className="h-4 w-4 text-[#0891B2]" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Dashboards &amp; BI Builder
            </h3>
            <p className="text-[11px] text-slate-500">
              Pin charts from Visualization Studio or generate an autonomous HL-G / LL-G dashboard.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onGenerateAutoDashboard(selectedDatasetId)}
            disabled={isAutoDashLoading || !selectedDatasetId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] hover:bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isAutoDashLoading ? "Generating..." : "Auto-Generate Dashboard"}
          </button>

          {activeDash && (
            <>
              <button
                type="button"
                onClick={handleDuplicate}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
              >
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </button>
              <button
                type="button"
                onClick={() => setPresentationMode((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
              >
                {presentationMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                {presentationMode ? "Exit Presentation" : "Present"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Create / Select Dashboard */}
      {!presentationMode && (
        <div className="grid gap-4 lg:grid-cols-12">
          <form
            onSubmit={handleCreate}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 flex flex-wrap gap-2 items-center"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New dashboard name..."
              className="flex-1 min-w-[140px] h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
            />
            <select
              value={newTemplate}
              onChange={(e) => setNewTemplate(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs"
            >
              {TEMPLATES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1 h-9 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-3 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Create
            </button>
          </form>

          <div className="lg:col-span-7 flex flex-wrap items-center gap-2">
            {dashboards.map((d) => (
              <div
                key={d.id}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                  activeDash?.id === d.id
                    ? "border-[#0891B2] bg-[#0891B2]/10 text-[#0891B2] font-semibold"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60"
                }`}
              >
                <button type="button" onClick={() => setActiveId(d.id)}>
                  {d.name} ({d.widgets?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteDashboard(d.id)}
                  className="text-slate-400 hover:text-rose-500"
                  aria-label="Delete dashboard"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Dashboard Canvas */}
      {!activeDash ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-xs text-slate-500">
          Create a dashboard above or pin charts directly from Visualization Studio.
        </div>
      ) : activeDash.widgets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-xs text-slate-500">
          Dashboard <span className="font-semibold">{activeDash.name}</span> has no widgets yet. Go to <strong>Visualization Studio</strong> and click <strong>Pin to Dashboard</strong>.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {activeDash.widgets.map((w) => (
            <div
              key={w.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-2"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">{w.title}</h4>
                {!presentationMode && (
                  <button
                    type="button"
                    onClick={() => handleRemoveWidget(w.id)}
                    className="text-slate-400 hover:text-rose-500"
                    aria-label="Remove widget"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {w.chart && (
                <div className="h-[320px]">
                  <InteractiveChart
                    chart={w.chart}
                    generatedCode={null}
                    isLoading={false}
                    theme={theme}
                  />
                </div>
              )}
              {w.value && <p className="text-2xl font-bold text-[#0891B2]">{w.value}</p>}
              {w.text && <p className="text-xs text-slate-600 dark:text-slate-300">{w.text}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
