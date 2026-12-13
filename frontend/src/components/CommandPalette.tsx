"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Search, Command, Database, ArrowRight, Sparkles, X } from "lucide-react";

export interface CommandItem {
  id: string;
  label: string;
  category: string;
  hint?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  items: CommandItem[];
}

export function CommandPalette({ isOpen, onClose, items }: CommandPaletteProps) {
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!isOpen) setSearch("");
  }, [isOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q) ||
          (it.hint || "").toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [items, search]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 pt-20 px-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workspaces, datasets, columns, or commands..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white outline-none placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              No matching workspaces, datasets, or commands found.
            </p>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.category === "Dataset" ? (
                    <Database className="h-3.5 w-3.5 text-[#0891B2] shrink-0" />
                  ) : item.category === "Action" ? (
                    <Sparkles className="h-3.5 w-3.5 text-[#6366F1] shrink-0" />
                  ) : (
                    <Command className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  )}
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {item.label}
                  </span>
                  {item.hint && (
                    <span className="text-[11px] font-mono text-slate-400 truncate">
                      {item.hint}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] text-slate-500 shrink-0">
                  {item.category}
                  <ArrowRight className="h-2.5 w-2.5" />
                </span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-2 text-[11px] text-slate-500">
          <span>Shortcuts: Ctrl+K Palette • Ctrl+B Sidebar • Esc Close</span>
          <span>ADA 2.0</span>
        </div>
      </div>
    </div>
  );
}
