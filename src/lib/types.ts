export type WorkbenchView =
  | 'review'
  | 'decisions'
  | 'opencode'
  | 'desktop-plugin'
  | 'collaboration'
  | 'improve';

export interface BugFinding {
  steps: string;
  expected: string;
  actual: string;
}

export interface CandidateReview {
  model: string;
  sha: string;
  summary: string;
  bugs: BugFinding[];
}

export interface CandidateSnapshot {
  side: 'A' | 'B';
  sha: string;
  shortSha: string;
  passed: boolean;
  patch: string;
  log: string;
  reviews: CandidateReview[];
  bugs: BugFinding[];
  builder?: number;
}

export interface LandedRecord {
  base: string;
  sha: string;
  side: 'A' | 'B';
  dismissed: Array<{ bug: BugFinding; reason: string }>;
}

export interface CodeModeTraceEvent {
  id: string;
  step: number;
  depth: number;
  kind: 'codemode_repl' | 'subagent_call' | 'codemode_edit' | 'blind_review';
  title: string;
  snippet: string;
  outcome: string;
}

export interface RunSnapshot {
  id: string;
  title: string;
  branch: string;
  base: string;
  shortBase: string;
  currentHead: string;
  currentBranch: string;
  repoClean: boolean;
  round: number;
  availableRounds?: number[];
  brief: string;
  candidates: {
    A: CandidateSnapshot;
    B: CandidateSnapshot;
  };
  reviewerCount: number;
  landed: LandedRecord | null;
  finalLog: string;
  codeModeTrace?: CodeModeTraceEvent[];
  createdAt: number;
  cliOutput?: string;
}

export interface RunSummary {
  id: string;
  title: string;
  branch: string;
  shortBase: string;
  round: number;
  passingCount: number;
  landed: LandedRecord | null;
  createdAt: number;
}

export interface OpenCodeConfig {
  $schema?: string;
  plugins?: string[];
  share?: string;
  experimental: {
    full_codemode: boolean;
    codemode_repl: boolean;
    codemode_agents: boolean;
    subagent_depth: number;
    todo: boolean;
    artifacts: boolean;
    side_threads: boolean;
    [key: string]: boolean | number | string;
  };
  agents: {
    'factory-builder': {
      mode: string;
      description: string;
      system: string;
      steps: number;
      permissions: Array<{ action: string; resource: string; effect: string }>;
    };
    'factory-reviewer': {
      mode: string;
      description: string;
      system: string;
      permissions: Array<{ action: string; resource: string; effect: string }>;
    };
  };
}

export interface ChecksConfig {
  checks: string[][];
  protected: string[];
}

export interface GitEnvironmentStatus {
  isGitRepo: boolean;
  branch: string;
  head: string;
  hasRemote: boolean;
  ghInstalled: boolean;
}

export interface OverviewData {
  repoRoot: string;
  decisions: Record<string, string>;
  checksConfig: ChecksConfig;
  opencode: OpenCodeConfig;
  plugins: Record<string, string>;
  docs: Record<string, string>;
  runsRoot: string;
  gitStatus?: GitEnvironmentStatus;
}

export interface VerificationResult {
  unit: {
    passed: boolean;
    durationMs: number;
    count: number;
    tests: Array<{ name: string; suite: string; status: string }>;
    output: string;
  };
  mutations: {
    passed: boolean;
    durationMs: number;
    caught: number;
    total: number;
    items: Array<{ name: string; caughtBy: string[]; caught: boolean }>;
    output: string;
  };
  ranAt: number;
}

export interface SkillTrialTask {
  task: string;
  rubric: string;
  critical: boolean;
}

export interface PreparedTrial {
  id: string;
  items: Array<{
    id: string;
    task: string;
    rubric: string;
    critical: boolean;
    promptA: string;
    promptB: string;
    judgePrompt: string;
  }>;
  votes: Record<string, 'A' | 'B' | 'tie' | null>;
}

export interface ScoredTrial {
  id: string;
  wins: number;
  losses: number;
  ties: number;
  total: number;
  criticalLosses: string[];
  recommendAdopt: boolean;
  summary: string;
  breakdown: Array<{
    id: string;
    vote: string;
    candidateSide: 'A' | 'B';
    critical: boolean;
    outcome: 'candidate_win' | 'current_win' | 'tie';
  }>;
}

export type PullRequestLane = 'codex' | 'opencode-v2' | 'paired-ab';

export type PullRequestStatus =
  | 'draft'
  | 'checks_passing'
  | 'ready_for_human'
  | 'merged';

export interface PullRequestItem {
  id: string;
  title: string;
  branch: string;
  lane: PullRequestLane;
  slice: string;
  paths?: string[];
  status: PullRequestStatus;
  baseSha?: string;
  headSha?: string;
  goal: string;
  evidence: string;
  scope: string;
  criteria: string[];
  checkCommand: string;
  handoffNote: string;
  dismissedCount?: number;
  updatedAt: number;
}
