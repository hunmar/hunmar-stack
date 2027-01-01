import { Layers, ShieldCheck, X } from 'lucide-react';
import { summarizeCodeModeTrace } from '../lib/factoryLogic';
import type { OverviewData, RunSnapshot, WorkbenchView } from '../lib/types';

interface DesktopInspectorRailProps {
  open: boolean;
  overview: OverviewData | null;
  activeRun: RunSnapshot | null;
  onClose: () => void;
  onNavigate: (view: WorkbenchView) => void;
}

export function DesktopInspectorRail({
  open,
  overview,
  activeRun,
  onClose,
  onNavigate,
}: DesktopInspectorRailProps) {
  if (!open) return null;

  const exp = overview?.opencode?.experimental;
  const depthCeiling = Number(exp?.subagent_depth ?? 10);
  const trace = activeRun?.codeModeTrace ?? [];
  const summary = summarizeCodeModeTrace(trace, depthCeiling);
  const protectedPaths = overview?.checksConfig?.protected ?? [];

  return (
    <aside
      aria-label="OpenCode Desktop inspector"
      className="hidden xl:flex xl:flex-col xl:w-72 xl:shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
    >
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <Layers className="h-3.5 w-3.5 text-slate-500" />
          <span>Desktop Inspector</span>
        </div>
        <button
          type="button"
          aria-label="Close Desktop inspector"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6 text-xs">
        {/* Code Mode & RLM Depth */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">
              Code Mode & RLM Depth
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('opencode')}
              className="text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
            >
              Configure
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-b border-slate-100 dark:border-slate-800/80">
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">subagent_depth ceiling</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {depthCeiling}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Observed max depth</span>
              <span className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                {summary.maxDepth} / {depthCeiling}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">full_codemode</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {exp?.full_codemode ? 'on' : 'off'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">codemode_repl</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {exp?.codemode_repl ? 'on' : 'off'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">codemode_agents</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {exp?.codemode_agents ? 'on' : 'off'}
              </span>
            </div>
          </div>
        </section>

        {/* Plugin Trust Boundaries */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Active Guardrails</span>
          </div>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-400 leading-relaxed">
            <li>Builders isolated in fresh clones without remotes.</li>
            <li>Reviewers run tool-free on anonymous A/B packets.</li>
            <li>Landing requires human 12-char SHA confirmation.</li>
          </ul>

          <div className="pt-2 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Protected paths
            </div>
            <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5">
              <div>.factory/*</div>
              <div>.github/workflows/*</div>
              {protectedPaths.map((p) => (
                <div key={p}>{p}</div>
              ))}
            </div>
          </div>
        </section>

        {/* Desktop Plugin Bridge */}
        <section className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Desktop Extension
            </span>
            <button
              type="button"
              onClick={() => onNavigate('desktop-plugin')}
              className="text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
            >
              Inspect
            </button>
          </div>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            Manifest <code className="font-mono">plugins/hunmar-desktop/gui/plugin.toml</code>{' '}
            exports <code className="font-mono">./gui-experimental</code> for OpenCode Desktop v2.2+.
          </p>
        </section>
      </div>
    </aside>
  );
}
