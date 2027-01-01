import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHandoffBrief,
  buildPullRequestPacket,
  derivePipelineStages,
  describeRlmDepth,
  evaluateLandingGate,
  filterCodeModeTrace,
  filterPaletteCommands,
  parseUnifiedDiff,
  readDraftQueue,
  saveDraftQueue,
  slugifyBranchName,
  summarizeCodeModeTrace,
  summarizePatchStats,
  validateBallot,
} from './factoryLogic';
import type { CandidateSnapshot, RunSnapshot } from './types';

const SAMPLE_PATCH = `diff --git a/scheduler.py b/scheduler.py
index 1234567..abcdef0 100644
--- a/scheduler.py
+++ b/scheduler.py
@@ -1,6 +1,6 @@
 """Select jobs for a worker pool with three slots."""
 
 
 def next_batch(waiting: list[str], running: int) -> list[str]:
-    return waiting[:3]
+    return waiting[:max(0, 3 - running)]
`;

function makeCandidate(overrides: Partial<CandidateSnapshot> = {}): CandidateSnapshot {
  return {
    side: 'A',
    sha: 'abcdef1234567890abcdef1234567890abcdef12',
    shortSha: 'abcdef123456',
    passed: true,
    patch: SAMPLE_PATCH,
    log: 'OK',
    reviews: ['fixture/one', 'fixture/two'].map((model) => ({
      model, sha: 'abcdef1234567890abcdef1234567890abcdef12', summary: 'Checked', bugs: [],
    })),
    bugs: [],
    ...overrides,
  };
}

test('parseUnifiedDiff extracts file path, counts, and line numbers', () => {
  const files = parseUnifiedDiff(SAMPLE_PATCH);
  assert.equal(files.length, 1);
  assert.equal(files[0].path, 'scheduler.py');
  assert.equal(files[0].additions, 1);
  assert.equal(files[0].deletions, 1);

  const delLine = files[0].lines.find((l) => l.kind === 'del');
  const addLine = files[0].lines.find((l) => l.kind === 'add');
  assert.equal(delLine?.oldLine, 5);
  assert.equal(delLine?.newLine, null);
  assert.equal(addLine?.oldLine, null);
  assert.equal(addLine?.newLine, 5);
});

test('evaluateLandingGate enforces fail-closed checks, bug dismissals, and exact 12-char SHA', () => {
  const passing = makeCandidate();

  const wrongSha = evaluateLandingGate({
    candidate: passing,
    reviewerCount: 2,
    repoClean: true,
    baseMatchesHead: true,
    alreadyLanded: false,
    dismissedReasons: [],
    typedSha: 'abcdef12345',
  });
  assert.equal(wrongSha.ready, false);
  assert.match(wrongSha.blockers[0], /exact 12-character commit SHA/);

  const exactSha = evaluateLandingGate({
    candidate: passing,
    reviewerCount: 2,
    repoClean: true,
    baseMatchesHead: true,
    alreadyLanded: false,
    dismissedReasons: [],
    typedSha: 'abcdef123456',
  });
  assert.equal(exactSha.ready, true);
  assert.deepEqual(exactSha.blockers, []);

  const withBug = makeCandidate({
    bugs: [{ steps: 'next_batch([1, 2], 4)', expected: '[]', actual: '[1]' }],
  });
  const missingReason = evaluateLandingGate({
    candidate: withBug,
    reviewerCount: 2,
    repoClean: true,
    baseMatchesHead: true,
    alreadyLanded: false,
    dismissedReasons: ['   '],
    typedSha: 'abcdef123456',
  });
  assert.equal(missingReason.ready, false);
  assert.match(missingReason.blockers[0], /reported finding/);

  const failedChecks = evaluateLandingGate({
    candidate: makeCandidate({ passed: false }),
    reviewerCount: 2,
    repoClean: true,
    baseMatchesHead: true,
    alreadyLanded: false,
    dismissedReasons: [],
    typedSha: 'abcdef123456',
  });
  assert.equal(failedChecks.ready, false);
  assert.match(failedChecks.blockers[0], /failed owner checks/);
});

test('stale or duplicate reviews block demo approval even with the right SHA', () => {
  const candidate = makeCandidate();
  const gate = () => evaluateLandingGate({
    candidate, reviewerCount: 2, repoClean: true, baseMatchesHead: true,
    alreadyLanded: false, dismissedReasons: [], typedSha: candidate.shortSha,
  });
  candidate.reviews[1].sha = '0'.repeat(40);
  assert.equal(gate().ready, false);
  candidate.reviews[1].sha = candidate.sha;
  candidate.reviews[1].model = candidate.reviews[0].model + '#high';
  assert.equal(gate().ready, false);
  candidate.reviews[1].model = 'fixture/two';
  candidate.shortSha = '000000000000';
  assert.equal(gate().ready, false);
  candidate.shortSha = candidate.sha.slice(0, 12);
  candidate.reviews[1].summary = '   ';
  assert.equal(gate().ready, false);
  candidate.reviews[1].summary = 'Checked';
  const reviews = candidate.reviews;
  candidate.reviews = [];
  assert.equal(gate().ready, false);
  candidate.sha = candidate.shortSha;
  candidate.reviews = reviews.map((review) => ({ ...review, sha: candidate.sha }));
  assert.equal(gate().ready, false);
});

test('describeRlmDepth distinguishes default, balanced, and deep RLM ceilings', () => {
  assert.equal(describeRlmDepth(2).tier, 'conservative');
  assert.equal(describeRlmDepth(5).tier, 'balanced');
  assert.equal(describeRlmDepth(10).tier, 'deep-rlm');
});

test('validateBallot detects missing votes and accepts complete ballots', () => {
  assert.deepEqual(validateBallot({ '001': 'A', '002': null }), {
    complete: false,
    missingIds: ['002'],
  });
  assert.deepEqual(validateBallot({ '001': 'A', '002': 'tie' }), {
    complete: true,
    missingIds: [],
  });
});

test('buildHandoffBrief includes required Acceptance criteria section for factory start', () => {
  const brief = buildHandoffBrief({
    title: 'Add dry-run summary output',
    owner: 'paired-ab',
    slice: 'factory/pipeline.py',
    goal: 'Show diff stats before landing.',
    evidence: 'Long diffs hide protected path checks.',
    scope: 'Only factory/pipeline.py and tests/test_pipeline.py.',
    criteria: ['Prints exact file count', 'Zero behavior change on failed checks'],
    checkCommand: 'python -B -m unittest discover -s tests -v',
  });

  assert.match(brief, /^# Add dry-run summary output/);
  assert.match(brief, /## Acceptance criteria/);
  assert.match(brief, /Prints exact file count/);
  assert.match(brief, /anonymous A\/B diffs/);
  assert.match(brief, /tested commit SHA/);
  assert.match(brief, /Leave approval to the owner/);
});

test('derivePipelineStages advances Land to active when blind reviews complete and to done when landed', () => {
  const baseRun: RunSnapshot = {
    id: 'queue-1',
    title: 'Fix queue',
    branch: 'main',
    base: '1111111111111111111111111111111111111111',
    shortBase: '111111111111',
    currentHead: '1111111111111111111111111111111111111111',
    currentBranch: 'main',
    repoClean: true,
    round: 1,
    brief: '',
    candidates: {
      A: makeCandidate({ side: 'A', passed: true }),
      B: makeCandidate({ side: 'B', passed: false }),
    },
    reviewerCount: 2,
    landed: null,
    finalLog: '',
    createdAt: 0,
  };

  const pendingStages = derivePipelineStages(baseRun);
  assert.equal(pendingStages.find((s) => s.id === 'split')?.status, 'done');
  assert.equal(pendingStages.find((s) => s.id === 'land')?.status, 'active');

  const landedStages = derivePipelineStages({
    ...baseRun,
    landed: { base: baseRun.base, sha: baseRun.candidates.A.sha, side: 'A', dismissed: [] },
  });
  assert.equal(landedStages.find((s) => s.id === 'land')?.status, 'done');
  assert.equal(landedStages.find((s) => s.id === 'improve')?.status, 'active');
});

test('filterPaletteCommands matches across title, category, and keywords', () => {
  const cmds = [
    { id: '1', title: 'Run Owner Verification', category: 'Enforce', keywords: 'unittest mutations' },
    { id: '2', title: 'Open Desktop Plugin', category: 'Extension', keywords: 'plugin.toml gui' },
  ];
  assert.equal(filterPaletteCommands(cmds, 'mutations').length, 1);
  assert.equal(filterPaletteCommands(cmds, 'plugin.toml')[0].id, '2');
  assert.equal(filterPaletteCommands(cmds, '').length, 2);
});

test('summarizeCodeModeTrace checks recursion depth ceiling accurately', () => {
  const events = [
    { id: '1', step: 1, depth: 0, kind: 'codemode_repl' as const, title: 'Read', snippet: '', outcome: '' },
    { id: '2', step: 2, depth: 3, kind: 'subagent_call' as const, title: 'Child', snippet: '', outcome: '' },
  ];
  assert.deepEqual(summarizeCodeModeTrace(events, 10), {
    steps: 2,
    maxDepth: 3,
    subagentCalls: 1,
    withinCeiling: true,
  });
  assert.equal(summarizeCodeModeTrace(events, 2).withinCeiling, false);
});

test('slugifyBranchName maps collaboration lanes to clean topic branch prefixes', () => {
  assert.equal(slugifyBranchName('Add Diff Summary Line!', 'codex'), 'codex/add-diff-summary-line');
  assert.equal(
    slugifyBranchName('Upgrade Code Mode Trace Panel', 'opencode-v2'),
    'opencode/upgrade-code-mode-trace-panel',
  );
  assert.equal(slugifyBranchName('   ', 'paired-ab'), 'factory/scoped-change');
});

test('unreadable drafts recover on explicit save and still respect a newer tab', () => {
  for (const original of ['{', '{}', 'null']) {
    const data = new Map([['queue', original]]);
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    };
    const { raw, items, damaged } = readDraftQueue(original, () => ['example']);
    assert.deepEqual(items, ['example']);
    assert.equal(data.size, 1);
    data.set('queue', '[]');
    assert.equal(saveDraftQueue(storage, 'queue', raw, '["old"]', damaged), false);
    assert.equal(data.size, 1);
    data.set('queue', original);
    assert.equal(saveDraftQueue(storage, 'queue', raw, '["new"]', damaged), true);
    assert.equal(data.get('queue'), '["new"]');
    assert.deepEqual([...data.values()], ['["new"]', original]);
  }
});

test('a stale queue cannot restore deleted drafts or overwrite retired drafts', () => {
  const retired = { id: 'retired', lane: 'archived' };
  const before = JSON.stringify([retired, { id: 'removed' }]);
  let stored = before;
  const storage = {
    getItem: () => stored,
    setItem: (_key: string, value: string) => { stored = value; },
  };
  assert.equal(saveDraftQueue(storage, 'queue', before, JSON.stringify([retired])), true);
  assert.equal(saveDraftQueue(storage, 'queue', before, before), false);
  assert.deepEqual(JSON.parse(stored), [retired]);
  stored = '[]';
  assert.equal(saveDraftQueue(storage, 'queue', before, before), false);
  assert.equal(stored, '[]');
});

test('Codex handoffs keep the scoped check in the review body and quote each path', () => {
  const draft = {
    title: "Handle workers' status",
    owner: 'codex' as const,
    slice: 'src/a b.ts, src/c.ts',
    goal: 'Report pending work.',
    evidence: 'Pending work was hidden.',
    scope: 'UI only.',
    criteria: ['Show queued work'],
    checkCommand: 'npm test',
  };
  const packet = buildPullRequestPacket(draft);
  assert.match(buildHandoffBrief(draft), /Assign Codex/);
  assert.equal(packet.branch, 'codex/handle-workers-status');
  assert.match(packet.prBody, /Codex/);
  assert.match(packet.prBody, /npm test/);
  assert.doesNotMatch(packet.gitCommands, /npm test/);
  assert.match(packet.gitCommands, /'src\/a b.ts' 'src\/c.ts'/);
  const paths = ['src/a,b.ts', 'src/with space,c.ts'];
  const saved = JSON.parse(JSON.stringify({ ...draft, paths, slice: paths.join(', ') }));
  const command = buildPullRequestPacket(saved).gitCommands.split('\n').find((line) => line.includes(' add -- '));
  assert.equal(command, "git --literal-pathspecs add -- 'src/a,b.ts' 'src/with space,c.ts'");
  assert.match(packet.ghCommand, /gh pr create --draft/);
  assert.doesNotMatch(packet.gitCommands, /^git (push|commit)/m);
  assert.ok(packet.ghCommand.includes("--title 'Handle workers'\\'' status'"));
});

test('buildPullRequestPacket generates template-compliant PR body and human-gated commands', () => {
  const packet = buildPullRequestPacket(
    {
      title: 'Clamp negative worker slots in queue scheduler',
      owner: 'codex',
      slice: 'examples/queue/project/scheduler.py',
      goal: 'Prevent negative slicing when running exceeds pool size.',
      evidence: 'next_batch([1, 2], 4) returned [1] instead of [].',
      scope: 'Keep stdlib-only and leave .factory/ untouched.',
      criteria: ['next_batch([1, 2], 4) == []', 'All 5/5 mutations caught'],
      checkCommand: 'python -B -m unittest discover -s tests -v',
    },
    {
      baseSha: '111111111111',
      headSha: 'abcdef1234567890',
      dismissedCount: 1,
    },
  );

  assert.equal(packet.branch, 'codex/clamp-negative-worker-slots-in-queue-scheduler');
  assert.match(packet.prBody, /## Summary/);
  assert.match(packet.prBody, /## Verification Evidence/);
  assert.match(packet.prBody, /## Blind Review & Findings/);
  assert.match(packet.prBody, /## Trust & Protected Paths/);
  assert.match(packet.prBody, /abcdef123456/);
  assert.match(packet.prBody, /1 finding\(s\) documented/);
  assert.match(packet.gitCommands, /git switch -c codex\/clamp-negative-worker-slots-in-queue-scheduler/);
  assert.match(packet.ghCommand, /gh pr create/);
  assert.match(packet.ghCommand, /--base main/);
});

test('summarizePatchStats reports exact file count and insertion/deletion totals', () => {
  assert.deepEqual(summarizePatchStats(SAMPLE_PATCH), {
    fileCount: 1,
    additions: 1,
    deletions: 1,
    files: ['scheduler.py'],
  });
  assert.deepEqual(summarizePatchStats(''), {
    fileCount: 0,
    additions: 0,
    deletions: 0,
    files: [],
  });
});

test('filterCodeModeTrace filters by minimum depth and event kind', () => {
  const events = [
    { id: '1', step: 1, depth: 0, kind: 'codemode_repl' as const, title: 'Read', snippet: '', outcome: '' },
    { id: '2', step: 2, depth: 1, kind: 'subagent_call' as const, title: 'Child 1', snippet: '', outcome: '' },
    { id: '3', step: 3, depth: 3, kind: 'subagent_call' as const, title: 'Child 3', snippet: '', outcome: '' },
    { id: '4', step: 4, depth: 0, kind: 'blind_review' as const, title: 'Review', snippet: '', outcome: '' },
  ];

  assert.equal(filterCodeModeTrace(events, { minDepth: 0, kind: 'all' }).length, 4);
  assert.deepEqual(
    filterCodeModeTrace(events, { minDepth: 1, kind: 'all' }).map((e) => e.id),
    ['2', '3'],
  );
  assert.deepEqual(
    filterCodeModeTrace(events, { minDepth: 2, kind: 'subagent_call' }).map((e) => e.id),
    ['3'],
  );
  assert.deepEqual(
    filterCodeModeTrace(events, { minDepth: 0, kind: 'blind_review' }).map((e) => e.id),
    ['4'],
  );
});
