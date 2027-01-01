import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  GitCommitHorizontal,
  GitMerge,
  Lock,
  Play,
  Terminal,
  XCircle,
} from 'lucide-react';
import { evaluateLandingGate } from '../lib/factoryLogic';
import type { RunSnapshot, RunSummary } from '../lib/types';
import { DiffViewer } from './DiffViewer';

interface ReviewLandViewProps {
  runs: RunSummary[];
  activeRun: RunSnapshot | null;
  loadingRun: boolean;
  creatingDemo: boolean;
  onSelectRun: (id: string) => void;
  onCreateDemo: () => void;
  onLandCandidate: (payload: {
    side: 'A' | 'B';
    confirmSha: string;
    dismissedReasons: string[];
  }) => Promise<void>;
}

export function ReviewLandView({
  runs,
  activeRun,
  loadingRun,
  creatingDemo,
  onSelectRun,
  onCreateDemo,
  onLandCandidate,
}: ReviewLandViewProps) {
  const [selectedSide, setSelectedSide] = useState<'A' | 'B'>('A');
  const [compareMode, setCompareMode] = useState<'side-by-side' | 'focused'>('side-by-side');
  const [detailTab, setDetailTab] = useState<'diff' | 'logs' | 'brief'>('diff');
  const [confirmSha, setConfirmSha] = useState('');
  const [dismissedReasons, setDismissedReasons] = useState<string[]>([]);
  const [landing, setLanding] = useState(false);
  const [landError, setLandError] = useState<string | null>(null);
  const [sentBackNotice, setSentBackNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!activeRun) return;
    const defaultSide: 'A' | 'B' = activeRun.landed
      ? activeRun.landed.side
      : activeRun.candidates.A.passed
        ? 'A'
        : 'B';
    setSelectedSide(defaultSide);
    setConfirmSha('');
    setDismissedReasons([]);
    setLandError(null);
    setSentBackNotice(null);
  }, [activeRun?.id]);

  useEffect(() => {
    setConfirmSha('');
    setDismissedReasons([]);
    setLandError(null);
    setSentBackNotice(null);
  }, [selectedSide]);

  if (loadingRun && !activeRun) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
          <div className="h-72 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
        </div>
      </div>
    );
  }

  if (!activeRun) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-10 text-center">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No active factory run yet
        </h2>
        <p className="mt-2 max-w-lg mx-auto text-sm text-slate-600 dark:text-slate-400">
          Start an offline demo in a temporary repository with simulated builders and reviewers.
          To inspect project runs under <code>.runs/</code>, use <code>/factory</code> in OpenCode Desktop.
        </p>
        <button
          type="button"
          onClick={onCreateDemo}
          disabled={creatingDemo}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Play className="h-4 w-4" />
          {creatingDemo ? 'Creating Demo Run...' : 'Start Offline Demo Run'}
        </button>
      </div>
    );
  }

  const candidate = activeRun.candidates[selectedSide];
  const baseMatchesHead = activeRun.currentHead === activeRun.base && activeRun.currentBranch === activeRun.branch;
  const gate = evaluateLandingGate({
    candidate,
    reviewerCount: activeRun.reviewerCount,
    repoClean: activeRun.repoClean,
    baseMatchesHead,
    alreadyLanded: Boolean(activeRun.landed),
    dismissedReasons,
    typedSha: confirmSha,
  });

  async function handleSubmitLand(e: React.FormEvent) {
    e.preventDefault();
    if (!gate.ready || landing) return;
    setLandError(null);
    setSentBackNotice(null);
    setLanding(true);
    try {
      await onLandCandidate({
        side: selectedSide,
        confirmSha,
        dismissedReasons,
      });
      setConfirmSha('');
    } catch (err) {
      setLandError((err as Error).message);
    } finally {
      setLanding(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Run summary & run switcher bar */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Temporary demo</span>
              <span aria-hidden="true">·</span>
              <span>Round {activeRun.round} of 2</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Base {activeRun.shortBase}</span>
              <span aria-hidden="true">·</span>
              <span>Branch {activeRun.branch}</span>
              <span aria-hidden="true">·</span>
              <span>{activeRun.reviewerCount} simulated reviewers</span>
              <span aria-hidden="true">·</span>
              <span>{activeRun.landed ? 'Landed locally (no push)' : 'Awaiting human approval'}</span>
            </div>
            <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {activeRun.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto min-w-0">
            {runs.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 w-full sm:w-auto min-w-0">
                <span className="whitespace-nowrap shrink-0">Active run</span>
                <select
                  aria-label="Select active run"
                  value={activeRun.id}
                  onChange={(e) => onSelectRun(e.target.value)}
                  className="min-w-0 flex-1 sm:flex-none max-w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                >
                  {runs.map((run) => (
                    <option key={run.id} value={run.id}>
                      {run.id} ({run.landed ? `Landed ${run.landed.side}` : 'Pending'})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>

        {/* Candidate A vs B summary strip */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 pt-5 border-t border-slate-200 dark:border-slate-800">
          {(['A', 'B'] as const).map((side) => {
            const c = activeRun.candidates[side];
            const isSelected = selectedSide === side;
            const isLandedSide = activeRun.landed?.side === side;

            return (
              <button
                key={side}
                type="button"
                onClick={() => setSelectedSide(side)}
                aria-pressed={isSelected}
                className={`text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#1E3A8A] dark:border-blue-500 bg-slate-50/90 dark:bg-slate-900/70'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-[#0D131F]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      Candidate {side}
                    </span>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {c.shortSha}
                    </span>
                    {c.builder !== undefined && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        · Builder {c.builder}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-medium shrink-0 whitespace-nowrap">
                    {c.passed ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-400">Checks passed</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4 text-rose-700 dark:text-rose-400" />
                        <span className="text-rose-700 dark:text-rose-400">Checks failed</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    {c.bugs.length === 0
                      ? '0 concrete bugs reported'
                      : `${c.bugs.length} reproducible bug${c.bugs.length === 1 ? '' : 's'} reported`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeRun.landed
                      ? isLandedSide
                        ? 'Approved & fast-forwarded'
                        : 'Not selected'
                      : 'Anonymous builder identity'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Inspection Workspace: Diffs, Logs, Brief */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 max-w-full overflow-x-auto">
            {(
              [
                ['diff', 'Anonymous Patches'],
                ['logs', 'Fresh-Clone Check Logs'],
                ['brief', 'Task Brief & Rules'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDetailTab(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  detailTab === key
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {detailTab === 'diff' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setCompareMode('side-by-side')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compareMode === 'side-by-side'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Side-by-Side (A vs B)
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('focused')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compareMode === 'focused'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Candidate {selectedSide} Only
              </button>
            </div>
          )}
        </div>

        {detailTab === 'diff' && (
          <div
            className={
              compareMode === 'side-by-side'
                ? 'grid grid-cols-1 xl:grid-cols-2 gap-6'
                : 'space-y-4'
            }
          >
            {(compareMode === 'side-by-side' ? (['A', 'B'] as const) : [selectedSide]).map(
              (side) => {
                const c = activeRun.candidates[side];
                return (
                  <div key={side} className="space-y-2.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Candidate {side} · <span className="font-mono font-normal">{c.shortSha}</span>
                      </span>
                      <span
                        className={
                          c.passed
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-rose-700 dark:text-rose-400 font-medium'
                        }
                      >
                        {c.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                    <DiffViewer patch={c.patch} />
                  </div>
                );
              },
            )}
          </div>
        )}

        {detailTab === 'logs' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {(['A', 'B'] as const).map((side) => {
              const c = activeRun.candidates[side];
              return (
                <div
                  key={side}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
                    <span className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Terminal className="h-3.5 w-3.5 text-slate-500" />
                      round-{activeRun.round}/{side}.log
                    </span>
                    <span
                      className={
                        c.passed
                          ? 'font-mono text-emerald-700 dark:text-emerald-400'
                          : 'font-mono text-rose-700 dark:text-rose-400'
                      }
                    >
                      {c.passed ? 'exit 0' : 'exit 1'}
                    </span>
                  </div>
                  <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-80 leading-relaxed whitespace-pre-wrap">
                    {c.log || 'No log output captured.'}
                  </pre>
                </div>
              );
            })}
          </div>
        )}

        {detailTab === 'brief' && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Combined builder packet (<code className="font-mono text-xs">.factory/</code> decisions + task brief)
            </h2>
            <pre className="mt-3 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed overflow-x-auto">
              {activeRun.brief}
            </pre>
          </div>
        )}
      </section>

      {/* Blind Reviewer Findings + Human-Gated Local Landing */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Blind Reviews for Selected Candidate */}
        <div className="xl:col-span-6 min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Blind Reviewer Opinions — Candidate {selectedSide}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Tool-free reviewers judged the packet without builder names or session history.
              </p>
            </div>
            <Eye className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {candidate.reviews.map((rev, idx) => (
              <div key={`${rev.model}-${idx}`} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {rev.model}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono">
                    {rev.sha.slice(0, 12)} · {rev.bugs.length} findings
                  </span>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {rev.summary}
                </p>

                {rev.bugs.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {rev.bugs.map((bug, bIdx) => (
                      <div
                        key={bIdx}
                        className="rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-3 text-xs space-y-1"
                      >
                        <div className="font-medium text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>Reproducible bug hypothesis</span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300">
                          <span className="font-medium">Steps:</span>{' '}
                          <code className="font-mono">{bug.steps}</code>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300">
                          <span className="font-medium">Expected:</span>{' '}
                          <code className="font-mono">{bug.expected}</code>
                          <span className="mx-2 text-slate-400">/</span>
                          <span className="font-medium">Actual:</span>{' '}
                          <code className="font-mono">{bug.actual}</code>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Human Landing Gate */}
        <div className="xl:col-span-6 min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Human Landing Gate
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Approval rechecks the commit and updates only this temporary demo repository.
                Use <code>/factory</code> in OpenCode Desktop to inspect project runs.
              </p>
            </div>
            <Lock className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          {activeRun.landed ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                  <GitMerge className="h-4 w-4" />
                  <span>
                    Candidate {activeRun.landed.side} landed locally on {activeRun.branch}
                  </span>
                </div>
                <div className="text-xs font-mono text-emerald-800 dark:text-emerald-300/90 space-y-1">
                  <div>
                    {activeRun.landed.base.slice(0, 12)} → {activeRun.landed.sha.slice(0, 12)}
                  </div>
                  <div>HEAD verified · landed.json written · No remote push performed</div>
                </div>
              </div>

              {activeRun.finalLog && (
                <div>
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Final pre-landing fresh-clone recheck (<code className="font-mono">final.log</code>)
                  </div>
                  <pre className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-700 dark:text-slate-300 max-h-40 overflow-auto whitespace-pre-wrap">
                    {activeRun.finalLog}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmitLand} className="space-y-4">
              {/* Gate checklist */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/70">
                  <span className="text-slate-600 dark:text-slate-400">Selected candidate</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    Candidate {selectedSide} ({candidate.shortSha})
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/70">
                  <span className="text-slate-600 dark:text-slate-400">Owner checks in fresh clone</span>
                  <span
                    className={
                      candidate.passed
                        ? 'font-medium text-emerald-700 dark:text-emerald-400'
                        : 'font-medium text-rose-700 dark:text-rose-400'
                    }
                  >
                    {candidate.passed ? 'Passed' : 'Failed (Blocked)'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/70">
                  <span className="text-slate-600 dark:text-slate-400">Target branch state</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {activeRun.repoClean && baseMatchesHead
                      ? `Clean at ${activeRun.shortBase}`
                      : 'Base moved or dirty'}
                  </span>
                </div>
              </div>

              {/* Dismissal inputs if selected candidate has reviewer findings */}
              {candidate.bugs.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="text-xs font-medium text-amber-800 dark:text-amber-300">
                    Each finding requires an explicit non-reproduction note or should stop landing:
                  </div>
                  {candidate.bugs.map((bug, idx) => (
                    <label key={idx} className="block space-y-1">
                      <span className="block text-xs text-slate-600 dark:text-slate-400 font-mono">
                        Finding {idx + 1}: {bug.steps}
                      </span>
                      <input
                        type="text"
                        value={dismissedReasons[idx] || ''}
                        onChange={(e) => {
                          const next = [...dismissedReasons];
                          next[idx] = e.target.value;
                          setDismissedReasons(next);
                        }}
                        placeholder="Explain why this failed to reproduce (leave blank to halt)"
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </label>
                  ))}
                </div>
              )}

              {/* Exact 12-char SHA input */}
              <div className="space-y-1.5 pt-1">
                <label
                  htmlFor="confirm-sha-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Type exact 12-character commit SHA{' '}
                  <code className="font-mono font-semibold text-slate-900 dark:text-white">
                    {candidate.shortSha}
                  </code>{' '}
                  to approve local fast-forward
                </label>
                <div className="relative">
                  <GitCommitHorizontal className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    id="confirm-sha-input"
                    type="text"
                    value={confirmSha}
                    onChange={(e) => setConfirmSha(e.target.value)}
                    placeholder={candidate.shortSha}
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
              </div>

              {landError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-800 dark:text-rose-300"
                >
                  {landError}
                </div>
              )}

              {sentBackNotice && (
                <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
                  {sentBackNotice}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={landing || !gate.ready}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  {landing ? 'Rechecking & Landing...' : `Approve & Land Candidate ${selectedSide}`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmSha('');
                    setLandError(null);
                    setSentBackNotice(
                      `Approval cleared for Candidate ${selectedSide}. This demo uses simulated builders. No feedback was sent.`,
                    );
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear approval
                </button>
              </div>

              {!gate.ready && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Next gate requirement: {gate.blockers[0]}
                </p>
              )}
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
