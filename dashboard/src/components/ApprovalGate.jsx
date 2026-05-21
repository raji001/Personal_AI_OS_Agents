import React, { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle, XCircle } from 'lucide-react';

export function ApprovalGate() {
  const [approvals, setApprovals] = useState([]);

  // Poll for pending approvals every 5s (fast enough for human response)
  useEffect(() => {
    const poll = async () => {
      try {
        const res = await fetch('/api/approvals');
        if (res.ok) setApprovals(await res.json());
      } catch { /* network not available yet */ }
    };
    poll();
    const id = setInterval(poll, 5000);
    return () => clearInterval(id);
  }, []);

  async function decide(approvalId, approved) {
    await fetch(`/api/approvals/${approvalId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved }),
    });
    setApprovals(prev => prev.filter(a => a.approvalId !== approvalId));
  }

  if (!approvals.length) return null;

  return (
    <div className="fixed bottom-6 right-6 flex flex-col gap-3 z-50 max-w-md">
      {approvals.map(({ approvalId, command, expiresAt }) => (
        <div
          key={approvalId}
          className="rounded-lg border border-[#d29922] bg-[#1c1a10] shadow-xl p-4 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2 text-terminal-yellow font-semibold text-sm">
            <AlertTriangle size={16} />
            Destructive command — approval required
          </div>
          <pre className="text-xs text-terminal-text bg-[#0d1117] rounded p-3 overflow-x-auto">{command}</pre>
          <div className="flex gap-3">
            <button
              onClick={() => decide(approvalId, true)}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded bg-[#1a3a1a] hover:bg-[#1f4d1f] text-terminal-green text-sm font-medium transition-colors"
            >
              <CheckCircle size={14} /> Approve
            </button>
            <button
              onClick={() => decide(approvalId, false)}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded bg-[#3d1a1a] hover:bg-[#4d2020] text-terminal-red text-sm font-medium transition-colors"
            >
              <XCircle size={14} /> Reject
            </button>
          </div>
          <p className="text-xs text-terminal-muted">
            Auto-rejects at {new Date(expiresAt).toLocaleTimeString()}
          </p>
        </div>
      ))}
    </div>
  );
}
