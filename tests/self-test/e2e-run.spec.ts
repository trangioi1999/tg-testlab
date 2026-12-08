import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { FakeBpa } from '../../server/src/testing/fake-bpa.js';
import { FileStore } from '../../server/src/store/file-store.js';
import { SecretsFile } from '../../server/src/secrets/secrets-file.js';

const run = promisify(execFile);

test('workflows.spec.ts runs a ready workflow from data/ with real logins', async () => {
  test.setTimeout(120_000);
  const bpa = await new FakeBpa({ users: { maker01: { password: 'pm', sas: [{ id: 'a', name: 'Công ty ABC' }] }, checker01: { password: 'pc', sas: [{ id: 'a', name: 'Công ty ABC' }] } } }).start();
  try {
    const root = await mkdtemp(join(tmpdir(), 'tl-e2e-'));
    const store = new FileStore(root);
    const key = randomBytes(32).toString('base64');
    const secrets = new SecretsFile(join(root, 'secrets.enc.yaml'), key);
    await store.put('environment', 'fake', bpa.env(), null);
    await store.put('roles', 'roles', { roles: { maker: { fake: 'maker01' }, checker: { fake: 'checker01' } } }, null);
    for (const [u, p] of [['maker01', 'pm'], ['checker01', 'pc']] as const) {
      await store.put('user', u, { username: u, displayName: u, attributes: {}, passwordRef: `fake/${u}` }, null, 'fake');
      await secrets.set(`fake/${u}`, p);
    }
    await store.put('workflow', 'demo-hai-user', {
      id: 'demo-hai-user', name: 'Demo hai user', status: 'ready', tags: ['demo'],
      actors: { maker: { role: 'maker', context: 'Công ty ABC' }, checker: { role: 'checker' } },
      steps: [
        { id: 'maker-vao', name: 'Maker vào trang chủ', actor: 'maker', run: 'demo.expectUser', with: { username: 'maker01' } },
        { id: 'checker-vao', name: 'Checker vào trang chủ', actor: 'checker', run: 'demo.expectUser', with: { username: 'checker01' } },
      ],
    }, null);
    const runDir = join(root, '.testlab/runs/RUN-0001');
    const testsDir = resolve(import.meta.dirname, '..');
    const res = await run('npx', ['playwright', 'test', '-c', 'playwright.config.ts', '--grep', '@workflow:demo-hai-user'], {
      cwd: testsDir,
      env: { ...process.env, TESTLAB_ROOT: root, TESTLAB_ENV: 'fake', TESTLAB_KEY: key, TESTLAB_RUN_DIR: runDir, TESTLAB_WORKERS: '1' },
    }).catch((e: { stdout: string; stderr: string }) => { throw new Error(`${e.stdout}\n${e.stderr}`); });
    expect(res.stdout).toContain('1 passed');
    const report = JSON.parse(await readFile(join(runDir, 'report.json'), 'utf8')) as { suites: { specs: { tests: { results: { steps: { title: string }[]; attachments: { name: string }[] }[] }[] }[] }[] };
    const result = report.suites[0]!.specs[0]!.tests[0]!.results[0]!;
    expect(result.steps.map((s) => s.title)).toEqual(['→ maker (Công ty ABC)', 'Maker vào trang chủ', '→ checker', 'Checker vào trang chủ']);
    expect(result.attachments.some((a) => a.name === 'video')).toBe(true);
  } finally {
    await bpa.stop();
  }
});
