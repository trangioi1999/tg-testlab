import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export interface ProcessSpec {
  cmd: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  onMessage?: (msg: unknown) => void;
  onLine?: (line: string) => void;
}

/** Spawn with an IPC channel; resolves on exit. Aborting kills the whole process group. */
export function runProcess(spec: ProcessSpec): Promise<{ code: number | null; aborted: boolean }> {
  return new Promise((resolve, reject) => {
    if (spec.signal?.aborted) return resolve({ code: null, aborted: true });
    const child = spawn(spec.cmd, spec.args, { cwd: spec.cwd, env: spec.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], detached: true });
    let aborted = false;
    const kill = () => {
      aborted = true;
      try { process.kill(-child.pid!, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
      setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* gone */ } }, 3000).unref();
    };
    spec.signal?.addEventListener('abort', kill, { once: true });
    child.on('message', (m) => spec.onMessage?.(m));
    for (const s of [child.stdout, child.stderr]) if (s) createInterface({ input: s }).on('line', (l) => spec.onLine?.(l));
    child.on('error', reject);
    child.on('exit', (code) => {
      spec.signal?.removeEventListener('abort', kill);
      resolve({ code, aborted });
    });
  });
}
