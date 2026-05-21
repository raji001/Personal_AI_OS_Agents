import React, { useState } from 'react';
import { Send, Loader } from 'lucide-react';

export function GoalInput({ onRunCreated }) {
  const [goal, setGoal] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    if (!goal.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: goal.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Unknown error');
      setGoal('');
      onRunCreated?.(data.runId);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          value={goal}
          onChange={e => setGoal(e.target.value)}
          placeholder="Enter a goal, e.g. 'Create a Node.js REST API with auth and tests'"
          disabled={loading}
          className="flex-1 bg-[#161b22] border border-[#30363d] rounded-lg px-4 py-2.5 text-sm text-terminal-text placeholder-terminal-muted focus:outline-none focus:border-terminal-blue transition-colors"
        />
        <button
          type="submit"
          disabled={loading || !goal.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-terminal-blue text-[#0d1117] text-sm font-semibold disabled:opacity-40 hover:bg-[#79c0ff] transition-colors"
        >
          {loading ? <Loader size={16} className="animate-spin" /> : <Send size={16} />}
          {loading ? 'Running…' : 'Run'}
        </button>
      </div>
      {error && <p className="text-terminal-red text-xs">{error}</p>}
    </form>
  );
}
