import React from 'react';
import { CheckCircle, XCircle, Clock, Loader, PauseCircle } from 'lucide-react';

const STATUS_ICON = {
  pending: <Clock size={14} className="text-terminal-muted" />,
  running: <Loader size={14} className="text-terminal-yellow animate-spin" />,
  completed: <CheckCircle size={14} className="text-terminal-green" />,
  failed: <XCircle size={14} className="text-terminal-red" />,
  awaiting_approval: <PauseCircle size={14} className="text-terminal-yellow" />,
  skipped: <Clock size={14} className="text-terminal-muted opacity-40" />,
};

const RUN_BADGE = {
  idle: 'bg-[#30363d] text-terminal-muted',
  running: 'bg-[#1f3d1a] text-terminal-green',
  completed: 'bg-[#1a3a1a] text-terminal-green',
  failed: 'bg-[#3d1a1a] text-terminal-red',
  halted: 'bg-[#3d2d1a] text-terminal-yellow',
};

export function TaskQueue({ runs }) {
  if (!runs.length) {
    return (
      <div className="flex items-center justify-center h-full text-terminal-muted text-sm">
        No runs yet — submit a goal to start.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 overflow-y-auto h-full pr-1">
      {runs.map(run => (
        <div key={run.id} className="rounded-lg border border-[#30363d] bg-[#161b22] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2 border-b border-[#30363d]">
            <span className="text-sm text-terminal-text truncate max-w-xs">{run.goal}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${RUN_BADGE[run.status] ?? RUN_BADGE.idle}`}>
              {run.status}
            </span>
          </div>
          {run.steps.length > 0 && (
            <ul className="divide-y divide-[#21262d]">
              {run.steps.map(step => (
                <li key={step.id} className="flex items-start gap-3 px-4 py-2">
                  <span className="mt-0.5">{STATUS_ICON[step.status] ?? STATUS_ICON.pending}</span>
                  <span className="text-xs text-terminal-text font-mono leading-5 truncate">{step.description}</span>
                  {step.error && (
                    <span className="ml-auto text-xs text-terminal-red truncate max-w-[160px]">{step.error}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
