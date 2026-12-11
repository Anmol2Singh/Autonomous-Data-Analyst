"use client";

import React, { useState } from "react";
import { Sliders, RotateCcw } from "lucide-react";

interface WhatIfPanelProps {
  baselineMetricName?: string;
  baselineValue?: number;
  baselineMarginPct?: number;
}

export function WhatIfPanel({
  baselineMetricName = "Baseline Primary Metric",
  baselineValue = 1000000,
  baselineMarginPct = 20,
}: WhatIfPanelProps) {
  const [growthPct, setGrowthPct] = useState(10);
  const [marginPct, setMarginPct] = useState(baselineMarginPct);
  const [costInflationPct, setCostInflationPct] = useState(2);

  const conservativeVal = baselineValue * (1 + (growthPct - 5) / 100);
  const moderateVal = baselineValue * (1 + growthPct / 100);
  const optimisticVal = baselineValue * (1 + (growthPct + 8) / 100);

  const effMargin = Math.max(0, marginPct - costInflationPct * 0.4) / 100;
  const baselineNet = baselineValue * (baselineMarginPct / 100);
  const modNet = moderateVal * effMargin;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-6 shadow-lg space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
            <Sliders className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              What-If Scenario Analysis Simulator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hypothetical scenario modeling based on user-adjusted assumptions (distinct from statistical forecasts)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setGrowthPct(10);
            setMarginPct(baselineMarginPct);
            setCostInflationPct(2);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Assumptions
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="font-medium">Assumed Growth (%)</span>
            <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">{growthPct}%</span>
          </div>
          <input type="range" min={-20} max={50} value={growthPct} onChange={(e) => setGrowthPct(Number(e.target.value))} className="w-full accent-cyan-500" />
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="font-medium">Target Margin (%)</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{marginPct}%</span>
          </div>
          <input type="range" min={1} max={80} value={marginPct} onChange={(e) => setMarginPct(Number(e.target.value))} className="w-full accent-emerald-500" />
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="font-medium">Cost Sensitivity (%)</span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{costInflationPct}%</span>
          </div>
          <input type="range" min={0} max={25} value={costInflationPct} onChange={(e) => setCostInflationPct(Number(e.target.value))} className="w-full accent-amber-500" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
          <span className="text-[11px] text-slate-500">Baseline ({baselineMetricName})</span>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">{baselineValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
          <span className="text-[11px] text-slate-500">Conservative Case</span>
          <p className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1">{conservativeVal.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
        </div>
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-4">
          <span className="text-[11px] text-cyan-700 dark:text-cyan-300">Moderate (Selected)</span>
          <p className="text-xl font-bold text-cyan-700 dark:text-cyan-200 mt-1">{moderateVal.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
            Net delta: {(modNet - baselineNet >= 0 ? "+" : "") + (modNet - baselineNet).toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
          <span className="text-[11px] text-slate-500">Optimistic Case</span>
          <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{optimisticVal.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        Note: Scenario calculations are deterministic projections from user-selected hypothetical inputs, not statistical forecasts.
      </p>
    </div>
  );
}
