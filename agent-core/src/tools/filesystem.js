/**
 * Filesystem tool — safe file read/write with path validation.
 * Restricts access to within the project workspace root.
 */

import fs from 'fs/promises';
import path from 'path';
import { logger } from '../api/middleware/logger.js';

// Workspace root — all paths must resolve within this directory
const WORKSPACE_ROOT = process.env.WORKSPACE_ROOT ?? process.cwd();

function safePath(filePath) {
  const resolved = path.resolve(WORKSPACE_ROOT, filePath);
  if (!resolved.startsWith(path.resolve(WORKSPACE_ROOT))) {
    throw new Error(`Path traversal rejected: "${filePath}" resolves outside workspace`);
  }
  return resolved;
}

export const filesystemTool = {
  /**
   * Read a file and return its content as a string.
   */
  async read(filePath) {
    const safe = safePath(filePath);
    logger.info('Filesystem read', { path: safe });
    const content = await fs.readFile(safe, 'utf8');
    return { path: safe, content, size: Buffer.byteLength(content) };
  },

  /**
   * Write content to a file, creating parent directories as needed.
   */
  async write(filePath, content) {
    const safe = safePath(filePath);
    logger.info('Filesystem write', { path: safe, bytes: Buffer.byteLength(content) });
    await fs.mkdir(path.dirname(safe), { recursive: true });
    await fs.writeFile(safe, content, 'utf8');
    return { path: safe, written: true, bytes: Buffer.byteLength(content) };
  },

  /**
   * List files in a directory (non-recursive).
   */
  async list(dirPath) {
    const safe = safePath(dirPath);
    const entries = await fs.readdir(safe, { withFileTypes: true });
    return entries.map(e => ({
      name: e.name,
      type: e.isDirectory() ? 'directory' : 'file',
    }));
  },
};
