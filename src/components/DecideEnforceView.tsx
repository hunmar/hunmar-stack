import { useEffect, useState } from 'react';
import { CheckCircle2, Play, Save, ShieldCheck, XCircle } from 'lucide-react';
import type { OverviewData, VerificationResult } from '../lib/types';

interface DecideEnforceViewProps {
  overview: OverviewData | null;
  verification: VerificationResult | null;
  verifying: boolean;
  onRunVerification: () => void;
  onSaveDecision: (filename: string, content: string) => Promise<void>;
}

const DECISION_TABS = [
  { file: 'project-goals.md', label: 'Project Goals' },
  { file: 'design-principles.md', label: 'Design Principles' },
  { file: 'empirical-research.md', label: 'Empirical Research' },
  { file: 'checks.json', label: 'Checks & Protected Paths' },
] as const;

export function DecideEnforceView({
  overview,
  verification,
  verifying,
  onRunVerification,
  onSaveDecision,
}: DecideEnforceViewProps) {
  const [activeFile, setActiveFile] = useState<string>('project-goals.md');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (overview?.decisions[activeFile] !== undefined) {
      setDraft(overview.decisions[activeFile]);
      setSaveMessage(null);
      setSaveError(null);
    }
  }, [activeFile, overview]);

  const isDirty = overview?.decisions[activeFile] !== draft;

  async function handleSave() {
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await onSaveDecision(activeFile, draft);
      setSaveMessage(`Saved .factory/${activeFile}`);
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Section 1: Decide (.factory/ decision files) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Owner Decision Files (<code className="font-mono text-base font-medium">.factory/</code>)
            </h1>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Committed tradeoffs injected into every builder brief and protected from builder edits.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>Protected globs: .factory/* · .github/workflows/*</span>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 max-w-full overflow-x-auto">
          {DECISION_TABS.map((tab) => (
            <button
              key={tab.file}
              type="button"
              onClick={() => setActiveFile(tab.file)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeFile === tab.file
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <label htmlFor="decision-editor" className="sr-only">
            Edit .factory/{activeFile}
          </label>
          <textarea
            id="decision-editor"
            rows={11}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={activeFile.endsWith('.md')}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B0F17] p-4 font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              {saveError && (
                <span className="text-rose-700 dark:text-rose-400" role="alert">
                  {saveError}
                </span>
              )}
              {saveMessage && (
                <span className="text-emerald-700 dark:text-emerald-400">{saveMessage}</span>
              )}
              {!saveError && !saveMessage && (
                <span className="text-slate-500 dark:text-slate-400">
                  File path: <code className="font-mono">.factory/{activeFile}</code>
                  {isDirty ? ' · Unsaved changes' : ' · Synced with repository'}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !isDirty}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : `Save ${activeFile}`}
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: Enforce (Live Python Unit Suite & 5/5 Mutation Checks) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Owner Verification & Mutation Suite
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Runs the real Python standard-library test suite and five seeded regressions against
              the queue fixture.
            </p>
          </div>

          <button
            type="button"
            onClick={onRunVerification}
            disabled={verifying}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {verifying ? 'Running Verification...' : 'Run Verification Suite'}
          </button>
        </div>

        {!verification ? (
          <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-600 dark:text-slate-400">
            Click <span className="font-medium text-slate-900 dark:text-slate-200">Run Verification Suite</span>{' '}
            to execute <code className="font-mono text-xs">unittest</code> and{' '}
            <code className="font-mono text-xs">examples/queue/mutations.py</code> directly against
            this repository.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Unit Test Table */}
            <div className="xl:col-span-7 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Python CLI & Bridge Unit Tests ({verification.unit.count})
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {verification.unit.passed ? 'PASS' : 'FAIL'} · {verification.unit.durationMs} ms
                </span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Test Case</th>
                      <th className="py-2.5 px-3 font-medium text-right">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {verification.unit.tests.map((t) => (
                      <tr
                        key={`${t.suite}-${t.name}`}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                      >
                        <td className="py-2 px-3 font-mono text-slate-800 dark:text-slate-200">
                          {t.name}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          <span
                            className={
                              t.status === 'ok'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }
                          >
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mutation Check Table */}
            <div className="xl:col-span-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Seeded Regressions ({verification.mutations.caught}/{verification.mutations.total}{' '}
                  caught)
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {verification.mutations.durationMs} ms
                </span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Mutant</th>
                      <th className="py-2.5 px-3 font-medium">Caught By</th>
                      <th className="py-2.5 px-3 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {verification.mutations.items.map((m) => (
                      <tr key={m.name} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                        <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">{m.name}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                          {m.caughtBy.join(', ') || 'None'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span className="inline-flex items-center gap-1 font-medium">
                            {m.caught ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-400">Caught</span>
                              </>
                            ) : (
                              <>
                                <XCircle className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" />
                                <span className="text-rose-700 dark:text-rose-400">Survived</span>
                              </>
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
