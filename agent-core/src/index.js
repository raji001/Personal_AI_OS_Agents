import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { config } from './config/index.js';
import { router } from './api/routes.js';
import { requestLogger, logger } from './api/middleware/logger.js';

const app = express();
const httpServer = createServer(app);

// ── WebSocket — real-time event stream to dashboard ───────────────────────────
const wss = new WebSocketServer({ server: httpServer });
const clients = new Set();

wss.on('connection', (ws) => {
  clients.add(ws);
  logger.info('Dashboard connected', { total: clients.size });
  ws.send(JSON.stringify({ event: 'connected', data: { ts: Date.now() } }));
  ws.on('close', () => {
    clients.delete(ws);
    logger.info('Dashboard disconnected', { total: clients.size });
  });
});

/** Broadcast an event to all connected dashboard clients */
function broadcast(payload) {
  const msg = JSON.stringify(payload);
  for (const client of clients) {
    if (client.readyState === 1 /* OPEN */) client.send(msg);
  }
}

// Make broadcast available to route handlers via app.locals
app.locals.broadcast = broadcast;

// ── Express middleware ─────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(requestLogger);

// ── Routes ─────────────────────────────────────────────────────────────────────
app.use('/api', router);

// ── Start ──────────────────────────────────────────────────────────────────────
function handlePortError(err) {
  if (err.code === 'EADDRINUSE') {
    logger.error(
      `Port ${config.port} is already in use. ` +
      `Run:  npx kill-port ${config.port}  then restart.`
    );
    process.exit(1); // clean exit — node --watch will not loop-crash on exit code 1
  } else {
    throw err;
  }
}

// Catch EADDRINUSE on both the HTTP server and the WebSocket server
httpServer.on('error', handlePortError);
wss.on('error', handlePortError);

httpServer.listen(config.port, () => {
  logger.info(`Agent Core listening`, {
    port: config.port,
    env: config.nodeEnv,
    model: process.env.GEMINI_MODEL ?? 'gemini-1.5-flash',
  });
});

export { app, broadcast };
