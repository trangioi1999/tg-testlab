import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CleanupChange, CleanupProposal, Workflow } from '@tg/shared';
import { z } from 'zod';
import { StoreError } from '../store/store.js';
import { runClaude, type ClaudeOptions } from './claude.js';

const Reply = z.object({
  summary: z.array(z.string()),
  changes: z.array(z.object({ title: z.string(), why: z.string(), find: z.string().min(1), replace: z.string() })),
  testIdSuggestions: z.array(z.object({ file: z.string(), what: z.string() })).default([]),
});
type Reply = z.infer<typeof Reply>;

interface Stored { proposal: CleanupProposal; edits: Record<string, { find: string; replace: string }> }

function prompt(wf: Workflow, stepId: string, draft: string): string {
  const step = wf.steps.find((s) => s.id === stepId)!;
  return [
    'Bạn là kỹ sư test Playwright. Làm sạch code bước workflow dưới đây (ghi lại từ thao tác người dùng trên app Angular MFE).',
    'Mục tiêu: thay locator CSS dễ vỡ bằng getByRole/getByLabel/getByTestId; bỏ waitForTimeout, dùng ctx.waitForApi("METHOD /path") hoặc expect;',
    'tách dữ liệu cứng thành ctx.with.<tên>; thêm assertion kết quả; lưu giá trị cần cho bước sau vào ctx.shared.',
    'Nếu đang ở thư mục repo FE, đọc component theo route để chọn locator đúng và đề xuất chỗ nên thêm data-testid.',
    'Trả về DUY NHẤT một JSON: {"summary": string[], "changes": [{"title","why","find","replace"}], "testIdSuggestions": [{"file","what"}]}.',
    '"find" phải là đoạn code xuất hiện y nguyên trong bản nháp. Viết title, why, summary bằng tiếng Việt.',
    '',
    `Workflow: ${wf.name}. Bước: ${step.name} (actor ${step.actor}, run ${step.run}).`,
    `API bắt được: ${(step.captured?.apis ?? []).join(', ') || 'không có'}. Route: ${(step.captured?.routes ?? []).join(', ') || 'không có'}.`,
    'Bản nháp:', '```ts', draft, '```',
  ].join('\n');
}

function toDiff(find: string, replace: string): CleanupChange['diff'] {
  return [...find.split('\n').map((text) => ({ kind: '-' as const, text })), ...replace.split('\n').map((text) => ({ kind: '+' as const, text }))];
}

const paths = (draftsDir: string, wfId: string, stepId: string) => ({
  draft: join(draftsDir, wfId, `${stepId}.ts`),
  proposal: join(draftsDir, wfId, `${stepId}.cleanup.json`),
});

/** Ask Claude for a cleanup of a recorded draft. Cached; pass refresh to ask again. Nothing is applied here. */
export async function proposeCleanup(wf: Workflow, stepId: string, draftsDir: string, ai: ClaudeOptions, refresh = false): Promise<CleanupProposal> {
  const p = paths(draftsDir, wf.id, stepId);
  if (!refresh && existsSync(p.proposal)) return (JSON.parse(await readFile(p.proposal, 'utf8')) as Stored).proposal;
  if (!existsSync(p.draft)) throw new StoreError('NOT_FOUND', 'Bước này chưa có bản ghi. Mở Live session và ghi lại trước.');
  const draft = await readFile(p.draft, 'utf8');
  const raw = await runClaude(prompt(wf, stepId, draft), ai);
  let reply: Reply;
  try { reply = Reply.parse(raw); } catch { throw new StoreError('AI_UNAVAILABLE', 'Câu trả lời của claude không đúng định dạng, thử lại.'); }
  const usable = reply.changes.filter((c) => draft.includes(c.find));
  const edits: Stored['edits'] = {};
  const changes = usable.map((c, i) => {
    const id = `c${i + 1}`;
    edits[id] = { find: c.find, replace: c.replace };
    return { id, title: c.title, why: c.why, diff: toDiff(c.find, c.replace) };
  });
  const proposal: CleanupProposal = { workflowId: wf.id, stepId, summary: reply.summary, changes, testIdSuggestions: reply.testIdSuggestions };
  await mkdir(join(draftsDir, wf.id), { recursive: true });
  await writeFile(p.proposal, JSON.stringify({ proposal, edits } satisfies Stored, null, 2));
  return proposal;
}

/**
 * Apply only the accepted changes to the draft and publish it as tests/steps/<area>.<fn>.ts (one file per step,
 * so two people approving different steps never touch the same file), then import it from tests/steps/index.ts.
 * Returns the repo-relative files written.
 */
export async function applyCleanup(wf: Workflow, stepId: string, accepted: string[], draftsDir: string, rootDir: string): Promise<string[]> {
  const p = paths(draftsDir, wf.id, stepId);
  if (!existsSync(p.proposal)) throw new StoreError('NOT_FOUND', 'Chưa có đề xuất làm sạch cho bước này');
  const stored = JSON.parse(await readFile(p.proposal, 'utf8')) as Stored;
  let code = await readFile(p.draft, 'utf8');
  for (const id of accepted) {
    const e = stored.edits[id];
    if (!e) throw new StoreError('VALIDATION', `Không có thay đổi ${id}`);
    if (!code.includes(e.find)) throw new StoreError('CONFLICT', `Thay đổi ${id} không còn khớp bản nháp`);
    code = code.replace(e.find, e.replace);
  }
  const step = wf.steps.find((s) => s.id === stepId)!;
  code = code
    .replace(/^\/\/ Bản nháp ghi lại (.*)\. Chưa duyệt\.$/m, '// Ghi lại $1. Đã duyệt trên TestLab.')
    .replace("from '../../fixtures/registry.js'", "from '../fixtures/registry.js'");
  const file = `tests/steps/${step.run}.ts`;
  await writeFile(join(rootDir, file), code);
  const indexPath = join(rootDir, 'tests/steps/index.ts');
  const index = await readFile(indexPath, 'utf8');
  const line = `import './${step.run}.js';`;
  if (!index.includes(line)) await writeFile(indexPath, index.trimEnd() + '\n' + line + '\n');
  return [file, 'tests/steps/index.ts'];
}
