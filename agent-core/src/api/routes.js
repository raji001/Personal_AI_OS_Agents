import { Router } from 'express';
import { randomUUID } from 'crypto';
import { runAgent, submitApproval } from '../agent/orchestrator.js';
import { stateManager } from '../agent/state-manager.js';
import { listPendingApprovals } from '../agent/safety.js';
import { logger } from './middleware/logger.js';

export const router = Router();

// ── Agent runs ────────────────────────────────────────────────────────────────

/** POST /api/runs — start a new agent run */
router.post('/runs', async (req, res) => {
  const { goal } = req.body;
  if (!goal || typeof goal !== 'string') {
    return res.status(400).json({ error: '`goal` (string) is required' });
  }

  // emit() pushes events to connected WebSocket clients
  const { broadcast } = req.app.locals;

  try {
    const runId = await runAgent(goal, {
      emit: (event, data) => broadcast({ event, data }),
    });
    res.json({ runId });
  } catch (err) {
    logger.error('Failed to start run', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

/** GET /api/runs — list all runs */
router.get('/runs', (_req, res) => {
  res.json(stateManager.listRuns());
});

/** GET /api/runs/:id — get a single run */
router.get('/runs/:id', (req, res) => {
  try {
    res.json(stateManager.getRun(req.params.id));
  } catch {
    res.status(404).json({ error: 'Run not found' });
  }
});

// ── Approval gate ─────────────────────────────────────────────────────────────

/** GET /api/approvals — list commands waiting for human sign-off */
router.get('/approvals', (_req, res) => {
  res.json(listPendingApprovals());
});

/** POST /api/approvals/:id — operator approves or rejects */
router.post('/approvals/:id', (req, res) => {
  const { approved } = req.body;
  if (typeof approved !== 'boolean') {
    return res.status(400).json({ error: '`approved` (boolean) is required' });
  }
  try {
    submitApproval(req.params.id, approved);
    const { broadcast } = req.app.locals;
    broadcast({ event: approved ? 'approval_granted' : 'approval_rejected', data: { approvalId: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

// ── Health ─────────────────────────────────────────────────────────────────────

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', ts: Date.now() });
});
