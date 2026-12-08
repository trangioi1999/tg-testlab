import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { OpenApiOverview } from '@tg/shared';
import type { GitLabClient } from '../../src/integrations/gitlab/gitlab-client.js';
import { openapiRoutes } from '../../src/routes/openapi.js';
import { makeHarness } from '../helpers/harness.js';

let h: Awaited<ReturnType<typeof makeHarness>>;
afterEach(async () => { await h?.app.close(); });

describe('openapi routes', () => {
  it('pull stores specs, generates the smoke spec, commits, and the overview reflects it', async () => {
    const spec = await readFile(join(import.meta.dirname, '../fixtures/payment-v1.yaml'), 'utf8');
    const gitlab = {
      headCommit: async () => 'a41c9e2ff',
      listTree: async (repo: string) => repo === 'bpa/payment-service' ? [{ path: 'api/openapi.yaml', type: 'blob' }] : [],
      rawFile: async () => spec,
    } as unknown as GitLabClient;
    h = await makeHarness({ gitlab: async () => gitlab, plugins: [openapiRoutes] });
    const res = await h.app.inject({ method: 'POST', url: '/api/openapi/pull?service=payment-service' });
    expect(res.statusCode).toBe(200);
    expect(res.json()[0]).toMatchObject({ service: 'payment-service', commit: 'a41c9e2ff' });
    const gen = await readFile(join(h.root, 'tests/api/payment-service.spec.ts'), 'utf8');
    expect(gen).toContain("defineSmoke('payment-service', 'maker'");
    expect(h.git('log', '-1', '--pretty=%s')).toBe('data: pull openapi payment-service @ a41c9e2f');

    const ov = (await h.app.inject({ method: 'GET', url: '/api/openapi' })).json<OpenApiOverview>();
    const svc = ov.services.find((s) => s.service === 'payment-service')!;
    expect(svc).toMatchObject({ files: 1, endpoints: 5, pulledCommit: 'a41c9e2ff' });
    const eps = ov.endpoints['payment-service']!;
    expect(eps.find((e) => e.path === '/payment-orders/{id}')!.test).toBe('needs-data');
    expect(eps.find((e) => e.method === 'GET' && e.path === '/payment-orders')!).toMatchObject({ test: 'new', workflows: ['Hủy lệnh thanh toán'] });
    expect(ov.services.map((s) => s.service)).toContain('notify-service');
  });

  it('pull without a GitLab token fails with AUTH_FAILED', async () => {
    h = await makeHarness({ gitlab: async () => null, plugins: [openapiRoutes] });
    const res = await h.app.inject({ method: 'POST', url: '/api/openapi/pull' });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('AUTH_FAILED');
  });
});
