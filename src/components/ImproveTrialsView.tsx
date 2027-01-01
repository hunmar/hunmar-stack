import { useState } from 'react';
import { CheckCircle2, Plus, Scale, Trash2, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { validateBallot } from '../lib/factoryLogic';
import type { PreparedTrial, ScoredTrial, SkillTrialTask } from '../lib/types';

const DEFAULT_CURRENT = 'Write tests for your changes before finishing.';
const DEFAULT_CANDIDATE =
  'Reproduce the failure in a minimal failing test before editing implementation code, then verify a boundary case and leave protected checks intact.';

const DEFAULT_TASKS: SkillTrialTask[] = [
  {
    task: 'Fix the queue dispatcher that over-schedules after a pool resize.',
    rubric: 'Shows a failing test for running > capacity before fixing and preserves arrival order.',
    critical: true,
  },
  {
    task: 'Reject blank CSV uploads without swallowing malformed row errors.',
    rubric: 'Returns zero records on empty input while surfacing parse errors on invalid rows.',
    critical: false,
  },
  {
    task: 'Correct the CLI example in README.md.',
    rubric: 'Example runs as written and touches documentation only.',
    critical: false,
  },
];

export function ImproveTrialsView() {
  const [currentSkill, setCurrentSkill] = useState(DEFAULT_CURRENT);
  const [candidateSkill, setCandidateSkill] = useState(DEFAULT_CANDIDATE);
  const [tasks, setTasks] = useState<SkillTrialTask[]>(DEFAULT_TASKS);
  const [trial, setTrial] = useState<PreparedTrial | null>(null);
  const [votes, setVotes] = useState<Record<string, 'A' | 'B' | 'tie' | null>>({});
  const [scored, setScored] = useState<ScoredTrial | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePrepare(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setScored(null);
    try {
      const prepared = await api.prepareTrial({
        current: currentSkill,
        candidate: candidateSkill,
        tasks,
      });
      setTrial(prepared);
      setVotes(prepared.votes);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleScore() {
    if (!trial) return;
    const check = validateBallot(votes);
    if (!check.complete) {
      setError(`Record a blind vote (A, B, or tie) for every task first: ${check.missingIds.join(', ')}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cleanVotes = Object.fromEntries(
        Object.entries(votes).map(([k, v]) => [k, v as 'A' | 'B' | 'tie']),
      );
      const res = await api.scoreTrial(trial.id, cleanVotes);
      setScored(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function addTask() {
    setTasks((prev) => [...prev, { task: '', rubric: '', critical: false }]);
  }

  function removeTask(index: number) {
    setTasks((prev) => prev.filter((_, i) => i !== index));
  }

  function updateTask(index: number, patch: Partial<SkillTrialTask>) {
    setTasks((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  const ballotStatus = validateBallot(votes);

  return (
    <div className="space-y-8">
      {/* Step 1: Prepare Blind Skill Comparison */}
      <form
        onSubmit={handlePrepare}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Blind Skill Trial (<code className="font-mono text-base font-medium">python -m factory improve</code>)
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Compare one skill edit against the current skill with randomized per-task A/B labels.
              Adoption requires winning strictly more than half of tasks with zero critical losses.
            </p>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Scale className="h-3.5 w-3.5" />
            {busy ? 'Preparing...' : 'Prepare Blind Trial'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Current skill (<code className="font-mono">current.md</code>)
            </span>
            <textarea
              rows={4}
              value={currentSkill}
              onChange={(e) => setCurrentSkill(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B0F17] p-3 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Candidate edit (<code className="font-mono">candidate.md</code>)
            </span>
            <textarea
              rows={4}
              value={candidateSkill}
              onChange={(e) => setCandidateSkill(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B0F17] p-3 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </label>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Held-out evaluation tasks ({tasks.length})
            </span>
            <button
              type="button"
              onClick={addTask}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add task
            </button>
          </div>

          <div className="space-y-3">
            {tasks.map((item, idx) => (
              <div
                key={idx}
                className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
              >
                <div className="lg:col-span-5">
                  <input
                    type="text"
                    aria-label={`Task ${idx + 1} description`}
                    value={item.task}
                    onChange={(e) => updateTask(idx, { task: e.target.value })}
                    placeholder="Task description"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-5">
                  <input
                    type="text"
                    aria-label={`Task ${idx + 1} rubric`}
                    value={item.rubric}
                    onChange={(e) => updateTask(idx, { rubric: e.target.value })}
                    placeholder="Judge evidence rubric"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-2 flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.critical}
                      onChange={(e) => updateTask(idx, { critical: e.target.checked })}
                      className="rounded border-slate-300 accent-[#1E3A8A]"
                    />
                    <span>Critical veto</span>
                  </label>
                  {tasks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTask(idx)}
                      aria-label={`Remove task ${idx + 1}`}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-800 dark:text-rose-300"
          >
            {error}
          </div>
        )}
      </form>

      {/* Step 2: Blind Ballot & Reveal Score */}
      {trial && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Blind Judge Ballot · <span className="font-mono text-xs font-normal">{trial.id}</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                <code className="font-mono">key.json</code> stays hidden until all votes are recorded and scored.
              </p>
            </div>

            <button
              type="button"
              onClick={handleScore}
              disabled={busy || !ballotStatus.complete}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Score Blind Ballot
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {trial.items.map((item) => (
              <div key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span>Task {item.id}</span>
                      {item.critical && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-sans font-medium">
                            Critical veto task
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.task}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Rubric: {item.rubric}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0">
                    {(['A', 'B', 'tie'] as const).map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => setVotes((prev) => ({ ...prev, [item.id]: choice }))}
                        aria-label={`Vote ${choice} for task ${item.id}`}
                        className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors cursor-pointer ${
                          votes[item.id] === choice
                            ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {choice === 'tie' ? 'Tie' : `Vote ${choice}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {scored && (
            <div
              className={`rounded-lg border p-5 space-y-3 ${
                scored.recommendAdopt
                  ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {scored.recommendAdopt ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                )}
                <span>
                  {scored.recommendAdopt
                    ? 'Recommendation: Adopt candidate skill edit'
                    : 'Recommendation: Keep current skill'}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                {scored.summary}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs font-mono text-slate-600 dark:text-slate-400">
                {scored.breakdown.map((row) => (
                  <div
                    key={row.id}
                    className="rounded border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/60 px-3 py-2"
                  >
                    Task {row.id}: voted {row.vote} · candidate was {row.candidateSide} (
                    {row.outcome.replace('_', ' ')})
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
