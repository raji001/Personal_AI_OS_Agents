/**
 * Safety layer — classifies commands and enforces approval gates
 * for destructive or irreversible operations.
 */

const DESTRUCTIVE_PATTERNS = [
  /rm\s+-rf?\b/i,
  /DROP\s+(TABLE|DATABASE|SCHEMA)\b/i,
  /TRUNCATE\s+TABLE\b/i,
  /DELETE\s+FROM\b.*(?!WHERE)/i, // DELETE without WHERE
  /format\s+[a-z]:/i,
  /mkfs\b/i,
  /dd\s+if=/i,
  /shutdown\b/i,
  /reboot\b/i,
  /kill\s+-9\b/i,
  />\s*\/dev\/(sd|nvme)/i,
];

const SENSITIVE_PATTERNS = [
  /chmod\s+777\b/i,
  /sudo\b/i,
  /passwd\b/i,
  /curl.*\|\s*(bash|sh)\b/i,  // curl-pipe-bash
  /wget.*\|\s*(bash|sh)\b/i,
];

export const RiskLevel = /** @type {const} */ ({
  SAFE: 'safe',
  SENSITIVE: 'sensitive',   // allowed but logged with extra detail
  DESTRUCTIVE: 'destructive', // requires human approval before execution
});

/**
 * Classify a command string by risk level.
 * @param {string} command
 * @returns {{ level: string, reason: string | null }}
 */
export function classifyCommand(command) {
  for (const pattern of DESTRUCTIVE_PATTERNS) {
    if (pattern.test(command)) {
      return { level: RiskLevel.DESTRUCTIVE, reason: `Matches destructive pattern: ${pattern}` };
    }
  }
  for (const pattern of SENSITIVE_PATTERNS) {
    if (pattern.test(command)) {
      return { level: RiskLevel.SENSITIVE, reason: `Matches sensitive pattern: ${pattern}` };
    }
  }
  return { level: RiskLevel.SAFE, reason: null };
}

/**
 * In-memory approval gate registry.
 * Maps approvalId → { command, resolve, reject, expiresAt }
 */
const pendingApprovals = new Map();

/**
 * Request human approval for a destructive command.
 * Returns a Promise that resolves when the operator approves or rejects.
 * @param {string} approvalId
 * @param {string} command
 * @param {(approval: { approved: boolean }) => void} onRequest — called to surface the request to the UI
 * @returns {Promise<boolean>}
 */
export function requestApproval(approvalId, command, onRequest) {
  return new Promise((resolve, reject) => {
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5-minute timeout
    pendingApprovals.set(approvalId, { command, resolve, reject, expiresAt });
    onRequest({ approvalId, command, expiresAt });

    // Auto-reject if operator doesn't respond within 5 minutes
    setTimeout(() => {
      if (pendingApprovals.has(approvalId)) {
        pendingApprovals.delete(approvalId);
        resolve(false); // reject the action, don't throw
      }
    }, 5 * 60 * 1000);
  });
}

/**
 * Operator submits their decision for a pending approval.
 * @param {string} approvalId
 * @param {boolean} approved
 */
export function submitApproval(approvalId, approved) {
  const entry = pendingApprovals.get(approvalId);
  if (!entry) throw new Error(`No pending approval with id: ${approvalId}`);
  pendingApprovals.delete(approvalId);
  entry.resolve(approved);
}

/** List all currently pending approvals (for UI polling). */
export function listPendingApprovals() {
  return Array.from(pendingApprovals.entries()).map(([id, { command, expiresAt }]) => ({
    approvalId: id,
    command,
    expiresAt,
  }));
}
