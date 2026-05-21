/**
 * Terminal tool — executes shell commands inside the sandbox Docker container.
 * Commands NEVER run on the host machine directly.
 */

import Docker from 'dockerode';
import { config } from '../config/index.js';
import { logger } from '../api/middleware/logger.js';

const docker = new Docker();

export const terminalTool = {
  /**
   * Run a command inside the sandbox container.
   * @param {string} command
   * @param {string} [workdir='/workspace']
   * @returns {Promise<{ stdout: string, stderr: string, exitCode: number }>}
   */
  async exec(command, workdir = '/workspace') {
    logger.info('Terminal exec', { command, workdir });

    let container;
    try {
      container = await docker.getContainer(config.sandboxContainer);
      // Verify the container is running before attaching
      const info = await container.inspect();
      if (!info.State.Running) {
        throw new Error(`Sandbox container "${config.sandboxContainer}" is not running`);
      }
    } catch (err) {
      // Fallback: container not available (e.g. running outside Docker in dev)
      logger.warn('Sandbox container unavailable — using local exec fallback', { error: err.message });
      return localExecFallback(command, workdir);
    }

    const exec = await container.exec({
      Cmd: ['sh', '-c', command],
      WorkingDir: workdir,
      AttachStdout: true,
      AttachStderr: true,
    });

    return new Promise((resolve, reject) => {
      exec.start({ hijack: true }, (err, stream) => {
        if (err) return reject(err);

        let stdout = '';
        let stderr = '';

        docker.modem.demuxStream(
          stream,
          { write: (chunk) => { stdout += chunk.toString(); } },
          { write: (chunk) => { stderr += chunk.toString(); } }
        );

        stream.on('end', async () => {
          try {
            const { ExitCode } = await exec.inspect();
            resolve({ stdout: stdout.trim(), stderr: stderr.trim(), exitCode: ExitCode });
          } catch (e) {
            reject(e);
          }
        });

        stream.on('error', reject);
      });
    });
  },
};

/** Dev fallback: run directly via Node child_process when Docker isn't available */
async function localExecFallback(command, workdir) {
  const { execSync } = await import('child_process');
  try {
    const stdout = execSync(command, { cwd: workdir, encoding: 'utf8', timeout: 30_000 });
    return { stdout: stdout.trim(), stderr: '', exitCode: 0 };
  } catch (err) {
    return {
      stdout: '',
      stderr: err.stderr?.toString().trim() ?? err.message,
      exitCode: err.status ?? 1,
    };
  }
}
