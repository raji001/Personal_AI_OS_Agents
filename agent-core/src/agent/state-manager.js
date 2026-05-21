/**
 * LangGraph-inspired task state machine.
 *
 * A "run" is a directed graph of steps. Each step moves through:
 *   pending → running → (completed | failed | awaiting_approval)
 *
 * Failed steps capture the error and allow the orchestrator to plan a retry.
 */

import { randomUUID } from 'crypto';

export const StepStatus = /** @type {const} */ ({
  PENDING: 'pending',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  AWAITING_APPROVAL: 'awaiting_approval',
  SKIPPED: 'skipped',
});

export const RunStatus = /** @type {const} */ ({
  IDLE: 'idle',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  HALTED: 'halted', // waiting for human input
});

/**
 * @typedef {Object} Step
 * @property {string} id
 * @property {string} description
 * @property {string} tool          - which tool to invoke
 * @property {Record<string,any>} input
 * @property {string} status
 * @property {any} output
 * @property {string | null} error
 * @property {number} createdAt
 * @property {number | null} startedAt
 * @property {number | null} finishedAt
 * @property {number} retryCount
 */

/**
 * @typedef {Object} Run
 * @property {string} id
 * @property {string} goal          - natural-language goal
 * @property {string} status
 * @property {Step[]} steps
 * @property {number} createdAt
 * @property {number | null} finishedAt
 * @property {string[]} log         - human-readable audit trail
 */

class StateManager {
  constructor() {
    /** @type {Map<string, Run>} */
    this._runs = new Map();
  }

  /** Create a new run for a given goal. */
  createRun(goal) {
    const run = {
      id: randomUUID(),
      goal,
      status: RunStatus.IDLE,
      steps: [],
      createdAt: Date.now(),
      finishedAt: null,
      log: [`Run created for goal: "${goal}"`],
    };
    this._runs.set(run.id, run);
    return run;
  }

  /** Append a planned step to an existing run. */
  addStep(runId, { description, tool, input }) {
    const run = this._getOrThrow(runId);
    const step = {
      id: randomUUID(),
      description,
      tool,
      input,
      status: StepStatus.PENDING,
      output: null,
      error: null,
      createdAt: Date.now(),
      startedAt: null,
      finishedAt: null,
      retryCount: 0,
    };
    run.steps.push(step);
    return step;
  }

  startStep(runId, stepId) {
    const { run, step } = this._getStep(runId, stepId);
    step.status = StepStatus.RUNNING;
    step.startedAt = Date.now();
    run.status = RunStatus.RUNNING;
    run.log.push(`[${new Date().toISOString()}] Step "${step.description}" started`);
  }

  completeStep(runId, stepId, output) {
    const { run, step } = this._getStep(runId, stepId);
    step.status = StepStatus.COMPLETED;
    step.output = output;
    step.finishedAt = Date.now();
    run.log.push(`[${new Date().toISOString()}] Step "${step.description}" completed`);
    this._updateRunStatus(run);
  }

  failStep(runId, stepId, error) {
    const { run, step } = this._getStep(runId, stepId);
    step.status = StepStatus.FAILED;
    step.error = error instanceof Error ? error.message : String(error);
    step.finishedAt = Date.now();
    run.status = RunStatus.FAILED;
    run.log.push(`[${new Date().toISOString()}] Step "${step.description}" FAILED: ${step.error}`);
  }

  awaitApproval(runId, stepId) {
    const { run, step } = this._getStep(runId, stepId);
    step.status = StepStatus.AWAITING_APPROVAL;
    run.status = RunStatus.HALTED;
    run.log.push(`[${new Date().toISOString()}] Step "${step.description}" waiting for human approval`);
  }

  retryStep(runId, stepId, newInput) {
    const { run, step } = this._getStep(runId, stepId);
    step.status = StepStatus.PENDING;
    step.error = null;
    step.output = null;
    step.retryCount += 1;
    if (newInput) step.input = newInput;
    run.status = RunStatus.RUNNING;
    run.log.push(`[${new Date().toISOString()}] Step "${step.description}" queued for retry (#${step.retryCount})`);
  }

  completeRun(runId) {
    const run = this._getOrThrow(runId);
    run.status = RunStatus.COMPLETED;
    run.finishedAt = Date.now();
    run.log.push(`[${new Date().toISOString()}] Run completed successfully`);
  }

  getRun(runId) {
    return this._getOrThrow(runId);
  }

  listRuns() {
    return Array.from(this._runs.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  // ── private ────────────────────────────────────────────────────────────────

  _getOrThrow(runId) {
    const run = this._runs.get(runId);
    if (!run) throw new Error(`Run not found: ${runId}`);
    return run;
  }

  _getStep(runId, stepId) {
    const run = this._getOrThrow(runId);
    const step = run.steps.find(s => s.id === stepId);
    if (!step) throw new Error(`Step not found: ${stepId} in run ${runId}`);
    return { run, step };
  }

  _updateRunStatus(run) {
    const statuses = run.steps.map(s => s.status);
    if (statuses.every(s => s === StepStatus.COMPLETED || s === StepStatus.SKIPPED)) {
      this.completeRun(run.id);
    } else if (statuses.some(s => s === StepStatus.FAILED)) {
      run.status = RunStatus.FAILED;
    }
  }
}

// Singleton — shared across the process
export const stateManager = new StateManager();
