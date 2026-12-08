import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURES, type Project, type Workflow } from '@tg/shared';
import type { GitLabClient } from '../../src/integrations/gitlab/gitlab-client.js';
import type { JiraClient } from '../../src/integrations/jira/jira-client.js';
import { analyzeTicket, remotesFromFiles, runComment } from '../../src/tickets/analyze.js';

const project: Project = {
  name: 'BPA', gitlab: { baseUrl: 'https://git.example' },
  jira: { baseUrl: 'https://jira.example', deployment: 'server', projectKeys: ['BPA'] },
  frontend: { repo: 'bpa/web', nx: false },
  backend: [{ service: 'payment', repo: 'bpa/payment', openapi: ['api/*.yaml'] }],
};
const wf = (id: string, remotes: string[], apis: string[], status: 'ready' | 'draft' = 'ready'): Workflow => ({
  id, name: id, status, tags: [], actors: { maker: { role: 'maker' } },
  steps: [{ id: 's', name: 's', actor: 'maker', run: 'a.b', captured: { routes: [], remotes, apis } }],
});
const jira = { getIssue: async (key: string) => ({ key, summary: 'Cho phép duyệt lệnh', status: 'In Review', descriptionText: '', acceptance: ['Approver duyệt được'] }) } as unknown as JiraClient;
const gitlab = (mrs: { repo: string; iid: number; files: string[] }[]) => ({
  findMergeRequestsByKey: async () => mrs.map((m) => ({ repo: m.repo, iid: m.iid, title: `MR ${m.iid}`, state: 'opened' as const })),
  mrChanges: async (repo: string, iid: number) => mrs.find((m) => m.repo === repo && m.iid === iid)!.files.map((f) => ({ oldPath: f, newPath: f })),
  mrRefs: async () => ({ base: 'a', head: 'b' }),
}) as unknown as GitLabClient;

describe('analyzeTicket', () => {
  it('maps MR files to remotes and changed endpoints to workflows, with reasons', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tl-tk-'));
    await mkdir(join(root, 'data/openapi/payment'), { recursive: true });
    await writeFile(join(root, 'data/openapi/payment/last-pull.json'), JSON.stringify({ service: 'payment', commit: 'c', changes: [{ kind: 'changed', breaking: true, method: 'POST', path: '/payment-orders/{orderId}/approve', note: 'x' }] }));
    const a = await analyzeTicket('BPA-1', {
      rootDir: root, project, jira, sources: [],
      gitlab: gitlab([{ repo: 'bpa/web', iid: 7, files: ['apps/approval-mfe/src/app/x.ts', 'libs/ui/y.ts'] }, { repo: 'bpa/payment', iid: 3, files: ['src/Approve.java'] }]),
      workflows: [wf('duyet', ['approval-mfe'], []), wf('goi-api', [], ['POST /payment-orders/{id}/approve'], 'draft'), wf('khac', ['customer-mfe'], [])],
    });
    expect(a.mrs.map((m) => m.iid)).toEqual([7, 3]);
    expect(a.affected.remotes).toEqual(['approval-mfe']);
    expect(a.affected.apis).toEqual(['POST /payment-orders/{orderId}/approve']);
    expect(a.affected.uncovered).toEqual([]);
    expect(a.suggestions).toEqual([
      { kind: 'workflow', id: 'duyet', name: 'duyet', why: 'Workflow đi qua approval-mfe', selected: true },
      { kind: 'workflow', id: 'goi-api', name: 'goi-api', why: 'Workflow gọi POST /payment-orders/{orderId}/approve', selected: false },
      { kind: 'api', id: 'payment', name: 'API smoke payment', why: 'MR sửa service payment, 1 endpoint thay đổi ở lần kéo OpenAPI gần nhất', selected: true },
    ]);
    expect(a.aiDrafts).toEqual([]);
  });

  it('no MR → no suggestions and uncovered explains why', async () => {
    const a = await analyzeTicket('BPA-2', { rootDir: '/nonexistent', project, jira, sources: [], gitlab: gitlab([]), workflows: [wf('duyet', ['approval-mfe'], [])] });
    expect(a.suggestions).toEqual([]);
    expect(a.affected.uncovered[0]).toContain('Không tìm thấy MR nào nhắc tới BPA-2');
  });

  it('uses nx affected when available and reports remotes no workflow covers', async () => {
    const a = await analyzeTicket('BPA-3', {
      rootDir: '/nonexistent', project: { ...project, frontend: { ...project.frontend, nx: true, localPath: '/x' } }, jira, sources: [],
      gitlab: gitlab([{ repo: 'bpa/web', iid: 1, files: ['libs/shared/z.ts'] }]),
      workflows: [], nxAffected: async () => ['payment-mfe'],
    });
    expect(a.affected.remotes).toEqual(['payment-mfe']);
    expect(a.affected.uncovered).toEqual(['payment-mfe chưa có workflow nào đi qua']);
  });

  it('helpers', () => {
    expect(remotesFromFiles(['apps/a-mfe/x', 'apps/a-mfe/y', 'libs/z', 'apps/shell/m'])).toEqual(['a-mfe', 'shell']);
    expect(runComment({ id: 'RUN-0001', title: 'BPA-1', env: 'UAT', status: 'failed', counts: { passed: 3, failed: 1, skipped: 0 }, by: 'Minh Anh' }, ['duyet: hết thời gian'])).toBe(
      'TG TestLab: BPA-1 trên UAT: KHÔNG ĐẠT.\n3 đạt, 1 lỗi, 0 bỏ qua. Lần chạy RUN-0001, chạy bởi Minh Anh.\nLỗi:\n- duyet: hết thời gian');
    void FIXTURES;
  });
});
