"use client";

import React, { useMemo, useState } from "react";
import { Sigma, BrainCircuit, Play, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { DatasetProfile } from "@/types/ada";

interface PredictiveAnalyticsPanelProps {
  apiBase: string;
  datasetId: string;
  profile: DatasetProfile | null;
}

export function PredictiveAnalyticsPanel({
  apiBase,
  datasetId,
  profile,
}: PredictiveAnalyticsPanelProps) {
  const [subTab, setSubTab] = useState<"statistics" | "predictive">("statistics");

  // Statistics Toolkit state
  const [statMethod, setStatMethod] = useState("descriptive");
  const [statCols, setStatCols] = useState<string[]>([]);
  const [groupCol, setGroupCol] = useState("");
  const [statLoading, setStatLoading] = useState(false);
  const [statError, setStatError] = useState<string | null>(null);
  const [statResult, setStatResult] = useState<Record<string, unknown> | null>(null);

  // Predictive Studio state
  const [problemType, setProblemType] = useState("regression");
  const [targetCol, setTargetCol] = useState("");
  const [featureCols, setFeatureCols] = useState<string[]>([]);
  const [modelName, setModelName] = useState("random_forest");
  const [mlLoading, setMlLoading] = useState(false);
  const [mlError, setMlError] = useState<string | null>(null);
  const [mlResult, setMlResult] = useState<Record<string, unknown> | null>(null);

  const columns = useMemo(() => profile?.columns || [], [profile]);
  const numericCols = useMemo(
    () => columns.filter((c) => /int|float|double|decimal|number/i.test(c.dtype)),
    [columns]
  );

  const toggleCol = (list: string[], setList: (v: string[]) => void, col: string) => {
    setList(list.includes(col) ? list.filter((c) => c !== col) : [...list, col]);
  };

  const runStatistics = async () => {
    setStatLoading(true);
    setStatError(null);
    try {
      const colsToUse = statCols.length > 0 ? statCols : numericCols.slice(0, 3).map((c) => c.name);
      const res = await fetch(`${apiBase}/analytics/statistics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset_id: datasetId,
          method: statMethod,
          columns: colsToUse,
          group_col: groupCol || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
      setStatResult(data);
    } catch (err) {
      setStatError(err instanceof Error ? err.message : "Statistical test failed.");
    } finally {
      setStatLoading(false);
    }
  };

  const runPredictive = async () => {
    setMlLoading(true);
    setMlError(null);
    try {
      const tgt = targetCol || numericCols[0]?.name || "";
      const feats =
        featureCols.length > 0
          ? featureCols
          : columns
              .map((c) => c.name)
              .filter((n) => n !== tgt)
              .slice(0, 4);
      const res = await fetch(`${apiBase}/analytics/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset_id: datasetId,
          problem_type: problemType,
          target_col: tgt || null,
          feature_cols: feats,
          model_name: modelName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
      setMlResult(data);
    } catch (err) {
      setMlError(err instanceof Error ? err.message : "Model training failed.");
    } finally {
      setMlLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("statistics")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === "statistics"
                ? "bg-[#0891B2] text-white"
                : "border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <Sigma className="h-3.5 w-3.5" /> Statistical Analysis Toolkit
          </button>
          <button
            type="button"
            onClick={() => setSubTab("predictive")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === "predictive"
                ? "bg-[#6366F1] text-white"
                : "border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <BrainCircuit className="h-3.5 w-3.5" /> Predictive Analytics Studio
          </button>
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          Dataset: {datasetId || "None"} • Powered by SciPy &amp; scikit-learn
        </span>
      </div>

      {subTab === "statistics" ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-4 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Statistical Method</label>
              <select
                value={statMethod}
                onChange={(e) => setStatMethod(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5"
              >
                <option value="descriptive">Descriptive Statistics (Mean, Median, Skew, Kurtosis)</option>
                <option value="correlation">Pearson Correlation Matrix &amp; P-Values</option>
                <option value="ttest">Welch&apos;s Two-Sample T-Test</option>
                <option value="anova">One-Way ANOVA</option>
                <option value="chi2">Chi-Square Test of Independence</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1.5">Select Variables (Columns)</label>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {columns.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => toggleCol(statCols, setStatCols, c.name)}
                    className={`rounded-md px-2 py-1 font-mono text-[11px] border ${
                      statCols.includes(c.name)
                        ? "border-[#0891B2] bg-[#0891B2]/15 text-[#0891B2]"
                        : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            {(statMethod === "ttest" || statMethod === "anova") && (
              <div>
                <label className="block text-slate-500 mb-1">Grouping Column (Categorical)</label>
                <select
                  value={groupCol}
                  onChange={(e) => setGroupCol(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 font-mono"
                >
                  <option value="">Select group column...</option>
                  {columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={runStatistics}
              disabled={statLoading || !datasetId}
              className="w-full inline-flex items-center justify-center gap-1.5 h-10 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] text-white font-semibold disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {statLoading ? "Computing..." : "Run Statistical Test"}
            </button>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 space-y-4">
            {statError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {statError}
              </div>
            )}
            {!statResult ? (
              <p className="text-xs text-slate-500">
                Select a statistical method and columns on the left to compute exact SciPy metrics, p-values, and assumption notes.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {String(statResult.method)}
                  </h4>
                  <span className="font-mono text-slate-500">
                    n = {String(statResult.sample_size)}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">
                  {String(statResult.interpretation || "")}
                </p>
                <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-[11px] overflow-x-auto max-h-80">
                  {JSON.stringify(statResult, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-4 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Problem Type</label>
              <select
                value={problemType}
                onChange={(e) => setProblemType(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5"
              >
                <option value="regression">Regression (Predict Numeric)</option>
                <option value="classification">Classification (Predict Category)</option>
                <option value="clustering">Clustering (K-Means)</option>
                <option value="anomaly_detection">Anomaly Detection (Isolation Forest)</option>
              </select>
            </div>

            {(problemType === "regression" || problemType === "classification") && (
              <>
                <div>
                  <label className="block text-slate-500 mb-1">Target Variable</label>
                  <select
                    value={targetCol}
                    onChange={(e) => setTargetCol(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 font-mono"
                  >
                    <option value="">Auto-select numeric target</option>
                    {columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.dtype})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Algorithm</label>
                  <select
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5"
                  >
                    <option value="random_forest">Random Forest</option>
                    {problemType === "regression" && (
                      <option value="linear_regression">Linear Regression</option>
                    )}
                    {problemType === "classification" && (
                      <option value="logistic_regression">Logistic Regression</option>
                    )}
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-slate-500 mb-1.5">Input Features</label>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                {columns.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => toggleCol(featureCols, setFeatureCols, c.name)}
                    className={`rounded-md px-2 py-1 font-mono text-[11px] border ${
                      featureCols.includes(c.name)
                        ? "border-[#6366F1] bg-[#6366F1]/15 text-[#6366F1]"
                        : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={runPredictive}
              disabled={mlLoading || !datasetId}
              className="w-full inline-flex items-center justify-center gap-1.5 h-10 rounded-lg bg-[#6366F1] hover:bg-indigo-600 text-white font-semibold disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {mlLoading ? "Training & Evaluating..." : "Train & Evaluate Model"}
            </button>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 space-y-4">
            {mlError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {mlError}
              </div>
            )}
            {!mlResult ? (
              <p className="text-xs text-slate-500">
                Configure problem type, target, and features to train a leakage-safe scikit-learn model with reproducible random seed (42).
              </p>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {String(mlResult.model)} ({String(mlResult.problem_type)})
                    </h4>
                  </div>
                  <span className="font-mono text-slate-500">Seed: {String(mlResult.random_state)}</span>
                </div>
                <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-[11px] overflow-x-auto max-h-96">
                  {JSON.stringify(mlResult, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
