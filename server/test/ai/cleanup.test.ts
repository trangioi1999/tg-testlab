import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Workflow } from '@tg/shared';
import { applyCleanup, proposeCleanup } from '../../src/ai/cleanup.js';
import { extractJson } from '../../src/ai/claude.js';
import { draftFile } from '../../src/live/locator.js';

const wf: Workflow = { id: 'huy-lenh', name: 'Hủy lệnh', status: 'draft', tags: [], actors: { checker: { role: 'checker' } }, steps: [{ id: 'yeu-cau-huy', name: 'Yêu cầu hủy', actor: 'checker', run: 'payment.requestCancel' }] };

async function stubClaude(dir: string, reply: unknown, raw = false): Promise<string> {
  const bin = join(dir, 'claude-stub.mjs');
  const out = raw ? String(reply) : JSON.stringify({ type: 'result', is_error: false, result: 'Đây là đề xuất:\n```json\n' + JSON.stringify(reply) + '\n```' });
  await writeFile(bin, `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(out)});\n`);
  await chmod(bin, 0o755);
  return bin;
}

let root: string;
let drafts: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tl-ai-'));
  drafts = join(root, '.testlab/drafts');
  await mkdir(join(drafts, 'huy-lenh'), { recursive: true });
  await mkdir(join(root, 'tests/steps'), { recursive: true });
  await writeFile(join(root, 'tests/steps/index.ts'), "// testlab:areas\nimport './demo.js';\n");
  await writeFile(join(drafts, 'huy-lenh/yeu-cau-huy.ts'), draftFile({
    workflowId: 'huy-lenh', stepId: 'yeu-cau-huy', run: 'payment.requestCancel', username: 'checker01', recordedAt: '2026-12-08T10:00:00Z',
    actions: [
      { act: 'goto', locator: "goto('/payment/orders')" },
      { act: 'click', locator: "locator('div.mat-row:nth-child(1) > span')" },
      { act: 'click', locator: "locator('button.btn-danger.ml-2')" },
    ],
  }));
});

const reply = {
  summary: ['Thay 2 locator CSS'],
  changes: [
    { title: 'Chọn dòng theo mã', why: 'CSS dễ vỡ', find: "page.locator('div.mat-row:nth-child(1) > span')", replace: "page.getByRole('row', { name: String(ctx.with['orderCode']) })" },
    { title: 'Nút theo tên', why: 'class giao diện', find: "page.locator('button.btn-danger.ml-2')", replace: "page.getByRole('button', { name: 'Yêu cầu hủy' })" },
    { title: 'Không khớp', why: 'x', find: 'không có trong bản nháp', replace: 'y' },
  ],
  testIdSuggestions: [{ file: 'apps/payment-mfe/x.html', what: 'Thêm data-testid="order-row"' }],
};

describe('AI cleanup', () => {
  it('extractJson reads fenced or bare JSON', () => {
    expect(extractJson('trả lời: {"a":1} xong')).toEqual({ a: 1 });
    expect(extractJson('```json\n[1,2]\n```')).toEqual([1, 2]);
  });

  it('proposes stable ids, drops changes that do not match the draft, caches the result', async () => {
    const bin = await stubClaude(root, reply);
    const p = await proposeCleanup(wf, 'yeu-cau-huy', drafts, { timeoutMs: 10_000, bin });
    expect(p.changes.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(p.changes[0]!.diff[0]).toEqual({ kind: '-', text: "page.locator('div.mat-row:nth-child(1) > span')" });
    const again = await proposeCleanup(wf, 'yeu-cau-huy', drafts, { timeoutMs: 10_000, bin: '/nonexistent' });
    expect(again).toEqual(p);
  });

  it('applies only accepted changes and registers the step file', async () => {
    const bin = await stubClaude(root, reply);
    await proposeCleanup(wf, 'yeu-cau-huy', drafts, { timeoutMs: 10_000, bin });
    const files = await applyCleanup(wf, 'yeu-cau-huy', ['c2'], drafts, root);
    expect(files).toEqual(['tests/steps/payment.requestCancel.ts', 'tests/steps/index.ts']);
    const code = await readFile(join(root, 'tests/steps/payment.requestCancel.ts'), 'utf8');
    expect(code).toContain("page.getByRole('button', { name: 'Yêu cầu hủy' })");
    expect(code).toContain("page.locator('div.mat-row:nth-child(1) > span')");
    expect(code).toContain("from '../fixtures/registry.js'");
    expect(code).toContain('Đã duyệt trên TestLab');
    expect(await readFile(join(root, 'tests/steps/index.ts'), 'utf8')).toBe("// testlab:areas\nimport './demo.js';\nimport './payment.requestCancel.js';\n");
    await applyCleanup(wf, 'yeu-cau-huy', [], drafts, root);
    expect((await readFile(join(root, 'tests/steps/index.ts'), 'utf8')).match(/payment\.requestCancel/g)).toHaveLength(1);
  });

  it('missing CLI or malformed reply → AI_UNAVAILABLE and nothing written', async () => {
    await expect(proposeCleanup(wf, 'yeu-cau-huy', drafts, { timeoutMs: 5000, bin: '/no/such/claude' })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', message: 'Chưa tìm thấy claude CLI trên máy này.' });
    const bad = await stubClaude(root, 'not json at all', true);
    await expect(proposeCleanup(wf, 'yeu-cau-huy', drafts, { timeoutMs: 5000, bin: bad })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    const wrongShape = await stubClaude(root, { foo: 1 });
    await expect(proposeCleanup(wf, 'yeu-cau-huy', drafts, { timeoutMs: 5000, bin: wrongShape })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    await expect(readFile(join(drafts, 'huy-lenh/yeu-cau-huy.cleanup.json'))).rejects.toThrow();
  });
});
