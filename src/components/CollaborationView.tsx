import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  GitBranch,
  GitPullRequest,
  Plus,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  buildHandoffBrief,
  buildPullRequestPacket,
  saveDraftQueue,
  slugifyBranchName,
} from '../lib/factoryLogic';
import type {
  OverviewData,
  PullRequestItem,
  PullRequestLane,
  PullRequestStatus,
  RunSnapshot,
} from '../lib/types';

interface CollaborationViewProps {
  overview: OverviewData | null;
  activeRun: RunSnapshot | null;
}

const STORAGE_KEY = 'hunmar-pr-queue-v1';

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
    gate: 'Protected by factory checks. GitHub review rules require separate setup.',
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

const STATUS_OPTIONS: Array<{ value: PullRequestStatus; label: string; tone: string }> = [
  { value: 'draft', label: 'Draft', tone: 'text-slate-600 dark:text-slate-400' },
  { value: 'checks_passing', label: 'Checks Passing', tone: 'text-blue-700 dark:text-blue-400' },
  {
    value: 'ready_for_human',
    label: 'Ready for Human Review',
    tone: 'text-amber-700 dark:text-amber-400',
  },
  { value: 'merged', label: 'Merged', tone: 'text-emerald-700 dark:text-emerald-400' },
];

const LANE_LABELS: Record<PullRequestLane, string> = {
  codex: 'Codex',
  'opencode-v2': 'OpenCode v2',
  'paired-ab': 'Paired Blind A/B',
};

const REPO_RULE_FILES = [
  '.github/PULL_REQUEST_TEMPLATE.md',
  '.github/workflows/ci.yml',
  '.github/CODEOWNERS',
  'docs/collaboration.md',
  'AGENTS.md',
] as const;

function createSeedQueue(): PullRequestItem[] {
  const now = Date.now();
  const t1 = 'Print modified file count before human SHA landing prompt';
  const t2 = 'Add depth filter to Code Mode and RLM trace viewer';
  const t3 = 'Verify pool resize clamping across blind A/B builders';
  return [
    {
      id: 'pr-seed-codex-diff-stat',
      title: t1,
      branch: slugifyBranchName(t1, 'codex'),
      lane: 'codex',
      slice: 'factory/pipeline.py, tests/test_pipeline.py',
      status: 'ready_for_human',
      goal: 'Show exact file count and diff stat directly above the 12-character SHA prompt in CLI review.',
      evidence: 'Large diffs scroll past the terminal header before the SHA prompt appears.',
      scope: 'Keep factory/ pure Python stdlib + Git. Preserve all existing exit codes and JSON files.',
      criteria: [
        'Prints exact modified file count above the SHA confirmation prompt',
        'Leaves existing fail-closed landing tests unchanged',
        'All unittest and 5/5 mutation checks pass',
      ],
      checkCommand: 'python -B -m unittest discover -s tests -v && python -B examples/queue/mutations.py',
      handoffNote:
        'Ready for human diff review. OpenCode v2 slice can mirror the same summary count in Desktop Inspector once merged.',
      updatedAt: now - 3600_000,
    },
    {
      id: 'pr-seed-opencode-trace-filter',
      title: t2,
      branch: slugifyBranchName(t2, 'opencode-v2'),
      lane: 'opencode-v2',
      slice: 'src/components/ReviewLandView.tsx, src/lib/factoryLogic.ts',
      status: 'checks_passing',
      goal: 'Let reviewers filter deep subagent_depth calls cleanly when inspecting long Code Mode traces.',
      evidence: 'Traces with nested agent() calls bury the root REPL edits when depth > 3.',
      scope: 'Client-side pure helper + unit tests only. Do not alter factory/desktop_bridge.py schema.',
      criteria: [
        'Pure filter helper covered in src/lib/factoryLogic.test.ts',
        'npm run lint and npm run build pass cleanly',
      ],
      checkCommand: 'npm run lint && npx tsx --test src/lib/factoryLogic.test.ts && npm run build',
      handoffNote:
        'Checks passing locally. Next peer review pass should verify keyboard focus order in the trace tab.',
      updatedAt: now - 1800_000,
    },
    {
      id: 'pr-seed-paired-queue-clamping',
      title: t3,
      branch: slugifyBranchName(t3, 'paired-ab'),
      lane: 'paired-ab',
      slice: 'examples/queue/project/scheduler.py',
      status: 'draft',
      goal: 'Confirm paired Codex and OpenCode v2 builders handle shrinking worker pools without mutating input lists.',
      evidence: 'next_batch([1, 2], 4) returns [1] when 3 - running evaluates to -1.',
      scope: 'Keep examples/queue/ offline and deterministic with stdlib unittest.',
      criteria: [
        'next_batch([1, 2], 4) returns []',
        'python -B examples/queue/mutations.py catches 5/5 mutants',
      ],
      checkCommand: 'python -B -m unittest discover -s tests -v && python -B examples/queue/mutations.py',
      handoffNote: 'Run paired blind A/B in Review & Land, then import the landed commit here for PR handoff.',
      updatedAt: now - 600_000,
    },
  ];
}

function loadInitialQueue() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const items = raw === null ? createSeedQueue() : JSON.parse(raw);
    if (Array.isArray(items)) return { raw, items: items as PullRequestItem[] };
  } catch {
    // Keep storage untouched when it is unavailable or unreadable.
  }
  return { raw: null, items: createSeedQueue() };
}

export function CollaborationView({ overview, activeRun }: CollaborationViewProps) {
  const [activeTab, setActiveTab] = useState<'queue' | 'compose' | 'rules'>('queue');
  const [{ raw, items: queue }, setQueue] = useState(loadInitialQueue);
  const [selectedPrId, setSelectedPrId] = useState<string>(() => queue[0]?.id ?? '');
  const [laneFilter, setLaneFilter] = useState<'all' | PullRequestLane>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Compose Brief & PR form state
  const [title, setTitle] = useState('Add diff summary line before human landing prompt');
  const [owner, setOwner] = useState<PullRequestLane>('paired-ab');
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
  const [composerPreviewTab, setComposerPreviewTab] = useState<'pr' | 'brief'>('pr');

  // Repo PR Rules tab state
  const [selectedRuleFile, setSelectedRuleFile] = useState<string>(REPO_RULE_FILES[0]);

  useEffect(() => {
    function syncQueue(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) setQueue(loadInitialQueue());
    }
    window.addEventListener('storage', syncQueue);
    return () => window.removeEventListener('storage', syncQueue);
  }, []);

  function updateQueue(items: PullRequestItem[]) {
    const next = JSON.stringify(items);
    try {
      if (!saveDraftQueue(window.localStorage, STORAGE_KEY, raw, next)) {
        setQueue(loadInitialQueue());
        setImportNotice('Another tab changed the queue. Review the updated drafts and retry your edit.');
        return false;
      }
    } catch {
      setImportNotice('Could not save the queue in this browser.');
      return false;
    }
    setQueue({ raw: next, items });
    return true;
  }

  // Preserve old drafts in storage without generating commands for retired lanes.
  const activeQueue = useMemo(
    () => queue.filter((item) => item && Object.hasOwn(LANE_LABELS, item.lane)),
    [queue],
  );
  const filteredQueue = useMemo(
    () => laneFilter === 'all' ? activeQueue : activeQueue.filter((item) => item.lane === laneFilter),
    [activeQueue, laneFilter],
  );

  const selectedPr = useMemo(
    () => filteredQueue.find((item) => item.id === selectedPrId) ?? filteredQueue[0] ?? null,
    [filteredQueue, selectedPrId],
  );

  const selectedPacket = useMemo(() => {
    if (!selectedPr) return null;
    return buildPullRequestPacket(
      {
        title: selectedPr.title,
        owner: selectedPr.lane,
        slice: selectedPr.slice,
        paths: selectedPr.paths,
        goal: selectedPr.goal,
        evidence: selectedPr.evidence,
        scope: selectedPr.scope,
        criteria: selectedPr.criteria,
        checkCommand: selectedPr.checkCommand,
      },
      {
        baseSha: selectedPr.baseSha,
        headSha: selectedPr.headSha,
        dismissedCount: selectedPr.dismissedCount,
      },
    );
  }, [selectedPr]);

  const composerDraft = useMemo(
    () => {
      const paths = (slice.trim() || 'factory/').split('\n').map((path) => path.trim()).filter(Boolean);
      return {
        title,
        owner,
        slice: paths.join(', '),
        paths,
        goal,
        evidence,
        scope,
        criteria: criteriaText.split('\n'),
        checkCommand,
      };
    },
    [title, owner, slice, goal, evidence, scope, criteriaText, checkCommand],
  );

  const briefMarkdown = useMemo(() => buildHandoffBrief(composerDraft), [composerDraft]);
  const composerPacket = useMemo(() => buildPullRequestPacket(composerDraft), [composerDraft]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      setCopiedKey(null);
    }
  }

  function handleUpdateStatus(id: string, status: PullRequestStatus) {
    updateQueue(
      queue.map((item) => (item?.id === id ? { ...item, status, updatedAt: Date.now() } : item)),
    );
  }

  function handleUpdateHandoffNote(id: string, handoffNote: string) {
    updateQueue(
      queue.map((item) => (item?.id === id ? { ...item, handoffNote, updatedAt: Date.now() } : item)),
    );
  }

  function handleDeletePr(id: string) {
    if (updateQueue(queue.filter((item) => item?.id !== id)) && selectedPrId === id) {
      setSelectedPrId('');
    }
  }

  function handleImportLandedRun() {
    if (!activeRun?.landed) return;
    setLaneFilter('all');
    setActiveTab('queue');
    const landed = activeRun.landed;
    const existingId = `pr-run-${activeRun.id}`;
    const alreadyExists = queue.some((item) => item.id === existingId);
    if (alreadyExists) {
      setSelectedPrId(existingId);
      setImportNotice(`Selected existing PR draft for landed run ${activeRun.id}.`);
      return;
    }

    const landedTitle = `[Demo] ${activeRun.title || 'Review queue scheduler'}`;
    const newItem: PullRequestItem = {
      id: existingId,
      title: landedTitle,
      branch: slugifyBranchName(landedTitle, 'paired-ab'),
      lane: 'paired-ab',
      slice: 'examples/queue/project/scheduler.py',
      status: 'ready_for_human',
      baseSha: landed.base.slice(0, 12),
      headSha: landed.sha.slice(0, 12),
      goal: `Practice a handoff for candidate ${landed.side} in the temporary queue demo.`,
      evidence: `Round ${activeRun.round} used fresh clones and ${activeRun.reviewerCount} simulated reviewers.`,
      scope: 'Temporary demo only. These commits belong to the disposable checkout.',
      criteria: [
        `Candidate ${landed.side} passed owner fresh-clone checks`,
        `Human operator verified diff and typed exact SHA ${landed.sha.slice(0, 12)}`,
      ],
      checkCommand: 'python -B -m unittest discover -s tests -v && python -B examples/queue/mutations.py',
      handoffNote: `Run ${activeRun.id} landed only in the temporary demo. Keep this practice PR local.`,
      dismissedCount: landed.dismissed.length,
      updatedAt: Date.now(),
    };

    if (!updateQueue([newItem, ...queue])) return;
    setSelectedPrId(newItem.id);
    setImportNotice(`Imported landed run ${activeRun.id} (${landed.sha.slice(0, 12)}) into the PR queue.`);
  }

  function handleAddComposedPr(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim() || 'Implement scoped factory improvement';
    const newItem: PullRequestItem = {
      id: `pr-${Date.now()}`,
      title: cleanTitle,
      branch: slugifyBranchName(cleanTitle, owner),
      lane: owner,
      slice: composerDraft.slice,
      paths: composerDraft.paths,
      status: 'draft',
      goal: goal.trim() || 'Deliver a reliable, reversible change verified by owner checks.',
      evidence: evidence.trim() || 'Reproduced baseline behavior locally before editing.',
      scope: scope.trim() || 'Preserve existing interfaces and protected paths.',
      criteria: criteriaText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      checkCommand:
        checkCommand.trim() ||
        'python -B -m unittest discover -s tests -v && python -B examples/queue/mutations.py',
      handoffNote: 'Queued from Compose Brief & PR. Verify owner checks locally before opening PR.',
      updatedAt: Date.now(),
    };
    if (!updateQueue([newItem, ...queue])) return;
    setSelectedPrId(newItem.id);
    setLaneFilter('all');
    setActiveTab('queue');
    setImportNotice(`Added ${newItem.branch} to the local PR queue.`);
  }

  const readyCount = activeQueue.filter((p) => p.status === 'ready_for_human').length;
  const passingCount = activeQueue.filter((p) => p.status === 'checks_passing').length;
  const mergedCount = activeQueue.filter((p) => p.status === 'merged').length;

  return (
    <div className="space-y-6">
      {/* Studio Header + Segmented Navigation */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{activeQueue.length} local drafts and examples</span>
              <span aria-hidden="true">·</span>
              <span>{readyCount} awaiting human merge</span>
              <span aria-hidden="true">·</span>
              <span>{passingCount} checks passing</span>
              <span aria-hidden="true">·</span>
              <span>{mergedCount} merged</span>
              {overview?.gitStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    {overview.gitStatus.hasRemote ? 'origin configured' : 'No origin configured'}
                    {overview.gitStatus.branch && ` (${overview.gitStatus.branch})`}
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Local PR queue and agent handoffs
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              This browser stores drafts and statuses locally. Check open issues and PRs on GitHub
              before assigning Codex or OpenCode a separate checkout. Share the tested
              commit and verification commands in a draft PR. Only the owner approves a merge.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeRun?.landed && (
              <button
                type="button"
                onClick={handleImportLandedRun}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap cursor-pointer"
              >
                <GitPullRequest className="h-3.5 w-3.5" />
                Import landed demo ({activeRun.landed.sha.slice(0, 7)})
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('compose')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New PR Slice
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 max-w-full overflow-x-auto">
            {(
              [
                ['queue', 'PR Queue'],
                ['compose', 'Compose PR'],
                ['rules', 'Repo PR Rules'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === key
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {importNotice && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-300">
            <span>{importNotice}</span>
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* TAB 1: PR QUEUE */}
      {activeTab === 'queue' && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left column: Tracked PR slices */}
          <div className="xl:col-span-5 min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Local drafts
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {filteredQueue.length}/{activeQueue.length} shown
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['all', 'All'],
                    ['codex', 'Codex'],
                    ['opencode-v2', 'OpenCode v2'],
                    ['paired-ab', 'Paired A/B'],
                  ] as const
                ).map(([lane, label]) => (
                  <button
                    key={lane}
                    type="button"
                    onClick={() => setLaneFilter(lane)}
                    aria-pressed={laneFilter === lane}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      laneFilter === lane
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredQueue.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
                <p>No drafts match the selected filter.</p>
                <button
                  type="button"
                  onClick={() => setLaneFilter('all')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Show All Lanes
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredQueue.map((item) => {
                  const isSelected = selectedPr?.id === item.id;
                  const statusMeta =
                    STATUS_OPTIONS.find((opt) => opt.value === item.status) ?? STATUS_OPTIONS[0];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedPrId(item.id)}
                      aria-pressed={isSelected}
                      className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1.5 ${
                        isSelected
                          ? 'bg-slate-50 dark:bg-slate-900/80'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-900/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-500 dark:text-slate-400">
                          {item.id.startsWith('pr-seed-') && 'Example · '}
                          {item.id.startsWith('pr-run-') && 'Demo · '}
                          {LANE_LABELS[item.lane]}
                        </span>
                        <span className={`font-medium ${statusMeta.tone}`}>{statusMeta.label}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.title}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.branch}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Slice: <code className="font-mono text-[11px]">{item.slice}</code>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right column: Selected PR Handoff Packet */}
          <div className="xl:col-span-7 min-w-0 space-y-6">
            {selectedPr && selectedPacket ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{LANE_LABELS[selectedPr.lane]}</span>
                      <span aria-hidden="true">·</span>
                      <code className="font-mono text-slate-700 dark:text-slate-300">
                        {selectedPr.branch}
                      </code>
                      {selectedPr.headSha && (
                        <>
                          <span aria-hidden="true">·</span>
                          <code className="font-mono text-emerald-700 dark:text-emerald-400">
                            commit {selectedPr.headSha}
                          </code>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {selectedPr.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeletePr(selectedPr.id)}
                    aria-label="Remove PR slice from queue"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-500 hover:text-rose-700 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>

                {/* Human-tracked status stepper */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Review & Merge Stage (local tracking)
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Only the human operator merges PRs on GitHub
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = selectedPr.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleUpdateStatus(selectedPr.id, opt.value)}
                          aria-pressed={active}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'border-[#1E3A8A] dark:border-blue-500 bg-[#1E3A8A] text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Peer Handoff Note */}
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Handoff note (saved in this browser)
                  </span>
                  <textarea
                    rows={2}
                    value={selectedPr.handoffNote}
                    onChange={(e) => handleUpdateHandoffNote(selectedPr.id, e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </label>

                {/* Demo commits live only in the disposable project. */}
                {!selectedPr.id.startsWith('pr-run-') && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Terminal className="h-3.5 w-3.5 text-slate-500" />
                        Git and GitHub CLI examples (POSIX shell)
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => copyText('git-cmd', selectedPacket.gitCommands)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {copiedKey === 'git-cmd' ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKey === 'git-cmd' ? 'Copied git' : 'Copy git'}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText('gh-cmd', selectedPacket.ghCommand)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {copiedKey === 'gh-cmd' ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKey === 'gh-cmd' ? 'Copied gh pr create' : 'Copy gh pr create'}
                        </button>
                      </div>
                    </div>
                    <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 bg-white dark:bg-[#0B0F17] overflow-x-auto leading-relaxed whitespace-pre-wrap">
                      {`${selectedPacket.gitCommands}\n\n${selectedPacket.ghCommand}`}
                    </pre>
                  </div>
                )}
                {/* PR Template Body */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                      PR Body (.github/PULL_REQUEST_TEMPLATE.md)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('pr-body', selectedPacket.prBody)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {copiedKey === 'pr-body' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === 'pr-body' ? 'Copied PR Body' : 'Copy PR Body'}
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 bg-white dark:bg-[#0B0F17] max-h-72 overflow-auto leading-relaxed whitespace-pre-wrap">
                    {selectedPacket.prBody}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Select a topic branch on the left or compose a new PR slice.
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: COMPOSE BRIEF & PR */}
      {activeTab === 'compose' && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddComposedPr}
            className="xl:col-span-6 min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-slate-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Compose Task Brief &amp; PR Slice
              </h2>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Imperative commit / PR title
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
                    onChange={(e) => setOwner(e.target.value as PullRequestLane)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  >
                    <option value="paired-ab">Paired Blind A/B (factory/*)</option>
                    <option value="codex">Codex single slice (codex/*)</option>
                    <option value="opencode-v2">OpenCode v2 Code Mode (opencode/*)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target paths (one per line)
                  </span>
                  <textarea
                    rows={2}
                    value={slice}
                    onChange={(e) => setSlice(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </label>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                Branch preview: <span className="text-slate-800 dark:text-slate-200">{composerPacket.branch}</span>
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
                  Scope &amp; exclusions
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

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add to PR Queue
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Saves locally to PR Queue and prepares copyable <code className="font-mono">gh pr create</code>
              </span>
            </div>
          </form>

          {/* Right column: Live PR Packet & Task Brief Preview */}
          <div className="xl:col-span-6 min-w-0 space-y-4">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 w-fit max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setComposerPreviewTab('pr')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  composerPreviewTab === 'pr'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Pull Request Packet
              </button>
              <button
                type="button"
                onClick={() => setComposerPreviewTab('brief')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  composerPreviewTab === 'brief'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Task Brief (docs/task.md)
              </button>
            </div>

            {composerPreviewTab === 'pr' ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                      {composerPacket.branch} · PR Body
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('compose-pr-body', composerPacket.prBody)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                    >
                      {copiedKey === 'compose-pr-body' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === 'compose-pr-body' ? 'Copied' : 'Copy PR Body'}
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-80 overflow-auto">
                    {composerPacket.prBody}
                  </pre>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                      git switch -c &amp; gh pr create
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'compose-gh',
                          `${composerPacket.gitCommands}\n\n${composerPacket.ghCommand}`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                    >
                      {copiedKey === 'compose-gh' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === 'compose-gh' ? 'Copied' : 'Copy Commands'}
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                    {`${composerPacket.gitCommands}\n\n${composerPacket.ghCommand}`}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2.5 text-xs">
                  <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                    task-handoff.md (ready for python -m factory start)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('compose-brief', briefMarkdown)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                  >
                    {copiedKey === 'compose-brief' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === 'compose-brief' ? 'Copied' : 'Copy Markdown'}
                  </button>
                </div>
                <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-[420px] overflow-auto">
                  {briefMarkdown}
                </pre>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: REPO PR RULES */}
      {activeTab === 'rules' && (
        <section className="space-y-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Directory Ownership &amp; PR Verification Gates
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Agree on shared interfaces in the draft PR. Keep each change narrow and
                give Codex and OpenCode separate working directories.
              </p>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full table-fixed text-left text-xs border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400">
                    <th className="w-[18%] py-2.5 px-3 font-medium">Slice</th>
                    <th className="w-[24%] py-2.5 px-3 font-medium">Paths</th>
                    <th className="w-[20%] py-2.5 px-3 font-medium">Primary Lane</th>
                    <th className="w-[38%] py-2.5 px-3 font-medium">Verification Gate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {OWNERSHIP_ROWS.map((row) => (
                    <tr key={row.slice} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 align-top">
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                        {row.slice}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 break-words">
                        {row.paths}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                        {row.primary}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400 break-words">
                        {row.gate}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <FileText className="h-4 w-4 text-slate-500" />
                <span>Live Repository PR Governance Files</span>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 max-w-full overflow-x-auto">
                {REPO_RULE_FILES.map((file) => (
                  <button
                    key={file}
                    type="button"
                    onClick={() => setSelectedRuleFile(file)}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedRuleFile === file
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {file}
                  </button>
                ))}
              </div>
            </div>
            <pre className="p-5 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-[460px] overflow-auto">
              {overview?.docs[selectedRuleFile] || `Loading ${selectedRuleFile}...`}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
}
