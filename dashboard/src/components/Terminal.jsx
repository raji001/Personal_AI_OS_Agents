import React, { useEffect, useRef } from 'react';

const EVENT_COLOR = {
  run_created: 'text-terminal-blue',
  step_started: 'text-terminal-yellow',
  step_completed: 'text-terminal-green',
  step_failed: 'text-terminal-red',
  approval_required: 'text-terminal-yellow',
  approval_granted: 'text-terminal-green',
  approval_rejected: 'text-terminal-red',
  run_completed: 'text-terminal-green',
  run_halted: 'text-terminal-red',
  connected: 'text-terminal-muted',
};

function formatPayload(data) {
  if (!data) return '';
  if (data.command) return `$ ${data.command}`;
  if (data.output?.stdout) return data.output.stdout.slice(0, 200);
  if (data.error) return `ERR: ${data.error}`;
  if (data.goal) return `Goal: ${data.goal}`;
  if (data.summary) return data.summary;
  return '';
}

export function Terminal({ events }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [events]);

  return (
    <div className="flex flex-col h-full bg-terminal-bg rounded-lg border border-[#30363d] overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-[#30363d] bg-[#161b22]">
        <span className="w-3 h-3 rounded-full bg-[#f85149]" />
        <span className="w-3 h-3 rounded-full bg-[#d29922]" />
        <span className="w-3 h-3 rounded-full bg-[#3fb950]" />
        <span className="ml-3 text-xs text-terminal-muted">agent output</span>
      </div>
      <div className="flex-1 overflow-y-auto p-4 text-sm font-mono space-y-1">
        {events.length === 0 && (
          <span className="text-terminal-muted">Waiting for agent events…</span>
        )}
        {events.map((ev, i) => (
          <div key={i} className="flex gap-3 leading-5">
            <span className="text-terminal-muted shrink-0 text-xs pt-0.5">
              {new Date(ev.ts).toLocaleTimeString()}
            </span>
            <span className={`shrink-0 text-xs pt-0.5 w-28 truncate ${EVENT_COLOR[ev.event] ?? 'text-terminal-text'}`}>
              {ev.event}
            </span>
            <span className="text-terminal-text truncate">{formatPayload(ev.data)}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
