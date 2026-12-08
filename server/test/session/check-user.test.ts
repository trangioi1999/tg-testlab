import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FakeBpa } from '../../src/testing/fake-bpa.js';
import { checkUserHealth } from '../../src/session/check-user.js';
import { makeHarness } from '../helpers/harness.js';

let bpa: FakeBpa;
beforeAll(async () => {
  bpa = await new FakeBpa({ users: { maker01: { password: 'ok', sas: [{ id: 's', name: 'Công ty ABC' }] }, approver02: { password: 'x', locked: true, sas: [] } } }).start();
});
afterAll(() => bpa.stop());

describe('checkUserHealth', () => {
  it('maps real logins to health statuses and never throws', async () => {
    const h = await makeHarness();
    await h.deps.store.put('environment', 'fake', bpa.env(), null);
    for (const u of ['maker01', 'approver02', 'ghost']) {
      await h.deps.store.put('user', u, { username: u, displayName: u, attributes: {}, passwordRef: `fake/${u}` }, null, 'fake');
    }
    await h.deps.secrets.set('fake/maker01', 'ok');
    await h.deps.secrets.set('fake/approver02', 'x');
    await h.deps.secrets.set('fake/ghost', 'nope');
    expect((await checkUserHealth(h.deps.store, h.deps.secrets, 'fake', 'maker01')).status).toBe('ok');
    expect((await checkUserHealth(h.deps.store, h.deps.secrets, 'fake', 'approver02')).status).toBe('locked');
    expect((await checkUserHealth(h.deps.store, h.deps.secrets, 'fake', 'ghost')).status).toBe('auth_failed');
    const missing = await checkUserHealth(h.deps.store, h.deps.secrets, 'fake', 'nobody');
    expect(missing.status).toBe('unchecked');
    await h.app.close();
  });
});
