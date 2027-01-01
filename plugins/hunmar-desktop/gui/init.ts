/**
 * OpenCode Desktop window entry point (`./gui-experimental`).
 *
 * Mounts the Hunmar Stack sidebar panel, Code Mode / RLM depth inspector,
 * and command palette actions inside OpenCode Desktop v2.2+.
 *
 * Safety invariant: this plugin never auto-approves or fast-forwards a commit.
 * The human operator must inspect anonymous diffs, resolve or explain every
 * reviewer finding, and type the exact 12-character commit SHA.
 */

export interface DesktopWindowContext {
  registerPanel: (id: string, render: () => { url?: string; title: string; badge?: string }) => void;
  registerCommand: (id: string, handler: () => Promise<void> | void) => void;
  notify: (message: string, level?: 'info' | 'warning' | 'error') => void;
  settings: {
    get: <T>(key: string, fallback: T) => T;
  };
}

export function init(ctx: DesktopWindowContext): void {
  const workbenchUrl = ctx.settings.get<string>('workbenchUrl', 'http://localhost:3000');

  ctx.registerPanel('hunmar-review-dock', () => ({
    title: 'Factory Review Gate',
    url: `${workbenchUrl}/?view=review&surface=opencode-desktop`,
  }));

  ctx.registerPanel('hunmar-codemode-rail', () => ({
    title: 'Code Mode & RLM Depth',
    url: `${workbenchUrl}/?view=opencode&surface=opencode-desktop`,
  }));

  ctx.registerCommand('hunmar.openWorkbench', () => {
    ctx.notify(`Hunmar Stack Workbench connected at ${workbenchUrl}`, 'info');
  });

  ctx.registerCommand('hunmar.runFactoryCheck', async () => {
    try {
      const res = await fetch(`${workbenchUrl}/api/verify`, { method: 'POST' });
      const data = await res.json();
      const summary = data?.unit?.passed && data?.mutations?.passed
        ? `All ${data.unit.count} unit tests and ${data.mutations.caught}/${data.mutations.total} mutations passed.`
        : 'Factory verification reported failures. Open the Decide & Enforce panel to inspect.';
      ctx.notify(summary, data?.unit?.passed && data?.mutations?.passed ? 'info' : 'warning');
    } catch {
      ctx.notify('Start the local Hunmar Stack workbench (npm run dev) to run verification.', 'warning');
    }
  });

  ctx.registerCommand('hunmar.exportCodexHandoff', () => {
    ctx.notify('Open the Collaboration tab in Hunmar Stack to export a clean base handoff packet.', 'info');
  });
}

export default init;
