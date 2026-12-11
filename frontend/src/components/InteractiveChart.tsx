"use client";

import React, { useEffect, useRef, useState } from "react";
import { BarChart3, Code2, Sparkles } from "lucide-react";
import type { PlotlyFigure } from "@/types/ada";

interface InteractiveChartProps {
  chart: PlotlyFigure | null;
  generatedCode: string | null;
  isLoading: boolean;
  theme: "dark" | "light";
  onElementClick?: (xValue: string, yValue: unknown) => void;
}

export function InteractiveChart({
  chart,
  generatedCode,
  isLoading,
  theme,
  onElementClick,
}: InteractiveChartProps) {
  const plotContainerRef = useRef<HTMLDivElement | null>(null);
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    let active = true;
    const el = plotContainerRef.current;
    if (!chart || !el || showCode) return;

    (async () => {
      const Plotly = (await import("plotly.js-dist-min")).default;
      if (!active || !plotContainerRef.current) return;

      const isDark = theme === "dark";
      const themedLayout = {
        ...(chart.layout || {}),
        template: isDark ? "plotly_dark" : "plotly_white",
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: isDark ? "rgba(15,23,42,0.45)" : "rgba(248,250,252,0.8)",
        font: {
          color: isDark ? "#cbd5e1" : "#1e293b",
          family: "Inter, system-ui, sans-serif",
        },
        margin: { t: 48, r: 24, b: 48, l: 56 },
        autosize: true,
      };

      await Plotly.newPlot(
        plotContainerRef.current,
        chart.data as never[],
        themedLayout as never,
        {
          responsive: true,
          displaylogo: false,
          modeBarButtonsToRemove: ["lasso2d", "select2d"],
        }
      );

      const gd = plotContainerRef.current as unknown as {
        on?: (ev: string, cb: (data: { points?: { x?: unknown; label?: unknown; y?: unknown; value?: unknown }[] }) => void) => void;
      };
      if (gd && typeof gd.on === "function" && onElementClick) {
        gd.on("plotly_click", (evtData) => {
          const pt = evtData?.points?.[0];
          if (!pt) return;
          const xVal = pt.x ?? pt.label;
          const yVal = pt.y ?? pt.value;
          if (xVal !== undefined && xVal !== null) {
            onElementClick(String(xVal), yVal);
          }
        });
      }
    })();

    return () => {
      active = false;
    };
  }, [chart, showCode, theme]);

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl shadow-lg dark:shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Interactive Visualization
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live Plotly.js schema • zoom, pan &amp; inspect tooltips
            </p>
          </div>
        </div>

        {generatedCode && (
          <button
            type="button"
            onClick={() => setShowCode((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 hover:text-cyan-600 dark:hover:text-cyan-300 transition"
          >
            <Code2 className="h-3.5 w-3.5" />
            {showCode ? "View Chart" : "Inspect AST-Verified Code"}
          </button>
        )}
      </div>

      <div className="relative min-h-[380px] p-4 flex items-center justify-center">
        {isLoading && !chart && (
          <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
            <Sparkles className="h-7 w-7 animate-pulse text-cyan-500 dark:text-cyan-400" />
            <p className="text-sm">Synthesizing &amp; validating interactive visual...</p>
          </div>
        )}

        {!isLoading && !chart && !showCode && (
          <div className="text-center max-w-sm space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No visualization rendered yet
            </p>
            <p className="text-xs text-slate-500">
              Ask an analytical question above to trigger the multi-agent pipeline and render an interactive Plotly chart.
            </p>
          </div>
        )}

        {showCode && generatedCode ? (
          <pre className="w-full max-h-[360px] overflow-auto rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs font-mono text-cyan-200 leading-relaxed">
            <code>{generatedCode}</code>
          </pre>
        ) : (
          <div
            ref={plotContainerRef}
            className={`w-full h-[360px] ${chart ? "block" : "hidden"}`}
          />
        )}
      </div>
    </div>
  );
}
