import { useEffect, useState } from 'react';
import { Check, Copy, Save, Sliders } from 'lucide-react';
import { describeRlmDepth } from '../lib/factoryLogic';
import type { OpenCodeConfig } from '../lib/types';

interface OpenCodeViewProps {
  config: OpenCodeConfig | null;
  onSaveConfig: (next: OpenCodeConfig) => Promise<void>;
}

const EXPERIMENTAL_FLAGS: Array<{
  key: keyof OpenCodeConfig['experimental'];
  label: string;
  description: string;
}> = [
  {
    key: 'full_codemode',
    label: 'full_codemode',
    description: 'Exposes the Code Mode runtime and file API so builders run scripted inspections instead of bloated single tool calls.',
  },
  {
    key: 'codemode_repl',
    label: 'codemode_repl',
    description: 'Preserves intermediate variables across Code Mode calls within a builder session to slice large logs without context rot.',
  },
  {
    key: 'codemode_agents',
    label: 'codemode_agents',
    description: 'Enables agent() and llm() helpers inside Code Mode scripts for narrow, bounded child questions.',
  },
  {
    key: 'todo',
    label: 'todo',
    description: 'Enables structured work tracking checklists inside supported OpenCode v2 clients and Desktop.',
  },
  {
    key: 'artifacts',
    label: 'artifacts',
    description: 'Supports structured artifact capture for review summaries and reproduction logs.',
  },
  {
    key: 'side_threads',
    label: 'side_threads',
    description: 'Allows exploratory side threads in OpenCode Desktop without polluting the main session history.',
  },
];

export function OpenCodeView({ config, onSaveConfig }: OpenCodeViewProps) {
  const [draft, setDraft] = useState<OpenCodeConfig | null>(config);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    if (config) {
      setDraft(structuredClone(config));
    }
  }, [config]);

  if (!draft) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-sm text-slate-500">
        Loading opencode.json profile...
      </div>
    );
  }

  const depth = Number(draft.experimental.subagent_depth ?? 10);
  const depthInfo = describeRlmDepth(depth);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(config);

  const cliSnippet = 'python -m factory build "$RUN" "$BUILDER_1" "$BUILDER_2"';

  function toggleFlag(key: keyof OpenCodeConfig['experimental']) {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        experimental: {
          ...prev.experimental,
          [key]: !prev.experimental[key],
        },
      };
    });
    setStatusMsg(null);
    setErrorMsg(null);
  }

  function setDepth(nextDepth: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        experimental: {
          ...prev.experimental,
          subagent_depth: nextDepth,
        },
      };
    });
    setStatusMsg(null);
    setErrorMsg(null);
  }

  async function handleSave() {
    if (!draft) return;
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await onSaveConfig(draft);
      setStatusMsg('Saved opencode.json to repository.');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyCli() {
    try {
      await navigator.clipboard.writeText(cliSnippet);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setCopiedCmd(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header & RLM Depth Ceiling */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              OpenCode v2 Code Mode & RLM Depth Profile
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              The factory passes this profile to OpenCode 2.7.0 via <code>OPENCODE_CONFIG_CONTENT</code>.
              It removes the local Desktop plugin path for isolated builders and reviewers.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !isDirty}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save opencode.json'}
          </button>
        </div>

        {(statusMsg || errorMsg) && (
          <div
            role={errorMsg ? 'alert' : 'status'}
            className={`rounded-md border px-3 py-2 text-xs ${
              errorMsg
                ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                : 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            {errorMsg || statusMsg}
          </div>
        )}

        {/* Subagent / RLM Depth Ceiling Control */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-slate-500" />
              <label
                htmlFor="subagent-depth-range"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Recursive Subagent Ceiling (experimental.subagent_depth)
              </label>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-slate-500 dark:text-slate-400">{depthInfo.label}</span>
              <span className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {depth}
              </span>
            </div>
          </div>

          <input
            id="subagent-depth-range"
            type="range"
            min={1}
            max={15}
            step={1}
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="w-full accent-[#1E3A8A] cursor-pointer"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Min: 1 · OpenCode default: 2</span>
            <span>Hunmar ceiling: 10 · Max: 15</span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {depthInfo.guidance}
          </p>
        </div>

        {/* Experimental Flags Grid */}
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
          {EXPERIMENTAL_FLAGS.map((flag) => {
            const enabled = Boolean(draft.experimental[flag.key]);
            return (
              <div
                key={String(flag.key)}
                className="py-3.5 flex items-start justify-between gap-6"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {flag.label}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {flag.description}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`Toggle ${flag.label}`}
                  onClick={() => toggleFlag(flag.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    enabled ? 'bg-[#1E3A8A]' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Builder & Reviewer Agent Profiles + Live JSON Preview */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 space-y-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Agent: factory-builder
              </h2>
              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                steps: {draft.agents['factory-builder'].steps} · share: {draft.share ?? 'disabled'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {draft.agents['factory-builder'].system}
            </p>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs font-mono text-slate-600 dark:text-slate-400 space-y-1">
              {draft.agents['factory-builder'].permissions.map((perm, idx) => (
                <div key={idx}>
                  {perm.effect.toUpperCase()} {perm.action} ({perm.resource})
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Agent: factory-reviewer
              </h2>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                tool-free packet judgment
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {draft.agents['factory-reviewer'].system}
            </p>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs font-mono text-rose-700 dark:text-rose-400">
              DENY * (*) — zero filesystem, shell, or network tools
            </div>
          </div>
        </div>

        <div className="xl:col-span-6 space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                opencode.json
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {isDirty ? 'Modified' : 'Synced'}
              </span>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-96 leading-relaxed">
              {JSON.stringify(draft, null, 2)}
            </pre>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Build in two checkouts
              </span>
              <button
                type="button"
                onClick={handleCopyCli}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
              >
                {copiedCmd ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCmd ? 'Copied' : 'Copy command'}
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Set <code>RUN</code> to a directory created by <code>factory start</code> and
              both builder variables to configured <code>provider/model</code> names.
            </p>
            <pre className="rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 p-3 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">
              {cliSnippet}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
