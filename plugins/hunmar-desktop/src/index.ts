/**
 * Server-side OpenCode v2 plugin bridge for hunmar-stack.
 *
 * Enforces the local factory trust boundary when OpenCode Desktop runs
 * parallel Code Mode builders or blind reviewers:
 * - Blocks edits to owner-protected `.factory/` decision files.
 * - Tracks subagent recursion depth against the configured ceiling (default 10).
 * - Never triggers `factory land` automatically; landing requires human SHA confirmation.
 */

export interface ToolGuardEvent {
  agent: string;
  tool: string;
  resource?: string;
  depth?: number;
}

export interface HunmarPluginConfig {
  protectedPrefixes?: string[];
  maxSubagentDepth?: number;
}

export function createHunmarDesktopPlugin(config: HunmarPluginConfig = {}) {
  const protectedPrefixes = config.protectedPrefixes ?? ['.factory/', '.github/workflows/'];
  const maxDepth = config.maxSubagentDepth ?? 10;

  return {
    name: 'opencode-hunmar-desktop',
    hooks: {
      beforeToolCall(event: ToolGuardEvent): { allow: boolean; reason?: string } {
        if (event.agent === 'factory-reviewer') {
          return {
            allow: false,
            reason: 'factory-reviewer is strictly tool-free and judges only the blind packet.',
          };
        }
        if (
          event.tool === 'edit' &&
          event.resource &&
          protectedPrefixes.some((prefix) => event.resource?.startsWith(prefix))
        ) {
          return {
            allow: false,
            reason: `Protected owner path (${event.resource}) cannot be edited by a builder session.`,
          };
        }
        if (typeof event.depth === 'number' && event.depth > maxDepth) {
          return {
            allow: false,
            reason: `Subagent recursion depth ${event.depth} exceeds configured ceiling (${maxDepth}).`,
          };
        }
        return { allow: true };
      },
    },
  };
}

export default createHunmarDesktopPlugin;
