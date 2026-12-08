import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { draftFile } from '../../server/src/live/locator.js';
import { DEMO_WORKFLOW, startDemo, type Demo } from '../../server/src/testing/demo.js';

test.describe.configure({ mode: 'serial' });

let demo: Demo;
const wfUrl = () => `${demo.url}/workflows/${DEMO_WORKFLOW.id}`;

const CLEANUP = {
  summary: ['Thay locator theo id bằng tên user hiển thị'],
  changes: [{ title: 'Kiểm tra theo tên user', why: 'Dùng dữ liệu của bước thay vì id', find: "await expect(page.locator('#user')).toBeVisible();", replace: "await expect(page.locator('#user')).toHaveText(String(ctx.with['username']));" }],
  testIdSuggestions: [],
};

test.beforeAll(async () => {
  const bin = join(tmpdir(), `claude-stub-${process.pid}.mjs`);
  await writeFile(bin, `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(JSON.stringify({ is_error: false, result: JSON.stringify(CLEANUP) }))});\n`);
  await chmod(bin, 0o755);
  process.env['TESTLAB_LIVE_HEADLESS'] = '1';
  demo = await startDemo({ claudeBin: bin });
});
test.afterAll(async () => { await demo?.stop(); });

const runAndWait = async (page: import('@playwright/test').Page) => {
  await page.goto(wfUrl());
  await page.getByRole('button', { name: /^Chạy trên/ }).click();
  await expect(page).toHaveURL(/\/runs\/RUN-\d+$/);
  const id = page.url().split('/').pop()!;
  await expect.poll(async () => (await (await page.request.get(`${demo.url}/api/runs/${id}`)).json()).summary.status, { timeout: 120_000 }).toMatch(/passed|failed/);
  return (await (await page.request.get(`${demo.url}/api/runs/${id}`)).json()) as { summary: { status: string }; tree: { artifacts: { video?: string } }[] };
};

test('chạy workflow hai user: đạt, có video, cây lần chạy hiện trên UI', async ({ page }) => {
  const run = await runAndWait(page);
  expect(run.summary.status, JSON.stringify(run).slice(0, 2500)).toBe('passed');
  expect(run.tree[0]!.artifacts.video).toMatch(/\.webm$/);
  await expect(page.getByText('→ checker (Công ty ABC)')).toBeVisible();
  await expect(page.getByText('1 đạt').first()).toBeVisible();
});

test('live session: chuyển user, Playwright tự chạy bước, lưu API bắt được', async ({ page }) => {
  await page.goto(`${wfUrl()}/live`);
  await expect(page.getByText('maker01').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Để Playwright tự chạy bước này' }).click();
  await expect(page.locator('.api-path', { hasText: '/users/me' }).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Kết thúc và làm sạch bằng AI' }).click();
  await expect(page).toHaveURL(/\/review$/);
  const wf = await (await page.request.get(`${demo.url}/api/workflows/${DEMO_WORKFLOW.id}`)).json();
  const apis = wf.data.steps.flatMap((s: { captured?: { apis: string[] } }) => s.captured?.apis ?? []);
  expect(apis).toContain('GET /users/me');
});

test('duyệt code AI: chỉ áp dụng thay đổi được chọn, bước mới chạy được', async ({ page }) => {
  const step = DEMO_WORKFLOW.steps[1]!;
  await mkdir(join(demo.root, '.testlab/drafts', DEMO_WORKFLOW.id), { recursive: true });
  await writeFile(join(demo.root, '.testlab/drafts', DEMO_WORKFLOW.id, `${step.id}.ts`), draftFile({
    workflowId: DEMO_WORKFLOW.id, stepId: step.id, run: step.run, username: 'checker01', recordedAt: '2026-12-08T10:00:00Z',
    actions: [{ act: 'goto', locator: "goto('/home')" }, { act: 'expect', locator: "locator('#user')" }],
  }));
  await page.goto(`${wfUrl()}/review`);
  await page.getByRole('tab', { name: new RegExp(step.name) }).click();
  await expect(page.getByText('Kiểm tra theo tên user')).toBeVisible();
  await page.getByRole('button', { name: /^Duyệt 1 thay đổi/ }).click();
  await expect.poll(() => readFile(join(demo.root, `tests/steps/${step.run}.ts`), 'utf8').catch(() => ''), { timeout: 15_000 }).toContain("toHaveText(String(ctx.with['username']))");
  await expect.poll(async () => (await (await page.request.get(`${demo.url}/api/test-cases`)).json()).items.map((c: { data: { source: unknown } }) => c.data.source), { timeout: 15_000 })
    .toEqual([{ workflow: DEMO_WORKFLOW.id }]);
  expect((await runAndWait(page)).summary.status).toBe('passed');
});

test('hai người cùng sửa một workflow: người sau thấy bảng xung đột', async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  for (const p of [a, b]) {
    await p.goto(wfUrl());
    await p.getByRole('button', { name: 'Sửa tên' }).click();
  }
  await a.getByLabel('Tên workflow').fill('Tên do A sửa');
  await a.getByRole('button', { name: 'Lưu' }).click();
  await expect(a.getByRole('heading', { name: 'Tên do A sửa' })).toBeVisible();
  await b.getByLabel('Tên workflow').fill('Tên do B sửa');
  await b.getByRole('button', { name: 'Lưu' }).click();
  const alert = b.getByRole('alert');
  await expect(alert).toContainText('Xung đột khi lưu');
  await expect(alert).toContainText('Tên do A sửa');
  await expect(alert).toContainText('Tên do B sửa');
});
