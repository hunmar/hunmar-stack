import type { BugFinding, CandidateSnapshot } from './types';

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
  if (!params.candidate.passed) {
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

  if (params.typedSha.trim() !== params.candidate.shortSha) {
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

export interface HandoffDraft {
  title: string;
  owner: 'codex' | 'gemini' | 'opencode-v2' | 'paired-ab';
  slice: string;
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
    gemini: 'Assign Gemini a separate checkout. Keep changes minimal and reversible.',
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
