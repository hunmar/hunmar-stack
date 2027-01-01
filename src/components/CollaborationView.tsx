import { useMemo, useState } from 'react';
import { Check, Copy, FileText, GitBranch } from 'lucide-react';
import { buildHandoffBrief, type HandoffDraft } from '../lib/factoryLogic';
import type { OverviewData } from '../lib/types';

interface CollaborationViewProps {
  overview: OverviewData | null;
}

const OWNERSHIP_ROWS = [
  {
    slice: 'Core Factory CLI',
    paths: 'factory/, tests/, examples/queue/',
    primary: 'Python stdlib + Git',
    gate: 'python -B -m unittest discover -s tests -v && python -B examples/queue/mutations.py',
  },
  {
    slice: 'Owner Decisions',
    paths: '.factory/*.md, .factory/checks.json',
    primary: 'Human Owner only',
    gate: 'Protected from builder edits during factory check',
  },
  {
    slice: 'OpenCode v2 Profile',
    paths: 'opencode.json, scripts/smoke_opencode.py',
    primary: 'OpenCode v2 + Human',
    gate: 'python -B scripts/smoke_opencode.py',
  },
  {
    slice: 'Native Factory panel',
    paths: 'plugins/hunmar-desktop/',
    primary: 'OpenCode Desktop',
    gate: 'node --test plugins/hunmar-desktop/tests/desktop-data.test.cjs',
  },
  {
    slice: 'Browser workbench',
    paths: 'server.ts, src/, factory/desktop_bridge.py',
    primary: 'React + Python bridge',
    gate: 'npm run lint && npm test && npm run build',
  },
];

export function CollaborationView({ overview }: CollaborationViewProps) {
  const [title, setTitle] = useState('Add diff summary line before human landing prompt');
  const [owner, setOwner] = useState<HandoffDraft['owner']>('paired-ab');
  const [slice, setSlice] = useState('factory/pipeline.py');
  const [goal, setGoal] = useState(
    'Help the human owner verify file count and changed lines before typing the 12-character SHA.',
  );
  const [evidence, setEvidence] = useState(
    'Large diffs scroll past the terminal header before the SHA prompt appears.',
  );
  const [scope, setScope] = useState(
    'Keep factory/ pure Python stdlib + Git. Do not alter existing JSON schemas or protected paths.',
  );
  const [criteriaText, setCriteriaText] = useState(
    'Prints exact modified file count above the SHA prompt\nLeaves existing land failure paths unchanged\nAll unittest and 5/5 mutation checks pass',
  );
  const [checkCommand, setCheckCommand] = useState(
    'python -B -m unittest discover -s tests -v && python -B examples/queue/mutations.py',
  );
  const [copiedBrief, setCopiedBrief] = useState(false);

  const briefMarkdown = useMemo(
    () =>
      buildHandoffBrief({
        title,
        owner,
        slice,
        goal,
        evidence,
        scope,
        criteria: criteriaText.split('\n'),
        checkCommand,
      }),
    [title, owner, slice, goal, evidence, scope, criteriaText, checkCommand],
  );

  async function handleCopyBrief() {
    try {
      await navigator.clipboard.writeText(briefMarkdown);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 1800);
    } catch {
      setCopiedBrief(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Repo Collaboration Boundaries */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Coordinate work across agents
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Check open issues and draft PRs before editing. Give each contributor a separate
            checkout and agree on shared interfaces in the draft PR. Hand off the tested commit
            SHA and verification commands. Keep run files private. Only the owner approves a merge.
          </p>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-3 font-medium">Slice</th>
                <th className="py-2.5 px-3 font-medium">Paths</th>
                <th className="py-2.5 px-3 font-medium">Responsibility</th>
                <th className="py-2.5 px-3 font-medium">Verification Gate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {OWNERSHIP_ROWS.map((row) => (
                <tr key={row.slice} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {row.slice}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                    {row.paths}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {row.primary}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                    {row.gate}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Task Handoff Brief Composer */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-slate-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Compose Handoff Task Brief (<code className="font-mono text-sm">docs/task.md</code> format)
            </h2>
          </div>

          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Imperative commit title
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Collaboration lane
                </span>
                <select
                  value={owner}
                  onChange={(e) => setOwner(e.target.value as HandoffDraft['owner'])}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                >
                  <option value="paired-ab">Paired Blind A/B (Codex + OpenCode v2)</option>
                  <option value="codex">Codex single slice</option>
                  <option value="gemini">Gemini single slice</option>
                  <option value="opencode-v2">OpenCode v2 Code Mode slice</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target paths
                </span>
                <input
                  type="text"
                  value={slice}
                  onChange={(e) => setSlice(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Goal</span>
              <textarea
                rows={2}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Reproduction or baseline evidence
              </span>
              <textarea
                rows={2}
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Scope & exclusions
              </span>
              <input
                type="text"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Acceptance criteria (one per line)
              </span>
              <textarea
                rows={3}
                value={criteriaText}
                onChange={(e) => setCriteriaText(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Owner verification command
              </span>
              <input
                type="text"
                value={checkCommand}
                onChange={(e) => setCheckCommand(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </label>
          </div>
        </div>

        {/* Live Handoff Packet + AGENTS.md */}
        <div className="xl:col-span-6 space-y-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                task-handoff.md (ready for python -m factory start)
              </span>
              <button
                type="button"
                onClick={handleCopyBrief}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
              >
                {copiedBrief ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedBrief ? 'Copied' : 'Copy Markdown'}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-80 overflow-auto">
              {briefMarkdown}
            </pre>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <FileText className="h-4 w-4 text-slate-500" />
              <span>Active Repository Contract (<code className="font-mono">AGENTS.md</code>)</span>
            </div>
            <pre className="text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed">
              {overview?.docs['AGENTS.md'] || 'Loading AGENTS.md...'}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
