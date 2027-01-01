import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Command,
  FileCheck2,
  GitCompareArrows,
  GitFork,
  Menu,
  Moon,
  PanelRight,
  Play,
  Plug,
  Scale,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { CollaborationView } from './components/CollaborationView';
import { CommandPalette, type PaletteAction } from './components/CommandPalette';
import { DecideEnforceView } from './components/DecideEnforceView';
import { DesktopInspectorRail } from './components/DesktopInspectorRail';
import { DesktopPluginView } from './components/DesktopPluginView';
import { ImproveTrialsView } from './components/ImproveTrialsView';
import { OpenCodeView } from './components/OpenCodeView';
import { ReviewLandView } from './components/ReviewLandView';
import { api } from './lib/api';
import type {
  OpenCodeConfig,
  OverviewData,
  RunSnapshot,
  RunSummary,
  VerificationResult,
  WorkbenchView,
} from './lib/types';

const NAV_ITEMS: Array<{
  id: WorkbenchView;
  label: string;
  stage: string;
  icon: typeof GitCompareArrows;
}> = [
  { id: 'review', label: 'Review & Land', stage: 'Temporary demo', icon: GitCompareArrows },
  { id: 'decisions', label: 'Decide & Enforce', stage: 'Decide · Enforce', icon: FileCheck2 },
  { id: 'opencode', label: 'OpenCode v2', stage: 'Code Mode · RLM', icon: SlidersHorizontal },
  { id: 'desktop-plugin', label: 'Desktop Plugin', stage: 'GUI Extension', icon: Plug },
  { id: 'collaboration', label: 'Collaboration', stage: 'Agent handoff', icon: GitFork },
  { id: 'improve', label: 'Skill Trials', stage: 'Improve', icon: Scale },
];

function getInitialView(): WorkbenchView {
  const params = new URLSearchParams(window.location.search);
  const v = params.get('view');
  if (
    v === 'review' ||
    v === 'decisions' ||
    v === 'opencode' ||
    v === 'desktop-plugin' ||
    v === 'collaboration' ||
    v === 'improve'
  ) {
    return v;
  }
  return 'review';
}

export function App() {
  const [view, setView] = useState<WorkbenchView>(getInitialView);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('hunmar-theme') === 'dark';
  });

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [activeRun, setActiveRun] = useState<RunSnapshot | null>(null);
  const [loadingRun, setLoadingRun] = useState(true);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [updatingRun, setUpdatingRun] = useState(false);
  const busy = loadingRun || creatingDemo || updatingRun;
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add('dark');
      window.localStorage.setItem('hunmar-theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('hunmar-theme', 'light');
    }
  }, [dark]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshRuns = useCallback(async (selectId?: string) => {
    const { runs: list } = await api.listRuns();
    setRuns(list);
    const targetId = selectId || list[0]?.id;
    if (targetId) {
      const snap = await api.getRun(targetId);
      setActiveRun(snap);
    } else {
      setActiveRun(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      setLoadingRun(true);
      setBannerError(null);
      try {
        const [ov, listRes] = await Promise.all([api.getOverview(), api.listRuns()]);
        if (cancelled) return;
        setOverview(ov);

        if (listRes.runs.length > 0) {
          setRuns(listRes.runs);
          const snap = await api.getRun(listRes.runs[0].id);
          if (!cancelled) setActiveRun(snap);
        } else {
          const demoSnap = await api.createDemoRun('queue');
          if (cancelled) return;
          setActiveRun(demoSnap);
          const refreshed = await api.listRuns();
          if (!cancelled) setRuns(refreshed.runs);
        }
      } catch (err) {
        if (!cancelled) setBannerError((err as Error).message);
      } finally {
        if (!cancelled) setLoadingRun(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreateDemo = useCallback(async () => {
    if (busy) return;
    setCreatingDemo(true);
    setBannerError(null);
    try {
      const created = await api.createDemoRun('queue');
      setActiveRun(created);
      const { runs: updated } = await api.listRuns();
      setRuns(updated);
      setView('review');
    } catch (err) {
      setBannerError((err as Error).message);
    } finally {
      setCreatingDemo(false);
    }
  }, [busy]);

  const handleSelectRun = useCallback(async (id: string) => {
    if (busy) return;
    setLoadingRun(true);
    setBannerError(null);
    try {
      const snap = await api.getRun(id);
      setActiveRun(snap);
      setView('review');
    } catch (err) {
      setBannerError((err as Error).message);
    } finally {
      setLoadingRun(false);
    }
  }, [busy]);

  const handleLandCandidate = useCallback(
    async (payload: { side: 'A' | 'B'; confirmSha: string; dismissedReasons: string[] }) => {
      if (!activeRun || busy) return;
      setUpdatingRun(true);
      try {
        const updated = await api.landRun(activeRun.id, { ...payload, expectedRound: activeRun.round });
        setActiveRun(updated);
        await refreshRuns(updated.id);
      } finally {
        setUpdatingRun(false);
      }
    },
    [activeRun, busy, refreshRuns],
  );

  const handleRepairRound2 = useCallback(
    async (payload: { side: 'A' | 'B'; feedback: string }) => {
      if (!activeRun || busy) return;
      setUpdatingRun(true);
      try {
        const updated = await api.repairRound2(activeRun.id, payload);
        setActiveRun(updated);
        await refreshRuns(updated.id);
      } finally {
        setUpdatingRun(false);
      }
    },
    [activeRun, busy, refreshRuns],
  );

  const handleRunVerification = useCallback(async () => {
    setVerifying(true);
    setBannerError(null);
    try {
      const res = await api.runVerification();
      setVerification(res);
    } catch (err) {
      setBannerError((err as Error).message);
    } finally {
      setVerifying(false);
    }
  }, []);

  async function handleSaveDecision(filename: string, content: string) {
    const nextOverview = await api.saveDecision(filename, content);
    setOverview(nextOverview);
  }

  async function handleSaveOpenCode(config: OpenCodeConfig) {
    const nextOverview = await api.saveOpenCode(config);
    setOverview(nextOverview);
  }

  const paletteCommands = useMemo<PaletteAction[]>(
    () => [
      {
        id: 'action-new-demo',
        title: 'Start Offline Demo Run',
        category: 'Factory Run',
        keywords: 'demo queue split run new',
        run: () => void handleCreateDemo(),
      },
      {
        id: 'action-verify',
        title: 'Run Owner Verification & Mutations',
        category: 'Enforce',
        keywords: 'unittest mutations verify check tests',
        run: () => {
          setView('decisions');
          void handleRunVerification();
        },
      },
      ...NAV_ITEMS.map((item) => ({
        id: `nav-${item.id}`,
        title: `Open ${item.label}`,
        category: item.stage,
        keywords: `${item.label} ${item.stage} ${item.id}`,
        run: () => setView(item.id),
      })),
      {
        id: 'toggle-inspector',
        title: inspectorOpen ? 'Hide Desktop Inspector Rail' : 'Show Desktop Inspector Rail',
        category: 'OpenCode Desktop',
        keywords: 'inspector panel codemode rlm sidebar',
        run: () => setInspectorOpen((prev) => !prev),
      },
      {
        id: 'toggle-theme',
        title: dark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        category: 'Appearance',
        keywords: 'theme light dark mode',
        run: () => setDark((prev) => !prev),
      },
    ],
    [dark, handleCreateDemo, handleRunVerification, inspectorOpen],
  );

  const activeNav = NAV_ITEMS.find((item) => item.id === view) ?? NAV_ITEMS[0];
  const depthCeiling = Number(overview?.opencode?.experimental?.subagent_depth ?? 10);

  return (
    <div className="min-h-screen flex overflow-x-clip bg-[#FAFAFA] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:overflow-y-auto lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Hunmar Stack
          </span>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Command className="h-3 w-3" />
            <span>K</span>
          </button>
        </div>

        <nav aria-label="Factory stages" className="px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-white font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#1E3A8A] dark:text-blue-400' : ''
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Recent Runs Session Rail */}
        <div className="flex-1 overflow-y-auto px-3 pt-2 pb-4 border-t border-slate-100 dark:border-slate-800/80">
          <div className="px-2 pb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Recent demo runs
          </div>
          <div className="space-y-1">
            {runs.slice(0, 6).map((run) => {
              const isCurrent = activeRun?.id === run.id && view === 'review';
              return (
                <button
                  key={run.id}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelectRun(run.id)}
                  className={`w-full text-left rounded-md px-2.5 py-2 transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="text-xs font-medium truncate">{run.title}</div>
                  <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    R{run.round} · {run.landed ? `Landed ${run.landed.side}` : 'Pending SHA'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <button
            type="button"
            onClick={() => setInspectorOpen((prev) => !prev)}
            className="hidden xl:inline-flex w-full items-center justify-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <PanelRight className="h-3.5 w-3.5" />
            <span>{inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}</span>
          </button>
          <button
            type="button"
            onClick={() => setDark((prev) => !prev)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{dark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-[80vw] flex flex-col bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="text-base font-bold tracking-tight">Hunmar Stack</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label="Mobile factory stages" className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm ${
                      active
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 font-medium'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPaletteOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <Command className="h-3.5 w-3.5" />
                <span>Command Palette</span>
              </button>
              <button
                type="button"
                onClick={() => setDark((prev) => !prev)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{dark ? 'Light Mode' : 'Dark Mode'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Center Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-xs px-4 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:inline">
                hunmar-stack
              </span>
              <span className="text-slate-400 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNav.label}
              </span>
              <span className="text-slate-400 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden md:inline whitespace-nowrap">
                {activeNav.stage}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCreateDemo}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {creatingDemo ? 'Running Demo...' : 'New Demo Run'}
          </button>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1360px] w-full mx-auto">
          {bannerError && (
            <div
              role="alert"
              className="mb-6 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-4"
            >
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="font-medium underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {view === 'review' && (
            <ReviewLandView
              key={activeRun && [activeRun.id, activeRun.round, activeRun.candidates.A.sha, activeRun.candidates.B.sha].join('/')}
              runs={runs}
              activeRun={activeRun}
              busy={busy}
              loadingRun={loadingRun}
              creatingDemo={creatingDemo}
              depthCeiling={depthCeiling}
              onNavigate={setView}
              onSelectRun={handleSelectRun}
              onCreateDemo={handleCreateDemo}
              onLandCandidate={handleLandCandidate}
              onRepairRound2={handleRepairRound2}
            />
          )}

          {view === 'decisions' && (
            <DecideEnforceView
              overview={overview}
              verification={verification}
              verifying={verifying}
              onRunVerification={handleRunVerification}
              onSaveDecision={handleSaveDecision}
            />
          )}

          {view === 'opencode' && (
            <OpenCodeView config={overview?.opencode ?? null} onSaveConfig={handleSaveOpenCode} />
          )}

          {view === 'desktop-plugin' && <DesktopPluginView overview={overview} />}

          {view === 'collaboration' && (
            <CollaborationView overview={overview} activeRun={activeRun} />
          )}

          {view === 'improve' && <ImproveTrialsView />}
        </main>
      </div>

      {/* Right Contextual OpenCode Desktop Inspector Rail */}
      <DesktopInspectorRail
        open={inspectorOpen}
        overview={overview}
        activeRun={activeRun}
        onClose={() => setInspectorOpen(false)}
        onNavigate={setView}
      />

      {/* Global Command Palette (⌘K / Ctrl+K) */}
      <CommandPalette
        open={paletteOpen}
        commands={paletteCommands}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}

export default App;
