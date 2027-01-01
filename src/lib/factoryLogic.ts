import type { BugFinding, CandidateSnapshot, CodeModeTraceEvent, PullRequestLane, RunSnapshot, WorkbenchView } from './types';

export interface DiffLine {
  kind: 'meta' | 'hunk' | 'add' | 'del' | 'context';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  lines: DiffLine[];
}

/**
 * Parse a unified git diff into structured files with accurate old/new line numbers.
 */
export function parseUnifiedDiff(patch: string): DiffFile[] {
  if (!patch.trim()) return [];
  const files: DiffFile[] = [];
  let current: DiffFile | null = null;
  let oldNum = 0;
  let newNum = 0;

  for (const raw of patch.replace(/\r\n/g, '\n').split('\n')) {
    if (raw.startsWith('diff --git ')) {
      const match = raw.match(/^diff --git a\/(.+?) b\/(.+)$/);
      current = {
        path: match ? match[2] : raw.replace('diff --git ', ''),
        additions: 0,
        deletions: 0,
        lines: [{ kind: 'meta', oldLine: null, newLine: null, text: raw }],
      };
      files.push(current);
      continue;
    }

    if (!current) {
      current = { path: 'patch', additions: 0, deletions: 0, lines: [] };
      files.push(current);
    }

    if (raw.startsWith('@@ ')) {
      const hunkMatch = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (hunkMatch) {
        oldNum = Number(hunkMatch[1]);
        newNum = Number(hunkMatch[2]);
      }
      current.lines.push({ kind: 'hunk', oldLine: null, newLine: null, text: raw });
    } else if (
      raw.startsWith('index ') ||
      raw.startsWith('--- ') ||
      raw.startsWith('+++ ') ||
      raw.startsWith('new file mode ') ||
      raw.startsWith('deleted file mode ')
    ) {
      current.lines.push({ kind: 'meta', oldLine: null, newLine: null, text: raw });
    } else if (raw.startsWith('+')) {
      current.additions += 1;
      current.lines.push({ kind: 'add', oldLine: null, newLine: newNum, text: raw });
      newNum += 1;
    } else if (raw.startsWith('-')) {
      current.deletions += 1;
      current.lines.push({ kind: 'del', oldLine: oldNum, newLine: null, text: raw });
      oldNum += 1;
    } else if (raw.length > 0) {
      current.lines.push({ kind: 'context', oldLine: oldNum, newLine: newNum, text: raw });
      oldNum += 1;
      newNum += 1;
    }
  }

  return files;
}

export interface LandingGateCheck {
  ready: boolean;
  blockers: string[];
}

/**
 * Client-side pre-flight check mirroring factory/pipeline.py fail-closed rules.
 * The server independently enforces all invariants again before fast-forwarding.
 */
export function evaluateLandingGate(params: {
  candidate: CandidateSnapshot;
  reviewerCount: number;
  repoClean: boolean;
  baseMatchesHead: boolean;
  alreadyLanded: boolean;
  dismissedReasons: string[];
  typedSha: string;
}): LandingGateCheck {
  const blockers: string[] = [];

  if (params.alreadyLanded) {
    blockers.push('This run has already been landed locally.');
  }
  if (params.candidate.passed !== true) {
    blockers.push(`Candidate ${params.candidate.side} failed owner checks. Landing is blocked.`);
  }
  const reviews = params.candidate.reviews;
  const models = new Set(reviews.map((review) => review.model.split('#')[0].trim()));
  if (params.reviewerCount !== 2 || reviews.length !== 2 || models.size !== 2 || models.has('') ||
      reviews.some((review) => review.sha !== params.candidate.sha || !review.summary.trim())) {
    blockers.push('Two distinct blind reviewers must cover this exact commit before landing.');
  }
  if (!params.repoClean) {
    blockers.push('Target checkout is dirty. Commit or stash changes before landing.');
  }
  if (!params.baseMatchesHead && !params.alreadyLanded) {
    blockers.push('Target branch base moved since this run started. Start a fresh run.');
  }

  const missingDismissals = params.candidate.bugs.filter(
    (_bug: BugFinding, idx: number) => !(params.dismissedReasons[idx] || '').trim(),
  ).length;
  if (missingDismissals > 0) {
    blockers.push(
      `${missingDismissals} reported finding${missingDismissals === 1 ? '' : 's'} require an explicit non-reproduction note or must be sent back to the builder.`,
    );
  }

  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(params.candidate.sha) ||
      params.candidate.shortSha !== params.candidate.sha.slice(0, 12) ||
      params.typedSha.trim() !== params.candidate.shortSha) {
    blockers.push(`Type the exact 12-character commit SHA (${params.candidate.shortSha}) to confirm.`);
  }

  return {
    ready: blockers.length === 0,
    blockers,
  };
}

export interface DepthProfile {
  tier: 'conservative' | 'balanced' | 'deep-rlm';
  label: string;
  guidance: string;
}

/**
 * Classify OpenCode v2 experimental.subagent_depth ceiling for human review.
 */
export function describeRlmDepth(depth: number): DepthProfile {
  if (depth <= 2) {
    return {
      tier: 'conservative',
      label: 'Default ceiling (1–2)',
      guidance: 'Matches OpenCode default. Best for small isolated edits where shallow delegation suffices.',
    };
  }
  if (depth <= 6) {
    return {
      tier: 'balanced',
      label: 'Moderate recursion (3–6)',
      guidance: 'Allows Code Mode REPL loops to delegate bounded sub-questions per failing module with tight spend.',
    };
  }
  return {
    tier: 'deep-rlm',
    label: 'Deep RLM ceiling (7–10+)',
    guidance:
      'Ceiling only—never forces recursion. Pair with 60-step cap and provider spend limits so Code Mode narrows large logs cleanly.',
  };
}

/**
 * Validate blind trial ballots before submitting to factory.improve.score.
 */
export function validateBallot(votes: Record<string, 'A' | 'B' | 'tie' | null>): {
  complete: boolean;
  missingIds: string[];
} {
  const missingIds = Object.entries(votes)
    .filter(([, val]) => val !== 'A' && val !== 'B' && val !== 'tie')
    .map(([id]) => id);
  return {
    complete: missingIds.length === 0 && Object.keys(votes).length > 0,
    missingIds,
  };
}

// Keep the exact storage value for the next compare-and-save, even on parse failure.
export function readDraftQueue<T>(raw: string | null, seed: () => T[]) {
  if (raw !== null) {
    try {
      const items = JSON.parse(raw);
      if (Array.isArray(items)) return { raw, items: items as T[], damaged: false };
    } catch {
      // Recover the original bytes on the next explicit save.
    }
  }
  return { raw, items: seed(), damaged: raw !== null };
}

// Refuse to overwrite another tab's newer queue, including an empty one.
export function saveDraftQueue(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key: string,
  expected: string | null,
  next: string,
  damaged = false,
): boolean {
  if (storage.getItem(key) !== expected) return false;
  if (damaged && expected !== null) storage.setItem(`${key}.recovery.${Date.now()}`, expected);
  storage.setItem(key, next);
  return true;
}

export interface HandoffDraft {
  title: string;
  owner: PullRequestLane;
  slice: string;
  paths?: string[];
  goal: string;
  evidence: string;
  scope: string;
  criteria: string[];
  checkCommand: string;
}

/**
 * Format a clean docs/task.md-compatible brief that passes factory.project.start validation.
 */
export function buildHandoffBrief(draft: HandoffDraft): string {
  const title = draft.title.trim() || 'Implement scoped factory improvement';
  const criteriaLines = draft.criteria
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `- ${line}`);

  if (criteriaLines.length === 0) {
    criteriaLines.push('- Owner-controlled verification suite exits 0 without modifying protected paths.');
  }

  const assignmentNote = {
    'paired-ab': 'Run Codex and OpenCode v2 in independent checkouts on the same base commit and compare anonymous A/B diffs.',
    codex: 'Assign Codex a separate checkout. Keep changes minimal and reversible.',
    'opencode-v2': 'Use OpenCode v2 in a separate checkout. Reproduce failures in Code Mode before editing.',
  }[draft.owner];

  return [
    `# ${title}`,
    '',
    '## Goal',
    '',
    draft.goal.trim() || 'Deliver a reliable, reversible change verified by owner checks.',
    '',
    `Collaboration lane: ${assignmentNote}`,
    `Target slice: ${draft.slice.trim() || 'factory/'}`,
    '',
    '## Evidence',
    '',
    draft.evidence.trim() || 'Include a failing baseline reproduction and an edge case that disproves a naive fix.',
    '',
    '## Scope',
    '',
    draft.scope.trim() || 'Preserve existing interfaces and protected paths (.factory/, .github/workflows/).',
    'Prepare the tested commit SHA and verification results for the draft PR. Leave approval to the owner.',
    '',
    '## Acceptance criteria',
    '',
    ...criteriaLines,
    `- Verification command: \`${draft.checkCommand.trim() || 'python -B -m unittest discover -s tests -v'}\``,
    '',
  ].join('\n');
}

export interface PipelineStageState {
  id: 'decide' | 'enforce' | 'split' | 'land' | 'improve';
  number: string;
  label: string;
  detail: string;
  status: 'done' | 'active' | 'pending';
  targetView: WorkbenchView;
}

/**
 * Derive the five-stage factory progression from the active run snapshot.
 */
export function derivePipelineStages(run: RunSnapshot | null): PipelineStageState[] {
  if (!run) {
    return [
      { id: 'decide', number: '01', label: 'Decide', detail: '.factory/ tradeoffs', status: 'active', targetView: 'decisions' },
      { id: 'enforce', number: '02', label: 'Enforce', detail: 'Owner checks', status: 'pending', targetView: 'decisions' },
      { id: 'split', number: '03', label: 'Split', detail: 'Blind A/B build', status: 'pending', targetView: 'review' },
      { id: 'land', number: '04', label: 'Land', detail: 'Human SHA gate', status: 'pending', targetView: 'review' },
      { id: 'improve', number: '05', label: 'Improve', detail: 'Skill trials', status: 'pending', targetView: 'improve' },
    ];
  }

  const passingCount = (run.candidates.A.passed ? 1 : 0) + (run.candidates.B.passed ? 1 : 0);
  const splitDone = run.reviewerCount >= 2;
  const landed = Boolean(run.landed);

  return [
    {
      id: 'decide',
      number: '01',
      label: 'Decide',
      detail: `Base ${run.shortBase}`,
      status: 'done',
      targetView: 'decisions',
    },
    {
      id: 'enforce',
      number: '02',
      label: 'Enforce',
      detail: `${passingCount}/2 passing`,
      status: passingCount > 0 ? 'done' : 'active',
      targetView: 'decisions',
    },
    {
      id: 'split',
      number: '03',
      label: 'Split',
      detail: `Round ${run.round} · ${run.reviewerCount} reviews`,
      status: splitDone ? 'done' : 'active',
      targetView: 'review',
    },
    {
      id: 'land',
      number: '04',
      label: 'Land',
      detail: landed ? `Landed ${run.landed?.side}` : 'Awaiting SHA',
      status: landed ? 'done' : splitDone ? 'active' : 'pending',
      targetView: 'review',
    },
    {
      id: 'improve',
      number: '05',
      label: 'Improve',
      detail: landed ? 'Ready for trial' : 'After landing',
      status: landed ? 'active' : 'pending',
      targetView: 'improve',
    },
  ];
}

export interface PaletteCommandItem {
  id: string;
  title: string;
  category: string;
  keywords: string;
  shortcut?: string;
}

export function filterPaletteCommands<T extends PaletteCommandItem>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (item) =>
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.keywords.toLowerCase().includes(q),
  );
}

export interface CodeModeTraceSummary {
  steps: number;
  maxDepth: number;
  subagentCalls: number;
  withinCeiling: boolean;
}

export function summarizeCodeModeTrace(
  events: CodeModeTraceEvent[],
  depthCeiling: number,
): CodeModeTraceSummary {
  const maxDepth = events.reduce((max, ev) => (ev.depth > max ? ev.depth : max), 0);
  const subagentCalls = events.filter((ev) => ev.kind === 'subagent_call').length;
  return {
    steps: events.length,
    maxDepth,
    subagentCalls,
    withinCeiling: maxDepth <= depthCeiling,
  };
}

/**
 * Derive a deterministic topic branch name matching docs/collaboration.md:
 * codex/<slug>, opencode/<slug>, or factory/<slug>.
 */
export function slugifyBranchName(
  title: string,
  lane: PullRequestLane,
): string {
  const prefix = lane === 'codex' ? 'codex' : lane === 'opencode-v2' ? 'opencode' : 'factory';
  const rawSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  let slug = rawSlug;
  if (rawSlug.length > 48) {
    const cut = rawSlug.slice(0, 48);
    const lastDash = cut.lastIndexOf('-');
    slug = (lastDash > 16 ? cut.slice(0, lastDash) : cut).replace(/-+$/g, '');
  }
  return `${prefix}/${slug || 'scoped-change'}`;
}

export interface PullRequestPacket {
  branch: string;
  prTitle: string;
  prBody: string;
  gitCommands: string;
  ghCommand: string;
}

/**
 * Build a human-gated Pull Request packet aligned with .github/PULL_REQUEST_TEMPLATE.md.
 * Generates local git branch and copyable gh pr create commands—never pushes automatically.
 */
export function buildPullRequestPacket(
  draft: HandoffDraft,
  options?: { baseSha?: string; headSha?: string; dismissedCount?: number },
): PullRequestPacket {
  const prTitle = draft.title.trim().replace(/[\r\n]+/g, ' ') || 'Implement scoped factory improvement';
  const branch = slugifyBranchName(prTitle, draft.owner);
  const slice = draft.slice.trim() || 'factory/';
  const baseSha = options?.baseSha?.trim() || '<base-sha>';
  const headNote = options?.headSha?.trim()
    ? ` (landed candidate \`${options.headSha.trim().slice(0, 12)}\`)`
    : '';
  const dismissedLine =
    options?.dismissedCount && options.dismissedCount > 0
      ? `${options.dismissedCount} finding(s) documented with non-reproduction evidence in landed.json`
      : 'none';

  const laneLabel = {
    codex: 'Codex',
    'opencode-v2': 'OpenCode v2 Code Mode',
    'paired-ab': 'Paired Blind A/B (Codex + OpenCode v2)',
  }[draft.owner];

  const criteriaLines = draft.criteria
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `- [ ] ${line}`);

  const prBody = [
    '## Summary',
    '',
    `- **Slice**: \`${slice}\``,
    `- **Lane**: ${laneLabel}`,
    `- **Goal**: ${draft.goal.trim() || 'Deliver a reliable, reversible change verified by owner checks.'}`,
    `- **Scope**: ${draft.scope.trim() || slice}`,
    `- **Baseline**: ${draft.evidence.trim() || "Record a reproduction before review."}`,
    `- **Base commit**: \`${baseSha}\`${headNote}`,
    '',
    '## Verification Evidence',
    '',
    '- [ ] `python -B -m unittest discover -s tests -v` passed',
    '- [ ] `python -B examples/queue/mutations.py` caught 5/5 regressions',
    '- [ ] If workbench/plugin files changed: `npm run lint`, `npm test`, and `npm run build` passed',
    '- [ ] If the OpenCode profile changed: `python -B scripts/smoke_opencode.py` passed or the reason for skipping it is documented',
    `- [ ] Scoped check command: \`${draft.checkCommand.trim() || 'python -B -m unittest discover -s tests -v'}\``,
    ...(criteriaLines.length > 0 ? ['', '### Acceptance Criteria', '', ...criteriaLines] : []),
    '',
    '## Blind Review & Findings',
    '',
    '- Reviewer findings reproduced: <record after review>',
    `- Dismissed findings (with non-reproduction evidence): ${dismissedLine}`,
    '',
    '## Trust & Protected Paths',
    '',
    '- [ ] Does not commit run directories, generated patches, `.jsonl` traces, or provider keys',
    '- [ ] Preserves `python -m factory demo` offline with Python stdlib + Git',
    '- [ ] Protected paths (`.factory/`, `.github/workflows/`) untouched unless explicitly approved by the repo owner',
    '- [ ] Human owner reviewed diff and approved merge (no automated landing)',
    '',
  ].join('\n');

  // POSIX shell examples. Keep checks in the PR body for separate inspection.
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const safeTitle = quote(prTitle);
  // Legacy drafts and seed examples stored a comma-delimited slice only.
  const paths = (draft.paths ?? slice.split(',')).map((part) => part.trim()).filter(Boolean).map(quote);
  const gitCommands = [
    `git switch -c ${branch}`,
    '# Implement the change and run the checks in the PR body.',
    `git --literal-pathspecs add -- ${paths.join(' ')}`,
    'git diff --cached',
    `# After reviewing the staged changes: git commit -m ${safeTitle}`,
    `# After owner approval: git push -u origin ${branch}`,
  ].join('\n');

  const ghCommand = [
    '# Once authorized to publish, save the reviewed PR body in ../pr-body.md.',
    `gh pr create --draft \\`,
    `  --base main \\`,
    `  --head ${branch} \\`,
    `  --title ${safeTitle} \\`,
    `  --body-file ../pr-body.md`,
  ].join('\n');

  return {
    branch,
    prTitle,
    prBody,
    gitCommands,
    ghCommand,
  };
}

export interface PatchStats {
  fileCount: number;
  additions: number;
  deletions: number;
  files: string[];
}

/**
 * Summarize changed file count and line deltas for display above the human SHA gate.
 */
export function summarizePatchStats(patch: string): PatchStats {
  const parsed = parseUnifiedDiff(patch);
  return {
    fileCount: parsed.length,
    additions: parsed.reduce((sum, file) => sum + file.additions, 0),
    deletions: parsed.reduce((sum, file) => sum + file.deletions, 0),
    files: parsed.map((file) => file.path),
  };
}

export interface TraceFilterOptions {
  minDepth: number;
  kind: 'all' | CodeModeTraceEvent['kind'];
}

/**
 * Filter Code Mode and RLM trace events by minimum recursion depth and event kind.
 */
export function filterCodeModeTrace(
  events: CodeModeTraceEvent[],
  filter: TraceFilterOptions,
): CodeModeTraceEvent[] {
  return events.filter((ev) => {
    if (ev.depth < filter.minDepth) return false;
    if (filter.kind !== 'all' && ev.kind !== filter.kind) return false;
    return true;
  });
}
