/**
 * Orchestrator — the main agent loop (powered by Google Gemini).
 *
 * Flow:
 *   1. Accept a natural-language goal
 *   2. Ask Gemini to decompose it into tool calls
 *   3. Execute each tool call via the appropriate tool
 *   4. Feed results back to Gemini and repeat
 *   5. Pause on destructive commands until the operator approves
 *   6. Emit real-time events over WebSocket to the dashboard
 */

import { GoogleGenAI } from '@google/genai';
import { stateManager } from './state-manager.js';
import { classifyCommand, RiskLevel, requestApproval, submitApproval } from './safety.js';
import { logger } from '../api/middleware/logger.js';
import { terminalTool } from '../tools/terminal.js';
import { filesystemTool } from '../tools/filesystem.js';
import { databaseTool } from '../tools/database.js';

// Lazy client — created on first use so dotenv has already loaded .env by then
let _ai = null;
function getAI() {
  if (!_ai) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error(
        'GEMINI_API_KEY is not set. Add it to agent-core/.env and restart the server.'
      );
    }
    _ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return _ai;
}

// Use env var to override; default to 1.5-flash which has a separate free quota pool
const MODEL = process.env.GEMINI_MODEL ?? 'gemini-1.5-flash';

// ── Retry helper — handles 429 / 503 with exponential backoff ────────────────
async function withRetry(fn, { maxAttempts = 5, baseDelayMs = 3000 } = {}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err?.status ?? err?.response?.status;
      const isRetryable = status === 429 || status === 503;

      // Extract server-suggested retry delay if present
      const retryAfterMs = parseRetryAfter(err) ?? baseDelayMs * Math.pow(2, attempt - 1);

      if (!isRetryable || attempt === maxAttempts) throw err;

      logger.warn(`Gemini ${status} — retrying in ${Math.round(retryAfterMs / 1000)}s`, {
        attempt,
        maxAttempts,
        model: MODEL,
      });
      await sleep(retryAfterMs);
    }
  }
}

function parseRetryAfter(err) {
  try {
    // Gemini embeds retryDelay like "11s" inside the error JSON
    const msg = err?.message ?? '';
    const match = msg.match(/"retryDelay"\s*:\s*"([\d.]+)s"/);
    if (match) return Math.ceil(parseFloat(match[1])) * 1000 + 500; // +500ms buffer
  } catch { /* ignore */ }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Tool definitions (Gemini FunctionDeclaration format) ──────────────────────

const TOOL_DEFINITIONS = [
  {
    functionDeclarations: [
      {
        name: 'run_command',
        description: 'Execute a shell command inside the sandboxed Docker container.',
        parameters: {
          type: 'OBJECT',
          properties: {
            command: { type: 'STRING', description: 'The shell command to run' },
            workdir: { type: 'STRING', description: 'Working directory inside the sandbox (optional)' },
          },
          required: ['command'],
        },
      },
      {
        name: 'read_file',
        description: 'Read the contents of a file from the local project directory.',
        parameters: {
          type: 'OBJECT',
          properties: {
            path: { type: 'STRING', description: 'Absolute or relative path to the file' },
          },
          required: ['path'],
        },
      },
      {
        name: 'write_file',
        description: 'Write or overwrite a file in the local project directory.',
        parameters: {
          type: 'OBJECT',
          properties: {
            path: { type: 'STRING', description: 'File path' },
            content: { type: 'STRING', description: 'Full file content' },
          },
          required: ['path', 'content'],
        },
      },
      {
        name: 'query_database',
        description: 'Run a parameterized SQL query. Always introspect schema before mutations.',
        parameters: {
          type: 'OBJECT',
          properties: {
            sql: { type: 'STRING', description: 'SQL query with ? style placeholders' },
            params: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Bound parameter values' },
            type: { type: 'STRING', description: 'Database dialect: mysql or postgres' },
          },
          required: ['sql', 'type'],
        },
      },
      {
        name: 'introspect_schema',
        description: 'Return table and column definitions for the database. Call before any INSERT/UPDATE/DELETE.',
        parameters: {
          type: 'OBJECT',
          properties: {
            type: { type: 'STRING', description: 'Database dialect: mysql or postgres' },
          },
          required: ['type'],
        },
      },
    ],
  },
];

// ── Tool dispatcher ───────────────────────────────────────────────────────────

async function dispatchTool(toolName, toolInput, { runId, stepId, emit, approvalId }) {
  switch (toolName) {
    case 'run_command': {
      const { level, reason } = classifyCommand(toolInput.command);

      if (level === RiskLevel.DESTRUCTIVE) {
        stateManager.awaitApproval(runId, stepId);
        const approved = await requestApproval(approvalId, toolInput.command, (req) => {
          emit('approval_requested', req);
        });
        if (!approved) {
          return { skipped: true, reason: 'Operator rejected destructive command' };
        }
        emit('approval_granted', { approvalId });
      }

      if (level === RiskLevel.SENSITIVE) {
        logger.warn('Sensitive command', { command: toolInput.command, reason });
      }

      return terminalTool.exec(toolInput.command, toolInput.workdir);
    }

    case 'read_file':
      return filesystemTool.read(toolInput.path);

    case 'write_file':
      return filesystemTool.write(toolInput.path, toolInput.content);

    case 'query_database':
      return databaseTool.query(toolInput.sql, toolInput.params ?? [], toolInput.type);

    case 'introspect_schema':
      return databaseTool.introspect(toolInput.type);

    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

// ── Main orchestration loop ───────────────────────────────────────────────────

/**
 * @param {string} goal - natural-language task description
 * @param {{ emit: (event: string, data: any) => void }} options
 * @returns {Promise<string>} runId
 */
export async function runAgent(goal, { emit = () => {} } = {}) {
  const run = stateManager.createRun(goal);
  emit('run_created', { runId: run.id, goal });
  logger.info('Agent run started', { runId: run.id, goal });

  const ai = getAI();

  // Gemini conversation history: array of { role: 'user'|'model', parts: [...] }
  const contents = [
    {
      role: 'user',
      parts: [{
        text: `You are an autonomous SDE agent. Complete this goal using the available tools.
Always introspect the database schema before any mutations.
Use tool calls only — do not explain unless you cannot proceed.

Goal: ${goal}`,
      }],
    },
  ];

  const MAX_ITERATIONS = 25;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL,
        contents,
        config: { tools: TOOL_DEFINITIONS },
      })
    );

    const candidate = response.candidates?.[0];
    if (!candidate) break;

    const parts = candidate.content?.parts ?? [];

    // Add model turn to history
    contents.push({ role: 'model', parts });

    // Collect any function calls in this turn
    const functionCalls = parts.filter(p => p.functionCall);

    if (functionCalls.length === 0) {
      // No tool calls — Gemini is done
      const summary = parts.filter(p => p.text).map(p => p.text).join('\n');
      emit('run_completed', { runId: run.id, summary });
      stateManager.completeRun(run.id);
      break;
    }

    // Execute each tool call and collect results
    const functionResponses = [];

    for (const part of functionCalls) {
      const { name, args } = part.functionCall;

      const step = stateManager.addStep(run.id, {
        description: `${name}(${JSON.stringify(args).slice(0, 80)})`,
        tool: name,
        input: args,
      });

      stateManager.startStep(run.id, step.id);
      emit('step_started', { runId: run.id, stepId: step.id, tool: name, input: args });

      let result;
      try {
        result = await dispatchTool(name, args, {
          runId: run.id,
          stepId: step.id,
          emit,
          approvalId: `${run.id}:${step.id}`,
        });
        stateManager.completeStep(run.id, step.id, result);
        emit('step_completed', { runId: run.id, stepId: step.id, output: result });
      } catch (err) {
        result = { error: err.message };
        stateManager.failStep(run.id, step.id, err);
        emit('step_failed', { runId: run.id, stepId: step.id, error: err.message });
        logger.error('Tool failed', { tool: name, error: err.message });
      }

      functionResponses.push({
        functionResponse: { name, response: result },
      });
    }

    // Feed all tool results back to Gemini in a single user turn
    contents.push({ role: 'user', parts: functionResponses });
  }

  logger.info('Agent run finished', { runId: run.id });
  return run.id;
}

export { submitApproval };
