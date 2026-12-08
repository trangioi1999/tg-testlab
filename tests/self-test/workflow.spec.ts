import { expect, test } from '@playwright/test';
import type { Workflow } from '@tg/shared';
import { FakeBpa } from '../../server/src/testing/fake-bpa.js';
import { Lab } from '../fixtures/lab.js';
import { defineSteps } from '../fixtures/registry.js';
import { runWorkflow } from '../fixtures/run-workflow.js';

let bpa: FakeBpa;
test.beforeAll(async () => {
  bpa = await new FakeBpa({
    users: {
      maker01: { password: 'pm', sas: [{ id: 'a', name: 'Công ty ABC' }] },
      checker01: { password: 'pc', sas: [{ id: 'a', name: 'Công ty ABC' }] },
    },
    pages: { '/orders/new': '<button id="create">Tạo</button><p id="code"></p><script>document.getElementById("create").onclick=()=>{document.getElementById("code").textContent="PO-"+(1000+Math.floor(Math.random()*9000))}</script>' },
  }).start();
});
test.afterAll(() => bpa.stop());

const seen: string[] = [];
defineSteps('selftest', {
  async createOrder(page, ctx) {
    await page.goto('/orders/new');
    await page.getByRole('button', { name: 'Tạo' }).click();
    ctx.shared['orderCode'] = await page.locator('#code').textContent();
    seen.push(`create:${await page.locator('#user').textContent()}`);
  },
  async checkOrder(page, ctx) {
    await page.goto('/home');
    await expect(page.locator('#user')).toHaveText('checker01');
    seen.push(`check:${String(ctx.shared['orderCode'])}:${String(ctx.with['note'])}`);
  },
});

const wf: Workflow = {
  id: 'self', name: 'Tự kiểm tra', status: 'ready', tags: [],
  actors: { maker: { role: 'maker', context: 'Công ty ABC' }, checker: { role: 'checker' } },
  steps: [
    { id: 'tao', name: 'Tạo lệnh', actor: 'maker', run: 'selftest.createOrder' },
    { id: 'kiem-tra', name: 'Kiểm tra', actor: 'checker', run: 'selftest.checkOrder', with: { note: 'ok' } },
  ],
};

const creds = async (actor: string) => actor === 'maker'
  ? { user: { username: 'maker01', displayName: 'M', attributes: {}, passwordRef: 'x' }, password: 'pm' }
  : { user: { username: 'checker01', displayName: 'C', attributes: {}, passwordRef: 'x' }, password: 'pc' };

for (const mode of ['same-window', 'isolated'] as const) {
  test(`runs steps as their actors and passes shared data (${mode})`, async ({ browser }) => {
    seen.length = 0;
    const lab = new Lab(browser, bpa.env(), creds, mode);
    try {
      await runWorkflow(wf, lab);
    } finally {
      await lab.close();
    }
    expect(seen[0]).toBe('create:maker01');
    expect(seen[1]).toMatch(/^check:PO-\d{4}:ok$/);
  });
}

test('an unregistered step fails with a clear message', async ({ browser }) => {
  const lab = new Lab(browser, bpa.env(), creds, 'same-window');
  const broken: Workflow = { ...wf, steps: [{ ...wf.steps[0]!, run: 'payment.xyz' }] };
  try {
    await expect(runWorkflow(broken, lab)).rejects.toThrow('Step payment.xyz is not registered');
  } finally {
    await lab.close();
  }
});

test('waitForApi matches OpenAPI-style paths', async ({ browser }) => {
  const lab = new Lab(browser, bpa.env(), creds, 'same-window');
  try {
    const page = await lab.switchTo('maker');
    const waiting = lab.ctx.waitForApi('GET /users/{id}');
    await page.reload();
    const res = await waiting;
    expect(res.status()).toBe(200);
    expect(new URL(res.url()).pathname).toBe('/api/users/me');
    await expect(lab.ctx.waitForApi('POST /users/{id}', 500)).rejects.toThrow();
  } finally {
    await lab.close();
  }
});
