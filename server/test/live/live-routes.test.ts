import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Workflow } from '@tg/shared';
import { liveRoutes } from '../../src/routes/live.js';
import { FakeBpa } from '../../src/testing/fake-bpa.js';
import { makeHarness } from '../helpers/harness.js';

let bpa: FakeBpa;
let h: Awaited<ReturnType<typeof makeHarness>>;
beforeAll(async () => { bpa = await new FakeBpa({ users: { maker01: { password: 'pm', sas: [{ id: 'a', name: 'Công ty ABC' }] } } }).start(); });
afterAll(() => bpa.stop());
afterEach(async () => { await h?.app.close(); });

describe('live routes', () => {
  it('starts one session at a time, accepts commands, stops and commits captured', async () => {
    h = await makeHarness({ plugins: [liveRoutes({ headless: true })] });
    await h.deps.store.put('environment', 'fake', bpa.env(), null);
    const roles = await h.deps.store.get<{ roles: Record<string, Record<string, string>> }>('roles', 'roles');
    roles.data.roles['maker']!['fake'] = 'maker01';
    await h.deps.store.put('roles', 'roles', roles.data, roles.revision);
    await h.deps.store.put('user', 'maker01', { username: 'maker01', displayName: 'm', attributes: {}, passwordRef: 'fake/maker01' }, null, 'fake');
    await h.deps.secrets.set('fake/maker01', 'pm');
    const wf: Workflow = { id: 'mot-buoc', name: 'Một bước', status: 'draft', tags: [], actors: { maker: { role: 'maker', context: 'Công ty ABC' } }, steps: [{ id: 'mo', name: 'Mở', actor: 'maker', run: 'demo.openHome' }] };
    await h.deps.store.put('workflow', wf.id, wf, null);

    const start = await h.app.inject({ method: 'POST', url: '/api/live', payload: { workflowId: 'mot-buoc', env: 'fake' } });
    expect(start.statusCode).toBe(200);
    const { sessionId } = start.json();
    const second = await h.app.inject({ method: 'POST', url: '/api/live', payload: { workflowId: 'mot-buoc', env: 'fake' } });
    expect(second.statusCode).toBe(409);
    const bad = await h.app.inject({ method: 'POST', url: `/api/live/${sessionId}/commands`, payload: { type: 'jump' } });
    expect(bad.statusCode).toBe(400);
    const stop = await h.app.inject({ method: 'POST', url: `/api/live/${sessionId}/commands`, payload: { type: 'stop' } });
    expect(stop.statusCode).toBe(204);
    const wfAfter = (await h.deps.store.get<Workflow>('workflow', 'mot-buoc')).data;
    expect(wfAfter.steps[0]!.captured?.apis).toContain('GET /users/me');
    expect(h.git('log', '-1', '--pretty=%s')).toBe('data: record workflow mot-buoc');
  }, 60_000);
});
