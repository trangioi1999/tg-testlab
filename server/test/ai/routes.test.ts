import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { TestCase, Workflow } from '@tg/shared';
import { draftFile } from '../../src/live/locator.js';
import { aiRoutes } from '../../src/routes/ai.js';
import { ticketRoutes } from '../../src/routes/tickets.js';
import { RunStore } from '../../src/runner/run-store.js';
import type { JiraClient } from '../../src/integrations/jira/jira-client.js';
import { makeHarness } from '../helpers/harness.js';

let h: Awaited<ReturnType<typeof makeHarness>>;
afterEach(async () => { await h?.app.close(); });

describe('ai and ticket routes', () => {
  it('cleanup → apply writes the step, registers it, creates a test case and commits', async () => {
    h = await makeHarness();
    const bin = join(h.root, 'claude-stub.mjs');
    const reply = { summary: ['x'], changes: [{ title: 'Nút', why: 'CSS', find: "page.locator('button.b')", replace: "page.getByRole('button', { name: 'Gửi' })" }], testIdSuggestions: [] };
    await writeFile(bin, `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(JSON.stringify({ is_error: false, result: JSON.stringify(reply) }))});\n`);
    await chmod(bin, 0o755);
    await h.app.close();
    h = { ...h, app: await (await import('../../src/app.js')).createApp({ ...h.deps, plugins: [aiRoutes({ timeoutMs: 10_000, bin })] }) };

    const wf = (await h.deps.store.list<Workflow>('workflow')).items[0]!.data;
    const step = wf.steps[0]!;
    await mkdir(join(h.root, 'tests/steps'), { recursive: true });
    await writeFile(join(h.root, 'tests/steps/index.ts'), '// testlab:areas\n');
    await mkdir(join(h.root, '.testlab/drafts', wf.id), { recursive: true });
    await writeFile(join(h.root, '.testlab/drafts', wf.id, `${step.id}.ts`), draftFile({ workflowId: wf.id, stepId: step.id, run: step.run, username: 'u', recordedAt: 't', actions: [{ act: 'click', locator: "locator('button.b')" }] }));
    for (const t of (await h.deps.store.list<TestCase>('testCase')).items) await h.deps.store.remove('testCase', t.data.key, t.revision);

    const get = await h.app.inject({ url: `/api/workflows/${wf.id}/steps/${step.id}/cleanup` });
    expect(get.statusCode).toBe(200);
    expect(get.json().changes.map((c: { id: string }) => c.id)).toEqual(['c1']);
    const apply = await h.app.inject({ method: 'POST', url: `/api/workflows/${wf.id}/steps/${step.id}/cleanup`, payload: { acceptedChangeIds: ['c1'] } });
    expect(apply.statusCode).toBe(204);
    expect(await readFile(join(h.root, `tests/steps/${step.run}.ts`), 'utf8')).toContain("getByRole('button', { name: 'Gửi' })");
    const tcs = (await h.deps.store.list<TestCase>('testCase')).items;
    expect(tcs.map((t) => t.data.source)).toEqual([{ workflow: wf.id }]);
    expect(h.git('log', '-1', '--pretty=%s')).toBe(`test: approve recorded step ${wf.id}/${step.id}`);
    expect(h.git('status', '--porcelain', '--', 'tests', 'data')).toBe('');

    const md = await h.app.inject({ url: '/api/test-cases/export?format=md' });
    expect(md.headers['content-type']).toContain('text/markdown');
    expect(md.body).toContain(wf.name);
    const xlsx = await h.app.inject({ url: '/api/test-cases/export?format=xlsx' });
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');
  });

  it('missing claude → 503 AI_UNAVAILABLE', async () => {
    h = await makeHarness({ plugins: [aiRoutes({ timeoutMs: 5000, bin: '/no/claude' })] });
    const wf = (await h.deps.store.list<Workflow>('workflow')).items[0]!.data;
    await mkdir(join(h.root, '.testlab/drafts', wf.id), { recursive: true });
    await writeFile(join(h.root, '.testlab/drafts', wf.id, `${wf.steps[0]!.id}.ts`), 'x');
    const r = await h.app.inject({ url: `/api/workflows/${wf.id}/steps/${wf.steps[0]!.id}/cleanup` });
    expect(r.statusCode).toBe(503);
    expect(r.json().code).toBe('AI_UNAVAILABLE');
  });

  it('ticket comment posts a summary of the run; missing tokens explain', async () => {
    const comments: [string, string][] = [];
    const jira = { addComment: async (k: string, t: string) => { comments.push([k, t]); } } as unknown as JiraClient;
    h = await makeHarness();
    const runs = new RunStore(join(h.root, '.testlab/runs'));
    await runs.save(
      { id: 'RUN-0001', kind: 'ticket', title: 'BPA-1', env: 'uat', status: 'failed', counts: { passed: 1, failed: 1, skipped: 0 }, startedAt: 't', by: 'Minh Anh', sessionMode: 'isolated' },
      [{ id: 'w', label: 'Duyệt lệnh', kind: 'workflow', status: 'failed', durationMs: 1, artifacts: {}, children: [{ id: 's', label: 'Approver duyệt', kind: 'step', status: 'failed', durationMs: 1, error: { message: 'Timeout\nstack' }, artifacts: {}, children: [] }] }],
    );
    await h.app.close();
    const { createApp } = await import('../../src/app.js');
    h = { ...h, app: await createApp({ ...h.deps, jira: async () => jira, gitlab: async () => ({}) as never, plugins: [ticketRoutes(runs)] }) };
    const r = await h.app.inject({ method: 'POST', url: '/api/tickets/BPA-1/comment', payload: { runId: 'RUN-0001' } });
    expect(r.statusCode).toBe(204);
    expect(comments[0]![1]).toContain('KHÔNG ĐẠT');
    expect(comments[0]![1]).toContain('- Duyệt lệnh › Approver duyệt: Timeout');
    const bad = await h.app.inject({ url: '/api/tickets/not-a-key' });
    expect(bad.statusCode).toBe(400);
    await h.app.close();
    h = { ...h, app: await createApp({ ...h.deps, plugins: [ticketRoutes(runs)] }) };
    const noTok = await h.app.inject({ url: '/api/tickets/BPA-1' });
    expect(noTok.json().message).toContain('Chưa có Jira token');
  });
});
