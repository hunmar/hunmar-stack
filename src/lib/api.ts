import type {
  OpenCodeConfig,
  OverviewData,
  PreparedTrial,
  RunSnapshot,
  RunSummary,
  ScoredTrial,
  SkillTrialTask,
  VerificationResult,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
  }
  return body as T;
}

export const api = {
  getOverview: () => request<OverviewData>('/api/overview'),
  listRuns: () => request<{ runs: RunSummary[] }>('/api/runs'),
  createDemoRun: (label = 'queue') =>
    request<RunSnapshot>('/api/runs/demo', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  getRun: (id: string) => request<RunSnapshot>(`/api/runs/${encodeURIComponent(id)}`),
  landRun: (id: string, payload: { side: 'A' | 'B'; expectedRound: number; confirmSha: string; dismissedReasons: string[] }) =>
    request<RunSnapshot>(`/api/runs/${encodeURIComponent(id)}/land`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  repairRound2: (id: string, payload: { side: 'A' | 'B'; feedback: string }) =>
    request<RunSnapshot>(`/api/runs/${encodeURIComponent(id)}/repair`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runVerification: () =>
    request<VerificationResult>('/api/verify', {
      method: 'POST',
    }),
  saveDecision: (filename: string, content: string) =>
    request<OverviewData>(`/api/decisions/${encodeURIComponent(filename)}`, {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),
  saveOpenCode: (config: OpenCodeConfig) =>
    request<OverviewData>('/api/opencode', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),
  prepareTrial: (payload: { current: string; candidate: string; tasks: SkillTrialTask[] }) =>
    request<PreparedTrial>('/api/improve/prepare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  scoreTrial: (trialId: string, votes: Record<string, 'A' | 'B' | 'tie'>) =>
    request<ScoredTrial>(`/api/improve/${encodeURIComponent(trialId)}/score`, {
      method: 'POST',
      body: JSON.stringify({ votes }),
    }),
};
