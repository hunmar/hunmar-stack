import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHandoffBrief,
  describeRlmDepth,
  evaluateLandingGate,
  parseUnifiedDiff,
  validateBallot,
} from './factoryLogic';
import type { CandidateSnapshot } from './types';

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
