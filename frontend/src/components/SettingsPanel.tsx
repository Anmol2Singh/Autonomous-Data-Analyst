"use client";

import React, { useEffect, useState } from "react";
import {
  KeyRound,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  Cpu,
  Sun,
  Moon,
  Monitor,
  Shield,
  Sparkles,
} from "lucide-react";

interface SettingsPanelProps {
  apiBase: string;
  llmStatus: Record<string, unknown> | null;
  onRefreshLlmStatus: () => void;
  theme: "dark" | "light";
  onSetTheme: (theme: "dark" | "light" | "system") => void;
  sandboxMode: string;
  onRunDemoScenario: (datasetId: string, query: string) => void;
}

const PROVIDER_PRESETS = [
  {
    id: "google_gemini",
    label: "Google Gemini (OpenAI-Compatible)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
  },
  {
    id: "custom",
    label: "Custom OpenAI-Compatible Endpoint",
    baseUrl: "",
  },
];

const DEMO_SCENARIOS = [
  {
    title: "1. Sales Revenue & Margin",
    dataset: "sample_enterprise_sales.csv",
    query: "Total revenue and average profit margin by region",
  },
  {
    title: "2. Finance Cash-Flow Volatility",
    dataset: "demo_financial_transactions.csv",
    query: "Analyze weekly revenue, expense, and cash_flow trend by business_unit",
  },
  {
    title: "3. Healthcare Readmissions",
    dataset: "demo_hospital_readmissions.csv",
    query: "Compare 30 day readmitted_30d rate and length_of_stay across departments",
  },
  {
    title: "4. Manufacturing IoT Anomalies",
    dataset: "demo_manufacturing_iot.csv",
    query: "Detect temperature_c and vibration_mm_s anomalies across machine_line",
  },
  {
    title: "5. Multi-Table GraphRAG SQLite",
    dataset: "demo_sales_relational.sqlite",
    query: "Compare total revenue across customer segments and product categories",
  },
];

export function SettingsPanel({
  apiBase,
  llmStatus,
  onRefreshLlmStatus,
  theme,
  onSetTheme,
  sandboxMode,
  onRunDemoScenario,
}: SettingsPanelProps) {
  const [providerName, setProviderName] = useState<string>(
    String(llmStatus?.provider_name || "google_gemini")
  );
  const [baseUrl, setBaseUrl] = useState<string>(
    String(
      llmStatus?.base_url ||
        "https://generativelanguage.googleapis.com/v1beta/openai/"
    )
  );
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [isValidating, setIsValidating] = useState(false);
  const [isSavingModel, setIsSavingModel] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [validationSuccess, setValidationSuccess] = useState<string | null>(null);

  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [fastModel, setFastModel] = useState<string>(
    String(llmStatus?.fast_model || "")
  );
  const [reasoningModel, setReasoningModel] = useState<string>(
    String(llmStatus?.reasoning_model || "")
  );

  useEffect(() => {
    if (llmStatus) {
      if (llmStatus.provider_name) setProviderName(String(llmStatus.provider_name));
      if (llmStatus.base_url) setBaseUrl(String(llmStatus.base_url));
      if (llmStatus.fast_model) setFastModel(String(llmStatus.fast_model));
      if (llmStatus.reasoning_model) setReasoningModel(String(llmStatus.reasoning_model));
    }
  }, [llmStatus]);

  const handlePresetChange = (id: string) => {
    setProviderName(id);
    const preset = PROVIDER_PRESETS.find((p) => p.id === id);
    if (preset && preset.baseUrl) {
      setBaseUrl(preset.baseUrl);
    }
  };

  const handleValidateAndFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setValidationSuccess(null);

    if (!apiKey.trim()) {
      setValidationError("Invalid API key: API key cannot be empty.");
      setAvailableModels([]);
      return;
    }

    setIsValidating(true);
    try {
      const res = await fetch(`${apiBase}/llm/validate-key`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey.trim(),
          base_url: baseUrl.trim(),
          provider_name: providerName,
          persist: true,
        }),
      });
      const data = await res.json();
      if (!data.valid) {
        setValidationError(data.error || "Invalid API key.");
        setAvailableModels([]);
      } else {
        const models: string[] = Array.isArray(data.models) ? data.models : [];
        setAvailableModels(models);
        if (data.status?.fast_model) setFastModel(String(data.status.fast_model));
        if (data.status?.reasoning_model) setReasoningModel(String(data.status.reasoning_model));
        setValidationSuccess(
          `API key verified. Loaded ${models.length} available models from ${providerName}.`
        );
        setApiKey("");
        onRefreshLlmStatus();
      }
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : "Failed to validate API key."
      );
      setAvailableModels([]);
    } finally {
      setIsValidating(false);
    }
  };

  const handleLoadFromActiveKey = async () => {
    setValidationError(null);
    setValidationSuccess(null);
    setIsValidating(true);
    try {
      const res = await fetch(`${apiBase}/llm/models`);
      const data = await res.json();
      if (!data.valid) {
        setValidationError(data.error || "Active server API key is invalid or unreachable.");
        setAvailableModels([]);
      } else {
        const models: string[] = Array.isArray(data.models) ? data.models : [];
        setAvailableModels(models);
        setValidationSuccess(`Fetched ${models.length} models using active server-side key.`);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Failed to fetch models.");
    } finally {
      setIsValidating(false);
    }
  };

  const handleSaveModels = async () => {
    setValidationError(null);
    setValidationSuccess(null);
    setIsSavingModel(true);
    try {
      const res = await fetch(`${apiBase}/llm/select-model`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fast_model: fastModel,
          reasoning_model: reasoningModel,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to update model selection.");
      }
      setValidationSuccess(`Saved active models: ${fastModel} / ${reasoningModel}`);
      onRefreshLlmStatus();
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Failed to save model selection.");
    } finally {
      setIsSavingModel(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Section 1: AI Provider, BYO API Key & Model Selection */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-cyan-500/10 p-2 text-cyan-600 dark:text-cyan-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                AI Provider, API Key &amp; Model Configuration
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add your own API key (validated &amp; stored server-side only), automatically discover models, and choose active models.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLoadFromActiveKey}
            disabled={isValidating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isValidating ? "animate-spin" : ""}`} />
            Fetch Models from Active Key
          </button>
        </div>

        {/* Current Active Status Summary */}
        <div className="grid gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
            <p className="text-slate-500 dark:text-slate-400">Active Provider</p>
            <p className="mt-1 font-semibold text-slate-900 dark:text-white">
              {String(llmStatus?.provider_name || "google_gemini")}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
            <p className="text-slate-500 dark:text-slate-400">Active Fast / Reasoning Models</p>
            <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-white truncate">
              {String(llmStatus?.fast_model || "—")} / {String(llmStatus?.reasoning_model || "—")}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
            <p className="text-slate-500 dark:text-slate-400">Server-Side API Key</p>
            <p className="mt-1 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              {llmStatus?.configured
                ? `Configured (${String(llmStatus?.key_masked || "••••")})`
                : "Not configured"}
            </p>
          </div>
        </div>

        {/* BYO API Key Form */}
        <form onSubmit={handleValidateAndFetch} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Provider Preset
              </label>
              <select
                value={providerName}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-white"
              >
                {PROVIDER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                API Base URL (OpenAI-Compatible)
              </label>
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://generativelanguage.googleapis.com/v1beta/openai/"
                className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              API Key (Validated server-side; never stored in browser storage)
            </label>
            <div className="flex flex-wrap gap-2.5">
              <div className="relative flex-1 min-w-[240px]">
                <input
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Enter your Gemini or OpenAI-compatible API key..."
                  autoComplete="off"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-10 text-xs font-mono text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={isValidating}
                className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-4 text-xs font-semibold text-white transition disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {isValidating ? "Validating..." : "Validate & Fetch Models"}
              </button>
            </div>
          </div>
        </form>

        {/* Validation Feedback */}
        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Invalid API Key / Connection Error</p>
              <p className="mt-0.5">{validationError}</p>
            </div>
          </div>
        )}

        {validationSuccess && (
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{validationSuccess}</span>
          </div>
        )}

        {/* Auto-Fetched Model Selector */}
        {availableModels.length > 0 && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <Cpu className="h-4 w-4 text-[#0891B2]" />
              Select Active Models ({availableModels.length} available)
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Fast Tier Model (Routing, Profiling, Quick Queries)
                </label>
                <select
                  value={fastModel}
                  onChange={(e) => setFastModel(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-mono text-slate-900 dark:text-white"
                >
                  {availableModels.map((m) => (
                    <option key={`fast-${m}`} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Reasoning Tier Model (Statistical, ML, Complex Repair)
                </label>
                <select
                  value={reasoningModel}
                  onChange={(e) => setReasoningModel(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-mono text-slate-900 dark:text-white"
                >
                  {availableModels.map((m) => (
                    <option key={`reason-${m}`} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveModels}
                disabled={isSavingModel}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0891B2] hover:bg-[#0E7490] px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50"
              >
                {isSavingModel ? "Saving..." : "Save Model Selection"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Appearance & Execution Environment */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 shadow-sm space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Appearance &amp; Theme
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choose Light, Dark, or follow your operating system preference.
          </p>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onSetTheme("light")}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                theme === "light"
                  ? "border-[#0891B2] bg-[#0891B2]/10 text-[#0891B2]"
                  : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              <Sun className="h-3.5 w-3.5" /> Light
            </button>
            <button
              type="button"
              onClick={() => onSetTheme("dark")}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                theme === "dark"
                  ? "border-[#0891B2] bg-[#0891B2]/10 text-[#0891B2]"
                  : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              <Moon className="h-3.5 w-3.5" /> Dark
            </button>
            <button
              type="button"
              onClick={() => onSetTheme("system")}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#0891B2]"
            >
              <Monitor className="h-3.5 w-3.5" /> System
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 shadow-sm space-y-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Execution Sandbox Environment
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Active Sandbox Mode: <span className="font-mono font-semibold text-slate-900 dark:text-white">{sandboxMode}</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            AST allowlist validation + read-only `sqlglot` enforcement + isolated `python -I` worker with 30s timeout and stripped environment variables.
          </p>
        </div>
      </div>

      {/* Section 3: Clearly Separated Demo Environment */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-500" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Demo Environment (Synthetic Demonstration Datasets)
          </h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Guided scenarios using synthetic datasets—kept strictly separate from your uploaded production datasets.
        </p>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 pt-1">
          {DEMO_SCENARIOS.map((demo) => (
            <button
              key={demo.title}
              type="button"
              onClick={() => onRunDemoScenario(demo.dataset, demo.query)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-left hover:border-[#0891B2] transition"
            >
              <p className="text-xs font-semibold text-[#0891B2]">{demo.title}</p>
              <p className="text-[11px] font-mono text-slate-500 mt-0.5">{demo.dataset}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5">{demo.query}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
