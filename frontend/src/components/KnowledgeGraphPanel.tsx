"use client";

import React, { useState } from "react";
import { Network, Search, Sparkles, CheckCircle2, HelpCircle } from "lucide-react";

export interface GraphNode {
  id: string;
  kind: string;
  label: string;
  dataset?: string;
  table?: string;
  dtype?: string;
  is_primary_key?: boolean;
  highlighted?: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
  relation: string;
  confidence: number;
  verified: boolean;
  join_column?: string;
}

interface KnowledgeGraphPanelProps {
  apiBase: string;
  datasetId: string;
  graph: { nodes: GraphNode[]; edges: GraphEdge[] } | null;
  onRefresh: () => void;
}

export function KnowledgeGraphPanel({
  apiBase,
  datasetId,
  graph,
  onRefresh,
}: KnowledgeGraphPanelProps) {
  const [queryText, setQueryText] = useState("Compare revenue by customer segment and product_name");
  const [isolatedCols, setIsolatedCols] = useState<string[]>([]);
  const [inferredJoins, setInferredJoins] = useState<Record<string, unknown>[]>([]);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [searching, setSearching] = useState(false);

  const handleGraphQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!datasetId || !queryText.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`${apiBase}/graphrag/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset_id: datasetId, query: queryText }),
      });
      if (res.ok) {
        const data = await res.json();
        setIsolatedCols(data.isolated_context?.selected_columns || []);
        setInferredJoins(data.isolated_context?.inferred_joins || []);
        setHighlightedIds(data.highlighted_nodes || []);
      }
    } finally {
      setSearching(false);
    }
  };

  const nodes = graph?.nodes || [];
  const edges = graph?.edges || [];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
              <Network className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                GraphRAG Knowledge Graph &amp; Schema Isolation
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hybrid TF-IDF vector retrieval + NetworkX 2-hop traversal across datasets, tables, columns &amp; business concepts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500"
          >
            Rebuild Graph
          </button>
        </div>

        <form onSubmit={handleGraphQuery} className="flex gap-2.5">
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Test GraphRAG semantic retrieval & schema isolation..."
            className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2 text-xs font-semibold text-white"
          >
            <Search className="h-3.5 w-3.5" />
            {searching ? "Retrieving..." : "Retrieve Context"}
          </button>
        </form>

        {isolatedCols.length > 0 && (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5 space-y-2 text-xs">
            <p className="font-semibold text-cyan-700 dark:text-cyan-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Isolated Schema Context ({isolatedCols.length} columns selected for {datasetId})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {isolatedCols.map((c) => (
                <span key={c} className="rounded bg-white dark:bg-slate-900 border border-cyan-500/30 px-2 py-0.5 font-mono text-[11px] text-cyan-700 dark:text-cyan-300">
                  {c}
                </span>
              ))}
            </div>
            {inferredJoins.length > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Discovered {inferredJoins.length} cross-table join path(s) (inferred, requires confirmation if ambiguous).
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Interactive Node Explorer */}
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{nodes.length} Graph Nodes • {edges.length} Semantic Edges</span>
              <span>Click any node to inspect metadata</span>
            </div>
            <div className="flex flex-wrap gap-2 max-h-72 overflow-y-auto">
              {nodes.slice(0, 70).map((n) => {
                const isHi = highlightedIds.includes(n.id) || n.highlighted;
                const kindColor =
                  n.kind === "Table"
                    ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                    : n.kind === "BusinessConcept"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : n.kind === "Dataset"
                    ? "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                    : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300";
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedNode(n)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${kindColor} ${
                      isHi ? "ring-2 ring-cyan-400" : ""
                    }`}
                  >
                    <span className="opacity-60 mr-1 text-[9px] uppercase">{n.kind}:</span>
                    {n.label}
                    {n.is_primary_key && " (PK)"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Node Inspector & Relationships */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-4 space-y-3 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-white">Entity &amp; Edge Inspector</h3>
            {selectedNode ? (
              <div className="space-y-2">
                <p><span className="text-slate-500">ID:</span> <code className="text-cyan-700 dark:text-cyan-300">{selectedNode.id}</code></p>
                <p><span className="text-slate-500">Kind:</span> {selectedNode.kind}</p>
                {selectedNode.dtype && <p><span className="text-slate-500">Type:</span> {selectedNode.dtype}</p>}
                {selectedNode.table && <p><span className="text-slate-500">Table:</span> {selectedNode.table}</p>}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 max-h-40 overflow-y-auto">
                  <p className="font-semibold text-slate-600 dark:text-slate-400">Connected Edges:</p>
                  {edges
                    .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
                    .map((e, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate">{e.relation} → {e.source === selectedNode.id ? e.target : e.source}</span>
                        <span className="inline-flex items-center gap-0.5 shrink-0">
                          {e.verified ? (
                            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <HelpCircle className="h-3 w-3 text-amber-500" />
                          )}
                          {Math.round(e.confidence * 100)}%
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <p className="text-slate-500">Select any node on the left to inspect its schema role and verified/inferred links.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
