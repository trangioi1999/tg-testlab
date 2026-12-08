import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Environment, RunEvent, StartRunRequest } from '@tg/shared';
import type { Store } from '../store/store.js';
import { runProcess } from './process-job.js';
import type { Executor } from './queue.js';

export interface PlaywrightJobOptions {
  rootDir: string;
  store: Store;
  /** Request of a run id (from the queue). */
  request: (runId: string) => StartRunRequest | undefined;
  secretKey: () => string | undefined;
  workers: () => Promise<number>;
  headed?: boolean;
  extraEnv?: NodeJS.ProcessEnv;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** CLI arguments for a run request (paths relative to tests/). */
export function playwrightArgs(req: StartRunRequest): string[] {
  const files: string[] = [];
  const greps: string[] = [];
  if (req.kind !== 'api' && req.workflowIds?.length) {
    files.push('workflows.spec.ts');
    greps.push(...req.workflowIds.map((id) => `@workflow:${escapeRe(id)}(\\s|$)`));
  }
  if (req.kind !== 'workflow') {
    if (req.services?.length) files.push(...req.services.map((s) => `api/${s}.spec.ts`));
    else if (req.kind === 'api') files.push('api/');
  }
  return [...files, ...(greps.length && req.kind === 'workflow' ? ['--grep', greps.join('|')] : [])];
}

/** Executor that runs `playwright test` in tests/ with the TestLab reporter (events over IPC). */
export function playwrightExecutor(opts: PlaywrightJobOptions): Executor {
  const testsDir = join(opts.rootDir, 'tests');
  let cli: string | undefined;
  return async (summary, runDir, emit, signal) => {
    cli ??= createRequire(join(realpathSync(testsDir), 'package.json')).resolve('@playwright/test/cli');
    const req = opts.request(summary.id);
    if (!req) throw new Error(`Không có yêu cầu cho ${summary.id}`);
    const env = (await opts.store.get<Environment>('environment', req.env)).data;
    let ended: string | undefined;
    const key = opts.secretKey();
    const r = await runProcess({
      cmd: process.execPath,
      args: [cli, 'test', '-c', 'playwright.config.ts', ...playwrightArgs(req)],
      cwd: testsDir,
      signal,
      env: {
        ...process.env, ...opts.extraEnv,
        TESTLAB_ROOT: opts.rootDir, TESTLAB_ENV: req.env, TESTLAB_RUN_ID: summary.id, TESTLAB_RUN_DIR: runDir,
        TESTLAB_SESSION_MODE: summary.sessionMode, TESTLAB_IPC: '1', TESTLAB_WORKERS: String(await opts.workers()),
        TESTLAB_WORKFLOWS: (req.workflowIds ?? []).join(','),
        TESTLAB_ALLOW_MUTATIONS: env.allowMutations ? '1' : '0',
        ...(key ? { TESTLAB_KEY: key } : {}),
        ...(opts.headed ? { TESTLAB_HEADED: '1' } : {}),
      },
      onMessage: (m) => {
        const msg = m as RunEvent | { type: 'run-end'; status: string };
        if (msg.type === 'run-end') ended = msg.status;
        else emit(msg);
      },
      onLine: (line) => { if (line.trim()) emit({ type: 'log', line }); },
    });
    if (r.aborted) throw signal.reason ?? new Error('aborted');
    if (ended === 'passed') return 'passed';
    if (ended === 'failed') return 'failed';
    throw new Error(ended ? `Playwright kết thúc với trạng thái ${ended}` : `Playwright thoát với mã ${r.code} trước khi chạy xong`);
  };
}
