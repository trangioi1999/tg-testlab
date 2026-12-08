import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RunQueue } from '../../src/runner/queue.js';
import { RunStore } from '../../src/runner/run-store.js';
import { playwrightArgs } from '../../src/runner/playwright-job.js';
import { runRoutes } from '../../src/routes/runs.js';
import { makeHarness } from '../helpers/harness.js';

type H = Awaited<ReturnType<typeof makeHarness>>;
let h: H;
afterEach(async () => { await h?.app.close(); });

async function withRuns() {
  let store!: RunStore;
  let queue!: RunQueue;
  h = await makeHarness({
    plugins: [async (app, deps) => {
      store = new RunStore(join(deps.rootDir, '.testlab/runs'));
      queue = new RunQueue(store, async (_s, dir) => {
        await mkdir(join(dir, 'artifacts'), { recursive: true });
        await writeFile(join(dir, 'artifacts/shot.png'), 'png');
        return 'passed';
      });
      await runRoutes(queue, store, async () => 'Minh Anh')(app, deps);
    }],
  });
  return { store: () => store, queue: () => queue };
}

describe('runs API', () => {
  it('starts a workflow run titled with workflow names, lists it, serves artifacts', async () => {
    const r = await withRuns();
    const res = await h.app.inject({ method: 'POST', url: '/api/runs', payload: { kind: 'workflow', env: 'uat', workflowIds: ['duyet-lenh-thanh-toan'] } });
    const { runId } = res.json();
    expect(runId).toBe('RUN-0001');
    for await (const e of r.queue().events(runId)) void e;
    const list = (await h.app.inject({ method: 'GET', url: '/api/runs' })).json();
    expect(list[0]).toMatchObject({ id: 'RUN-0001', title: 'Duyệt lệnh thanh toán', status: 'passed', by: 'Minh Anh' });
    const art = await h.app.inject({ method: 'GET', url: '/api/runs/RUN-0001/artifacts/artifacts/shot.png' });
    expect(art.statusCode).toBe(200);
    expect(art.headers['content-type']).toBe('image/png');
  });

  it('rejects path traversal and unknown runs', async () => {
    await withRuns();
    for (const url of ['/api/runs/RUN-0001/artifacts/..%2F..%2Fsecrets.enc.yaml', '/api/runs/RUN-0001/artifacts/../../x', '/api/runs/..%2F..%2Fdata/artifacts/x']) {
      const res = await h.app.inject({ method: 'GET', url });
      expect([400, 404]).toContain(res.statusCode);
    }
    expect((await h.app.inject({ method: 'GET', url: '/api/runs/RUN-9999' })).statusCode).toBe(404);
  });

  it('a workflow run needs at least one workflow', async () => {
    await withRuns();
    const res = await h.app.inject({ method: 'POST', url: '/api/runs', payload: { kind: 'workflow', env: 'uat', workflowIds: [] } });
    expect(res.statusCode).toBe(400);
  });
});

describe('playwrightArgs', () => {
  it('maps requests to files and grep', () => {
    expect(playwrightArgs({ kind: 'workflow', env: 'uat', workflowIds: ['a', 'b-c'] })).toEqual(['workflows.spec.ts', '--grep', '@workflow:a(\\s|$)|@workflow:b-c(\\s|$)']);
    expect(playwrightArgs({ kind: 'api', env: 'uat' })).toEqual(['api/']);
    expect(playwrightArgs({ kind: 'api', env: 'uat', services: ['payment-service'] })).toEqual(['api/payment-service.spec.ts']);
    expect(playwrightArgs({ kind: 'ticket', env: 'uat', workflowIds: ['a'], services: ['p'] })).toEqual(['workflows.spec.ts', 'api/p.spec.ts']);
  });
});
