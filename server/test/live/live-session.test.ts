import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LiveEvent, Workflow } from '@tg/shared';
import { LiveSession } from '../../src/live/live-session.js';
import { FakeBpa } from '../../src/testing/fake-bpa.js';

const ORDERS = `
<label for="code">Mã lệnh</label><input id="code">
<button id="find">Tìm kiếm</button>
<div class="mat-row"><span class="dot" style="display:inline-block;width:12px;height:12px;background:#ccc"></span></div>
<label><input type="checkbox" id="agree"> Đồng ý</label>
<select aria-label="Lý do hủy"><option>Chọn</option><option>Sai thông tin người nhận</option></select>
<p id="out"></p>
<script>
  fetch('/mfe/payment-mfe/remoteEntry.json').catch(() => {});
  document.getElementById('find').onclick = async () => {
    const at = sessionStorage.getItem('access_token');
    const r = await fetch('/api/payment-orders/58213', { headers: { Authorization: 'Bearer ' + at } });
    document.getElementById('out').textContent = 'HTTP ' + r.status;
  };
</script>`;

let bpa: FakeBpa;
beforeAll(async () => {
  bpa = await new FakeBpa({
    users: { maker01: { password: 'pm', sas: [{ id: 'a', name: 'Công ty ABC' }] }, checker01: { password: 'pc', sas: [{ id: 'a', name: 'Công ty ABC' }] } },
    pages: { '/payment/orders': ORDERS },
    api: (m, p) => (m === 'GET' && p === '/payment-orders/58213' ? { status: 200, body: { id: '58213', status: 'NEW' } } : undefined),
  }).start();
});
afterAll(() => bpa.stop());

const wf: Workflow = {
  id: 'huy-lenh', name: 'Hủy lệnh', status: 'draft', tags: [],
  actors: { maker: { role: 'maker', context: 'Công ty ABC' }, checker: { role: 'checker' } },
  steps: [
    { id: 'tao', name: 'Tạo', actor: 'maker', run: 'payment.createOrder' },
    { id: 'yeu-cau-huy', name: 'Yêu cầu hủy', actor: 'checker', run: 'payment.requestCancel' },
  ],
};

describe('LiveSession', () => {
  it('records actions, API calls, routes and remotes per step, then writes drafts and captured', async () => {
    const drafts = await mkdtemp(join(tmpdir(), 'tl-live-'));
    let saved: Workflow | undefined;
    const live = new LiveSession({
      id: 'L1', workflow: wf, env: bpa.env(), draftsDir: drafts, headless: true,
      apiTemplates: ['/payment-orders/{id}'],
      credentials: async (a) => (a === 'maker'
        ? { user: { username: 'maker01', displayName: 'm', attributes: {}, passwordRef: 'x' }, password: 'pm', context: 'Công ty ABC' }
        : { user: { username: 'checker01', displayName: 'c', attributes: {}, passwordRef: 'x' }, password: 'pc' }),
      saveWorkflow: async (w) => { saved = w; },
    });
    const events: LiveEvent[] = [];
    const collecting = (async () => { for await (const e of live.events()) events.push(e); })();
    await live.start();
    await live.command({ type: 'gotoStep', index: 1 });
    const page = live.page!;
    await page.goto('/payment/orders');
    await page.getByLabel('Mã lệnh').fill('PO-58213');
    await page.getByRole('button', { name: 'Tìm kiếm' }).click();
    await page.locator('#out').filter({ hasText: 'HTTP 200' }).waitFor();
    await page.locator('div.mat-row').click();
    await page.getByLabel('Đồng ý').check();
    await page.getByLabel('Lý do hủy').selectOption('Sai thông tin người nhận');
    await page.waitForTimeout(100);
    await live.command({ type: 'stop' });
    await collecting;

    expect(events.filter((e) => e.type === 'switched').map((e) => (e as { username: string }).username)).toEqual(['maker01', 'checker01']);
    const actions = events.filter((e): e is Extract<LiveEvent, { type: 'action' }> => e.type === 'action');
    expect(actions.map((a) => [a.act, a.locator, a.fragile])).toEqual([
      ['goto', "goto('/payment/orders')", false],
      ['fill', "getByRole('textbox', { name: 'Mã lệnh' })", false],
      ['click', "getByRole('button', { name: 'Tìm kiếm' })", false],
      ['click', "locator('div.mat-row')", true],
      ['check', "getByRole('checkbox', { name: 'Đồng ý' })", false],
      ['select', "getByRole('combobox', { name: 'Lý do hủy' })", false],
    ]);
    expect(actions.every((a) => a.stepIndex === 1)).toBe(true);
    expect(events).toContainEqual(expect.objectContaining({ type: 'api', stepIndex: 1, method: 'GET', path: '/payment-orders/58213', status: 200 }));
    expect(events.at(-1)).toEqual({ type: 'ended' });

    const draft = await readFile(join(drafts, 'huy-lenh/yeu-cau-huy.ts'), 'utf8');
    expect(draft).toContain("defineSteps('payment', {");
    expect(draft).toContain('async requestCancel(page, ctx) {');
    expect(draft).toContain("await page.getByRole('textbox', { name: 'Mã lệnh' }).fill('PO-58213');");
    expect(draft).toContain('user checker01');
    expect(saved!.steps[1]!.captured).toEqual({ routes: ['/payment/orders'], remotes: ['payment-mfe'], apis: ['GET /users/me', 'GET /payment-orders/{id}'] });
    expect(saved!.steps[0]!.captured).toBeUndefined();
  }, 60_000);
});
