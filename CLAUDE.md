# Personal AI OS-Agent

An autonomous SDE-3 grade agent capable of managing system tasks, executing terminal commands in a sandboxed environment, and performing end-to-end full-stack development.

## Architecture

| Layer | Directory | Purpose |
|-------|-----------|---------|
| Agent Core | `agent-core/` | Node.js orchestration brain — planning, tool dispatch, state |
| Dashboard | `dashboard/` | React operator UI — live terminal, task queue, approval gates |
| Sandbox | `sandbox/` | Isolated Docker container for all command execution |

## Running Locally

```bash
docker-compose up --build
```

- Dashboard: http://localhost:5173
- Agent API: http://localhost:3001
- Sandbox: internal only (no exposed port)

## Key Design Principles

1. **All shell commands run inside the sandbox container** — never on the host.
2. **Destructive commands require human approval** before execution.
3. **State is persisted as a task graph** — failed steps are logged and can be retried.
4. **DB operations always introspect schema first** before any mutation.

## Project Commands

```bash
# Development
cd agent-core && npm run dev
cd dashboard && npm run dev

# Run full stack
docker-compose up

# Run tests
cd agent-core && npm test
```

## Environment Variables

Copy `.env.example` to `.env` and fill in values before running.
