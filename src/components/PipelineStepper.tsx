import { CheckCircle2, Circle } from 'lucide-react';
import { derivePipelineStages } from '../lib/factoryLogic';
import type { RunSnapshot, WorkbenchView } from '../lib/types';

interface PipelineStepperProps {
  run: RunSnapshot | null;
  onNavigate: (view: WorkbenchView) => void;
}

export function PipelineStepper({ run, onNavigate }: PipelineStepperProps) {
  const stages = derivePipelineStages(run);

  return (
    <nav
      aria-label="Five-stage factory pipeline"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 overflow-x-auto"
    >
      <ol className="grid grid-cols-5 min-w-[640px] divide-x divide-slate-200 dark:divide-slate-800">
        {stages.map((stage) => {
          const isDone = stage.status === 'done';
          const isActive = stage.status === 'active';

          return (
            <li key={stage.id} className="px-3 first:pl-1 last:pr-1">
              <button
                type="button"
                onClick={() => onNavigate(stage.targetView)}
                className="w-full text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded-md p-1 -m-1 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                    {stage.number}
                  </span>
                  {isDone ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Circle
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive
                          ? 'text-[#1E3A8A] dark:text-blue-400'
                          : 'text-slate-300 dark:text-slate-700'
                      }`}
                    />
                  )}
                </div>
                <div
                  className={`mt-1 text-xs font-semibold truncate ${
                    isActive
                      ? 'text-[#1E3A8A] dark:text-blue-400'
                      : isDone
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                  } group-hover:underline`}
                >
                  {stage.label}
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {stage.detail}
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
