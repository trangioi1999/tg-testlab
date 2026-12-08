import { randomBytes } from 'node:crypto';
import { mkdtemp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunEvent } from '@tg/shared';
import { playwrightExecutor } from '../../src/runner/playwright-job.js';
import { RunQueue } from '../../src/runner/queue.js';
import { RunStore } from '../../src/runner/run-store.js';
import { SecretsFile } from '../../src/secrets/secrets-file.js';
import { FileStore } from '../../src/store/file-store.js';
import { FakeBpa } from '../../src/testing/fake-bpa.js';

const repo = resolve(import.meta.dirname, '../../..');
let bpa: FakeBpa;
beforeAll(async () => {
  bpa = await new FakeBpa({ users: { maker01: { password: 'pm', sas: [{ id: 'a', name: 'Công ty ABC' }] }, checker01: { password: 'pc', sas: [{ id: 'a', name: 'Công ty ABC' }] } } }).start();
});
afterAll(() => bpa.stop());

describe('playwright executor', () => {
  it('runs a real workflow and streams switch and step nodes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tl-pwjob-'));
    await symlink(join(repo, 'tests'), join(root, 'tests'));
    const store = new FileStore(root);
    const key = randomBytes(32).toString('base64');
    const secrets = new SecretsFile(join(root, 'secrets.enc.yaml'), key);
    await store.put('environment', 'fake', bpa.env(), null);
    await store.put('roles', 'roles', { roles: { maker: { fake: 'maker01' }, checker: { fake: 'checker01' } } }, null);
    for (const [u, p] of [['maker01', 'pm'], ['checker01', 'pc']] as const) {
      await store.put('user', u, { username: u, displayName: u, attributes: {}, passwordRef: `fake/${u}` }, null, 'fake');
      await secrets.set(`fake/${u}`, p);
    }
    await store.put('workflow', 'demo', {
      id: 'demo', name: 'Demo', status: 'draft', tags: [],
      actors: { maker: { role: 'maker', context: 'Công ty ABC' }, checker: { role: 'checker' } },
      steps: [
        { id: 'a', name: 'Maker', actor: 'maker', run: 'demo.expectUser', with: { username: 'maker01' } },
        { id: 'b', name: 'Checker sai tên', actor: 'checker', run: 'demo.expectUser', with: { username: 'ai-do' } },
      ],
    }, null);
    const runs = new RunStore(join(root, '.testlab/runs'));
    const queue: RunQueue = new RunQueue(runs, playwrightExecutor({ rootDir: root, store, request: (id) => queue.request(id), secretKey: () => key, workers: async () => 1, extraEnv: { PWTEST_EXPECT_TIMEOUT: '2000' } }), { timeoutMs: 120_000 });
    const s = queue.enqueue({ kind: 'workflow', env: 'fake', workflowIds: ['demo'] }, 'test');
    const events: RunEvent[] = [];
    for await (const e of queue.events(s.id)) events.push(e);
    const end = events.at(-1);
    expect(end).toMatchObject({ type: 'ended', summary: { status: 'failed', counts: { failed: 1 } } });
    const { tree } = await runs.get(s.id);
    expect(tree).toHaveLength(1);
    expect(tree[0]!.children.map((c) => [c.kind, c.label, c.status])).toEqual([
      ['switch', '→ maker (Công ty ABC)', 'passed'], ['step', 'Maker', 'passed'],
      ['switch', '→ checker', 'passed'], ['step', 'Checker sai tên', 'failed'],
    ]);
    expect(tree[0]!.artifacts.video).toMatch(/\.webm$/);
    expect(tree[0]!.children[3]!.artifacts.screenshot ?? tree[0]!.artifacts.screenshot).toBeTruthy();
  }, 120_000);
});
