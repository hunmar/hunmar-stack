import { useState } from 'react';
import { Check, Copy, Layers, PanelLeft, ShieldAlert } from 'lucide-react';
import type { OverviewData } from '../lib/types';

interface DesktopPluginViewProps {
  overview: OverviewData | null;
}

const PLUGIN_FILE_LIST = [
  { path: 'plugins/hunmar-desktop/gui/plugin.toml', label: 'gui/plugin.toml' },
  { path: 'plugins/hunmar-desktop/package.json', label: 'package.json' },
  { path: 'plugins/hunmar-desktop/gui/init.js', label: 'gui/init.js' },
  { path: 'plugins/hunmar-desktop/gui/data.js', label: 'gui/data.js' },
  { path: 'plugins/hunmar-desktop/gui/view.js', label: 'gui/view.js' },
] as const;

const DEMO_COMMAND = 'python -m factory demo .runs/queue-demo';

export function DesktopPluginView({ overview }: DesktopPluginViewProps) {
  const [activeFile, setActiveFile] = useState<string>(PLUGIN_FILE_LIST[0].path);
  const [copied, setCopied] = useState(false);

  async function copyDemo() {
    try {
      await navigator.clipboard.writeText(DEMO_COMMAND);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Architecture Overview */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Factory panel for OpenCode Desktop
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Open the repository root in OpenCode Desktop 2.7.0 and start a session.
              The project’s <code>opencode.json</code> already lists the local plugin.
              If prompted, review and enable <strong>Hunmar Stack Factory</strong>.
              The native panel needs no npm install or global configuration.
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              <code>hunmar-stack-desktop</code> · GUI contract 1.23 · <code>gui/init.js</code>
            </p>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] p-3.5 text-xs space-y-2 shrink-0 w-full lg:w-auto min-w-0">
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Try the panel from Terminal
              </span>
              <button
                type="button"
                onClick={copyDemo}
                className="inline-flex items-center gap-1 text-[#1E3A8A] dark:text-blue-400 font-medium hover:underline cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">{DEMO_COMMAND}</pre>
            <p className="text-slate-500 dark:text-slate-400">Use Python 3.11+, Git and a new run name.</p>
          </div>
        </div>

        {/* Visual Anatomy of OpenCode Desktop Surfaces */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <PanelLeft className="h-4 w-4 text-slate-500" />
              <span>Review with <code>/factory</code></span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Open the Factory panel and press Refresh. Choose a run from <code>.runs/</code> to
              compare A and B, read check logs and inspect review findings.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Layers className="h-4 w-4 text-slate-500" />
              <span>Open <code>/workbench</code></span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Start this optional app with <code>npm ci</code> and <code>npm run dev</code>.
              The command opens <code>http://127.0.0.1:3000</code> in your browser.
              Browser demos use a separate temporary directory.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <ShieldAlert className="h-4 w-4 text-slate-500" />
              <span>Approve in Terminal</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              The panel can copy a landing command. The owner runs it in Terminal, inspects the
              full diff and recheck, then types the 12-character commit SHA to approve.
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
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">{activeFile}</span>
        </div>

        <pre className="p-5 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed max-h-[520px]">
          {overview ? overview.plugins[activeFile] || 'File unavailable in this checkout.' : 'Loading plugin file...'}
        </pre>
      </section>
    </div>
  );
}
