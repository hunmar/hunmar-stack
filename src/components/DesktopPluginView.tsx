import { useState } from 'react';
import { Check, Copy, Layers, PanelLeft, ShieldAlert } from 'lucide-react';
import type { OverviewData } from '../lib/types';

interface DesktopPluginViewProps {
  overview: OverviewData | null;
}

const PLUGIN_FILE_LIST = [
  { path: 'plugins/hunmar-desktop/gui/plugin.toml', label: 'gui/plugin.toml' },
  { path: 'plugins/hunmar-desktop/package.json', label: 'package.json' },
  { path: 'plugins/hunmar-desktop/gui/init.ts', label: 'gui/init.ts' },
  { path: 'plugins/hunmar-desktop/src/index.ts', label: 'src/index.ts' },
] as const;

const INSTALL_SNIPPET = `{
  "plugins": ["./plugins/hunmar-desktop"]
}`;

export function DesktopPluginView({ overview }: DesktopPluginViewProps) {
  const [activeFile, setActiveFile] = useState<string>(PLUGIN_FILE_LIST[0].path);
  const [copiedInstall, setCopiedInstall] = useState(false);

  async function copyInstall() {
    try {
      await navigator.clipboard.writeText(INSTALL_SNIPPET);
      setCopiedInstall(true);
      setTimeout(() => setCopiedInstall(false), 1800);
    } catch {
      setCopiedInstall(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Architecture Overview */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              OpenCode Desktop Plugin (<code className="font-mono text-base font-medium">opencode-hunmar-desktop</code>)
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Targets OpenCode Desktop v2.2+ via the{' '}
              <code className="font-mono text-xs">./gui-experimental</code> export and{' '}
              <code className="font-mono text-xs">gui/plugin.toml</code> manifest. Embeds the
              blind A/B review dock and Code Mode depth inspector directly inside the Desktop app
              while preserving the human-only SHA landing gate.
            </p>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] p-3.5 text-xs space-y-2 shrink-0 w-full lg:w-auto lg:min-w-[260px]">
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Enable in OpenCode Desktop
              </span>
              <button
                type="button"
                onClick={copyInstall}
                className="inline-flex items-center gap-1 text-[#1E3A8A] dark:text-blue-400 font-medium hover:underline cursor-pointer"
              >
                {copiedInstall ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedInstall ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="font-mono text-slate-700 dark:text-slate-300">{INSTALL_SNIPPET}</pre>
          </div>
        </div>

        {/* Visual Anatomy of OpenCode Desktop Surfaces */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <PanelLeft className="h-4 w-4 text-slate-500" />
              <span>Sidebar: Factory Review Gate</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Mounts the Review & Land workbench at <code className="font-mono">?view=review</code>{' '}
              so operators inspect anonymous diffs and test logs without switching to a terminal.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Layers className="h-4 w-4 text-slate-500" />
              <span>Inspector: Code Mode & RLM Depth</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Surfaces active experimental flags (<code className="font-mono">full_codemode</code>,{' '}
              <code className="font-mono">codemode_repl</code>,{' '}
              <code className="font-mono">subagent_depth: 10</code>) alongside builder step caps.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <ShieldAlert className="h-4 w-4 text-slate-500" />
              <span>Server Guard Hook (<code className="font-mono text-xs">src/index.ts</code>)</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Enforces tool-free reviews, blocks builder writes to{' '}
              <code className="font-mono">.factory/*</code> and{' '}
              <code className="font-mono">.github/workflows/*</code>, and caps subagent depth.
            </p>
          </div>
        </div>
      </section>

      {/* Live Plugin Source Inspector */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 max-w-full overflow-x-auto">
            {PLUGIN_FILE_LIST.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setActiveFile(file.path)}
                className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFile === file.path
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {file.label}
              </button>
            ))}
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{activeFile}</span>
        </div>

        <pre className="p-5 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed max-h-[520px]">
          {overview?.plugins[activeFile] || 'Loading plugin file...'}
        </pre>
      </section>
    </div>
  );
}
