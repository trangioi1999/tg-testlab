import { describe, expect, it } from 'vitest';
import type { FetchLike } from '../../src/integrations/http.js';
import { toApiError } from '../../src/integrations/http.js';
import { GitLabClient } from '../../src/integrations/gitlab/gitlab-client.js';
import { JiraClient, extractAcceptance } from '../../src/integrations/jira/jira-client.js';

type Handler = (url: URL, init?: RequestInit) => { status?: number; body: unknown; headers?: Record<string, string> };
function stubFetch(handler: Handler, calls: { url: URL; init?: RequestInit }[] = []): FetchLike {
  return async (input, init) => {
    const url = new URL(input);
    calls.push({ url, init });
    const r = handler(url, init);
    const text = typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
    return new Response(text, { status: r.status ?? 200, headers: r.headers });
  };
}

const mr = (iid: number, title: string, source_branch: string, description = '') => ({
  iid, title, source_branch, target_branch: 'develop', description, state: 'merged', web_url: `https://gl/mr/${iid}`, project_id: 7,
});

describe('GitLabClient', () => {
  it('findMergeRequestsByKey matches title, branch or description, case-insensitive, whole key', async () => {
    const fetch = stubFetch(() => ({
      body: [
        mr(1, 'BPA-1284 approval note', 'feature/x'),
        mr(2, 'Refactor', 'feature/bpa-1284-note'),
        mr(3, 'Other', 'main', 'Fixes bpa-1284'),
        mr(4, 'BPA-12845 different ticket', 'feature/y'),
        mr(5, 'Nothing', 'main'),
      ],
    }));
    const gl = new GitLabClient({ baseUrl: 'https://gl', token: 't', fetch });
    const found = await gl.findMergeRequestsByKey('BPA-1284', ['bpa/bpa-web']);
    expect(found.map((m) => m.iid)).toEqual([1, 2, 3]);
    expect(found[0]).toMatchObject({ repo: 'bpa/bpa-web', sourceBranch: 'feature/x', state: 'merged' });
  });

  it('listTree follows X-Next-Page', async () => {
    const calls: { url: URL }[] = [];
    const fetch = stubFetch((u) => {
      const page = u.searchParams.get('page');
      return page === '1'
        ? { body: [{ path: 'a.yaml', type: 'blob' }], headers: { 'x-next-page': '2' } }
        : { body: [{ path: 'b/openapi.yaml', type: 'blob' }], headers: { 'x-next-page': '' } };
    }, calls);
    const gl = new GitLabClient({ baseUrl: 'https://gl', token: 't', fetch });
    const tree = await gl.listTree('bpa/payment-service', 'develop');
    expect(tree.map((t) => t.path)).toEqual(['a.yaml', 'b/openapi.yaml']);
    expect(calls[0]!.url.pathname).toBe('/api/v4/projects/bpa%2Fpayment-service/repository/tree');
    expect(calls[0]!.url.searchParams.get('recursive')).toBe('true');
  });

  it('rawFile returns text and sends PRIVATE-TOKEN', async () => {
    const calls: { url: URL; init?: RequestInit }[] = [];
    const gl = new GitLabClient({ baseUrl: 'https://gl', token: 'glpat', fetch: stubFetch(() => ({ body: 'openapi: 3.0.0\n' }), calls) });
    expect(await gl.rawFile('bpa/p', 'develop', 'api/openapi.yaml')).toBe('openapi: 3.0.0\n');
    expect(calls[0]!.url.pathname).toBe('/api/v4/projects/bpa%2Fp/repository/files/api%2Fopenapi.yaml/raw');
    expect((calls[0]!.init!.headers as Record<string, string>)['PRIVATE-TOKEN']).toBe('glpat');
  });

  it('401 maps to AUTH_FAILED', async () => {
    const gl = new GitLabClient({ baseUrl: 'https://gl', token: 'bad', fetch: stubFetch(() => ({ status: 401, body: { message: '401 Unauthorized' } })) });
    const err = await gl.me().catch((e: unknown) => e);
    expect(toApiError(err, 'GitLab').code).toBe('AUTH_FAILED');
  });
});

describe('JiraClient', () => {
  const issue = {
    key: 'BPA-1284',
    fields: {
      summary: 'Thêm ghi chú bắt buộc',
      status: { name: 'In QA' },
      description: 'Mô tả.\n\nAcceptance criteria\n1. Approver phải nhập ghi chú\n2. Ghi chú hiện trong lịch sử\n\nGhi chú khác',
    },
  };

  it('Server uses Bearer and API v2', async () => {
    const calls: { url: URL; init?: RequestInit }[] = [];
    const jira = new JiraClient({ deployment: 'server', baseUrl: 'https://jira', token: 'pat', fetch: stubFetch(() => ({ body: issue }), calls) });
    const got = await jira.getIssue('BPA-1284');
    expect(calls[0]!.url.pathname).toBe('/rest/api/2/issue/BPA-1284');
    expect((calls[0]!.init!.headers as Record<string, string>).Authorization).toBe('Bearer pat');
    expect(got).toMatchObject({ key: 'BPA-1284', summary: 'Thêm ghi chú bắt buộc', status: 'In QA' });
    expect(got.acceptance).toEqual(['Approver phải nhập ghi chú', 'Ghi chú hiện trong lịch sử']);
  });

  it('Cloud uses Basic email:token and API v3', async () => {
    const calls: { url: URL; init?: RequestInit }[] = [];
    const jira = new JiraClient({ deployment: 'cloud', baseUrl: 'https://x.atlassian.net', token: 'me@x.vn:tok', fetch: stubFetch(() => ({ body: { accountId: 'a' } }), calls) });
    await jira.myself();
    expect(calls[0]!.url.pathname).toBe('/rest/api/3/myself');
    expect((calls[0]!.init!.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('me@x.vn:tok').toString('base64')}`);
  });

  it('addComment posts plain text on Server and ADF on Cloud', async () => {
    const calls: { url: URL; init?: RequestInit }[] = [];
    const server = new JiraClient({ deployment: 'server', baseUrl: 'https://jira', token: 'p', fetch: stubFetch(() => ({ status: 201, body: {} }), calls) });
    await server.addComment('BPA-1', 'Đạt 10/11');
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({ body: 'Đạt 10/11' });
    const cloud = new JiraClient({ deployment: 'cloud', baseUrl: 'https://c', token: 'e:t', fetch: stubFetch(() => ({ status: 201, body: {} }), calls) });
    await cloud.addComment('BPA-1', 'Đạt');
    expect(JSON.parse(String(calls[1]!.init!.body)).body.type).toBe('doc');
  });

  it('extractAcceptance handles headings with colon, bullets and AC label variants', () => {
    expect(extractAcceptance('h3. Acceptance Criteria:\n* Một\n* Hai')).toEqual(['Một', 'Hai']);
    expect(extractAcceptance('AC\n- Ba\n\nKhác')).toEqual(['Ba']);
    expect(extractAcceptance('Không có mục nào')).toEqual([]);
  });
});
