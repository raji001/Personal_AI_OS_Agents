import React, { useState, useEffect } from 'react';
import { Cpu, Wifi, WifiOff } from 'lucide-react';
import { Terminal } from './components/Terminal.jsx';
import { TaskQueue } from './components/TaskQueue.jsx';
import { ApprovalGate } from './components/ApprovalGate.jsx';
import { GoalInput } from './components/GoalInput.jsx';
import { useAgentSocket } from './hooks/useAgentSocket.js';

const AGENT_EVENTS = ['run_created', 'step_completed', 'step_failed', 'run_completed'];

export default function App() {
  const { connected, events } = useAgentSocket();
  const [runs, setRuns] = useState([]);

  const syncRuns = () =>
    fetch('/api/runs')
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setRuns(d))
      .catch(() => {});

  // Initial load + fallback poll every 10s (WebSocket handles realtime updates)
  useEffect(() => {
    syncRuns();
    const id = setInterval(syncRuns, 10_000);
    return () => clearInterval(id);
  }, []);

  // Instant refresh on meaningful agent events
  useEffect(() => {
    const last = events[events.length - 1];
    if (last && AGENT_EVENTS.includes(last.event)) syncRuns();
  }, [events]);

  return (
    <div className="min-h-screen bg-terminal-bg flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-3 border-b border-[#30363d] bg-[#161b22]">
        <div className="flex items-center gap-2.5">
          <Cpu size={20} className="text-terminal-blue" />
          <span className="text-terminal-text font-semibold text-sm tracking-wide">Personal AI OS-Agent</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          {connected
            ? <><Wifi size={13} className="text-terminal-green" /><span className="text-terminal-green">connected</span></>
            : <><WifiOff size={13} className="text-terminal-red" /><span className="text-terminal-red">disconnected</span></>
          }
        </div>
      </header>

      {/* Goal input */}
      <div className="px-6 py-4 border-b border-[#30363d] bg-[#0d1117]">
        <GoalInput onRunCreated={syncRuns} />
      </div>

      {/* Main layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left — terminal */}
        <div className="flex-1 p-4 overflow-hidden">
          <p className="text-xs text-terminal-muted mb-2 uppercase tracking-widest">Live Output</p>
          <div className="h-[calc(100%-1.5rem)]">
            <Terminal events={events} />
          </div>
        </div>

        {/* Right — task queue */}
        <div className="w-96 border-l border-[#30363d] p-4 overflow-hidden flex flex-col">
          <p className="text-xs text-terminal-muted mb-2 uppercase tracking-widest">Task Queue</p>
          <div className="flex-1 overflow-hidden">
            <TaskQueue runs={runs} />
          </div>
        </div>
      </div>

      {/* Floating approval gate */}
      <ApprovalGate />
    </div>
  );
}
