"use client";

import React, { useState } from "react";
import { BookOpen, Plus, Trash2 } from "lucide-react";

export interface SemanticMetric {
  id: string;
  name: string;
  formula: string;
  unit?: string;
  description?: string;
  synonyms?: string[];
}

interface SemanticLayerPanelProps {
  metrics: SemanticMetric[];
  onSaveMetric: (metric: Partial<SemanticMetric>) => Promise<void>;
  onDeleteMetric: (id: string) => Promise<void>;
}

export function SemanticLayerPanel({
  metrics,
  onSaveMetric,
  onDeleteMetric,
}: SemanticLayerPanelProps) {
  const [name, setName] = useState("");
  const [formula, setFormula] = useState("");
  const [unit, setUnit] = useState("number");
  const [description, setDescription] = useState("");
  const [synonyms, setSynonyms] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !formula.trim()) return;
    await onSaveMetric({
      name: name.trim(),
      formula: formula.trim(),
      unit: unit.trim(),
      description: description.trim(),
      synonyms: synonyms
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setName("");
    setFormula("");
    setDescription("");
    setSynonyms("");
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-4 w-4 text-[#0891B2]" />
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Semantic Layer &amp; Business Metric Catalog
            </h3>
            <p className="text-xs text-slate-500">
              Define governed business metrics, formulas, units, and synonyms used to ground AI query generation.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-3 md:grid-cols-12 text-xs">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Metric Name (e.g. Gross Margin)"
            className="md:col-span-3 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
          />
          <input
            type="text"
            value={formula}
            onChange={(e) => setFormula(e.target.value)}
            placeholder="Formula (e.g. (revenue - cost) / revenue)"
            className="md:col-span-4 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono"
          />
          <input
            type="text"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Unit (%, USD, count)"
            className="md:col-span-2 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
          />
          <input
            type="text"
            value={synonyms}
            onChange={(e) => setSynonyms(e.target.value)}
            placeholder="Synonyms (comma-sep)"
            className="md:col-span-2 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
          />
          <button
            type="submit"
            className="md:col-span-1 inline-flex items-center justify-center gap-1 h-9 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] text-white font-semibold"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Business definition / notes..."
            className="md:col-span-12 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
          />
        </form>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {metrics.map((m) => (
          <div
            key={m.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-2 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-slate-900 dark:text-white">
                {m.name}
              </span>
              <div className="flex items-center gap-2">
                {m.unit && (
                  <span className="rounded bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-[#0891B2]">
                    {m.unit}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onDeleteMetric(m.id)}
                  className="text-slate-400 hover:text-rose-500"
                  aria-label="Delete metric"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="rounded bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-[#6366F1]">
              {m.formula}
            </p>
            {m.description && <p className="text-slate-600 dark:text-slate-300">{m.description}</p>}
            {m.synonyms && m.synonyms.length > 0 && (
              <p className="text-[11px] text-slate-400">
                Synonyms: {m.synonyms.join(", ")}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
