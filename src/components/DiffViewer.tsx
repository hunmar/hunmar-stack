import { useMemo } from 'react';
import { parseUnifiedDiff } from '../lib/factoryLogic';

interface DiffViewerProps {
  patch: string;
  emptyLabel?: string;
}

export function DiffViewer({ patch, emptyLabel = 'No diff recorded for this candidate.' }: DiffViewerProps) {
  const files = useMemo(() => parseUnifiedDiff(patch), [patch]);

  if (files.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {files.map((file) => (
        <div
          key={file.path}
          className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F]"
        >
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-2 text-xs">
            <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
              {file.path}
            </span>
            <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
              <span className="text-emerald-700 dark:text-emerald-400">+{file.additions}</span>
              <span className="text-rose-700 dark:text-rose-400">-{file.deletions}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse font-mono text-xs leading-5">
              <tbody>
                {file.lines
                  .filter((line) => line.kind !== 'meta')
                  .map((line, index) => {
                    const rowClass =
                      line.kind === 'add'
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-200'
                        : line.kind === 'del'
                          ? 'bg-rose-50/90 dark:bg-rose-950/35 text-rose-950 dark:text-rose-200'
                          : line.kind === 'hunk'
                            ? 'bg-slate-100/80 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400'
                            : 'text-slate-700 dark:text-slate-300';

                    return (
                      <tr key={index} className={rowClass}>
                        <td className="w-10 select-none border-r border-slate-200/70 dark:border-slate-800/80 px-2 py-0.5 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                          {line.oldLine ?? ''}
                        </td>
                        <td className="w-10 select-none border-r border-slate-200/70 dark:border-slate-800/80 px-2 py-0.5 text-right text-slate-400 dark:text-slate-500 tabular-nums">
                          {line.newLine ?? ''}
                        </td>
                        <td className="whitespace-pre px-3 py-0.5">{line.text}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
