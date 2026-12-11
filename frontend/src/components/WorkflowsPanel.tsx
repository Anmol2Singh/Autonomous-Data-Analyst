"use client";

import React, { useState } from "react";
import { Plus, Send, Trash2, Webhook, CheckCircle2, XCircle, Code2 } from "lucide-react";
import type { WorkflowDelivery, WorkflowIntegration } from "@/types/ada";

interface WorkflowsPanelProps {
  datasetId: string;
  integrations: WorkflowIntegration[];
  deliveries: WorkflowDelivery[];
  onCreateIntegration: (payload: {
    name: string;
    channel: "webhook" | "slack" | "teams" | "discord";
    target_url: string;
    trigger_on: string[];
  }) => Promise<void>;
  onTestIntegration: (id: string) => Promise<void>;
  onDeleteIntegration: (id: string) => Promise<void>;
}

export function WorkflowsPanel({
  datasetId,
  integrations,
  deliveries,
  onCreateIntegration,
  onTestIntegration,
  onDeleteIntegration,
}: WorkflowsPanelProps) {
  const [name, setName] = useState("Executive Slack Channel");
  const [channel, setChannel] = useState<"webhook" | "slack" | "teams" | "discord">("slack");
  const [targetUrl, setTargetUrl] = useState("");
  const [creating, setCreating] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !targetUrl.trim()) return;
    setCreating(true);
    try {
      await onCreateIntegration({
        name: name.trim(),
        channel,
        target_url: targetUrl.trim(),
        trigger_on: ["anomaly_detected", "readiness_low", "insight_approved"],
      });
      setTargetUrl("");
    } finally {
      setCreating(false);
    }
  };

  const curlExample = `curl -X POST http://127.0.0.1:8000/api/v1/analyze/stream \\
  -H "Content-Type: application/json" \\
  -d '{"dataset_id": "${datasetId || "sample_enterprise_sales.csv"}", "query": "Summarize top revenue drivers"}'`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-5 shadow-lg dark:shadow-2xl space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <Webhook className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Workflow &amp; Decision Integrations
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Push anomalies, readiness alerts, and approved briefs to Slack, Teams, Discord, or REST webhooks
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Integration name"
                className="rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none"
              />
              <select
                value={channel}
                onChange={(e) =>
                  setChannel(e.target.value as "webhook" | "slack" | "teams" | "discord")
                }
                className="rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="slack">Slack Incoming Webhook</option>
                <option value="teams">Microsoft Teams Webhook</option>
                <option value="discord">Discord Webhook</option>
                <option value="webhook">Generic REST JSON Webhook</option>
              </select>
            </div>
            <input
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              required
              className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition"
            >
              <Plus className="h-3.5 w-3.5" />
              {creating ? "Adding..." : "Connect Integration"}
            </button>
          </form>

          <div className="space-y-2">
            {integrations.length === 0 ? (
              <p className="text-xs text-slate-500">
                No outbound integrations connected yet.
              </p>
            ) : (
              integrations.map((wf) => (
                <div
                  key={wf.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {wf.name}{" "}
                      <span className="ml-1 rounded bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-cyan-700 dark:text-cyan-300">
                        {wf.channel}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{wf.target_url}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTestIntegration(wf.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] text-cyan-700 dark:text-cyan-300 hover:border-cyan-500"
                    >
                      <Send className="h-3 w-3" />
                      Test
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteIntegration(wf.id)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-rose-500 dark:text-rose-400 hover:border-rose-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Programmatic REST Integration Snippet */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-5 shadow-lg dark:shadow-2xl space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Code2 className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            Programmatic Decision API (Embed into CI/BI Pipelines)
          </div>
          <pre className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-3 text-[11px] font-mono text-cyan-200">
            <code>{curlExample}</code>
          </pre>
        </div>
      </div>

      {/* Right: Delivery Audit Log */}
      <div className="lg:col-span-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 backdrop-blur-xl p-5 shadow-lg dark:shadow-2xl space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Real-Time Webhook Delivery Log
          </h3>
          <div className="space-y-2 max-h-[460px] overflow-y-auto">
            {deliveries.length === 0 ? (
              <p className="text-xs text-slate-500">
                No workflow dispatches recorded yet.
              </p>
            ) : (
              deliveries.map((d) => (
                <div
                  key={d.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-start gap-2">
                    {d.success ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {d.integration_name} •{" "}
                        <span className="font-mono text-cyan-700 dark:text-cyan-300">{d.event_type}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{d.detail}</p>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                    {new Date(d.dispatched_at).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
