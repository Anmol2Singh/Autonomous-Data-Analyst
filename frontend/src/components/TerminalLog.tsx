"use client";

import React, { useEffect, useRef } from "react";
import { Terminal, CheckCircle2, AlertTriangle, XCircle, Info } from "lucide-react";
import type { PipelineEvent } from "@/types/ada";

interface TerminalLogProps {
  events: PipelineEvent[];
  isRunning: boolean;
}

const STAGE_LABELS: Record<string, string> = {
  profiling: "PROFILER",
  profiled: "PROFILER",
  routed: "ORCHESTRATOR",
  generating: "ANALYST",
  code_generated: "ANALYST",
  ast_passed: "AST GUARD",
  ast_blocked: "AST GUARD",
  executing: "SANDBOX",
  critic_passed: "CRITIC",
  critic_rejected: "CRITIC",
  synthesizing: "PROVENANCE",
  completed: "COMPLETE",
  failed: "FAILED",
};

export function TerminalLog({ events, isRunning }: TerminalLogProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (events.length > 0 && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [events]);

  const renderIcon = (status: PipelineEvent["status"]) => {
    switch (status) {
      case "success":
        return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5" />;
      case "warning":
        return <AlertTriangle className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />;
      case "error":
        return <XCircle className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />;
      default:
        return <Info className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5" />;
    }
  };

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/80 backdrop-blur-xl shadow-lg dark:shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 px-4 py-3 bg-slate-50 dark:bg-slate-900/60">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          <span className="text-xs font-semibold tracking-wide uppercase text-slate-800 dark:text-slate-200">
            Agent Execution Telemetry (SSE)
          </span>
        </div>
        {isRunning && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-500 dark:bg-cyan-400 animate-ping" />
            Live Stream
          </span>
        )}
      </div>

      <div ref={scrollRef} className="h-[260px] overflow-y-auto p-3.5 space-y-2 font-mono text-xs">
        {events.length === 0 ? (
          <p className="text-slate-500 italic">
            Waiting for query execution...
          </p>
        ) : (
          events.map((ev, idx) => (
            <div
              key={`${ev.stage}-${idx}`}
              className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800/60 bg-slate-50 dark:bg-slate-900/40 px-3 py-2"
            >
              {renderIcon(ev.status)}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                    {STAGE_LABELS[ev.stage] || ev.stage}
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    +{ev.timestamp_ms.toFixed(0)}ms
                  </span>
                </div>
                <p className="text-slate-800 dark:text-slate-200 break-words leading-relaxed">
                  {ev.message}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
