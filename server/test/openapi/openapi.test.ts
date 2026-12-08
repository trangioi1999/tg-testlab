import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { diffSpecs } from '../../src/openapi/diff.js';
import { loadDoc, operations, type OpenApiDoc } from '../../src/openapi/doc.js';
import { generateSmoke, planSmoke } from '../../src/openapi/generate.js';
import { pullSpecs } from '../../src/openapi/pull.js';
import { FileStore } from '../../src/store/file-store.js';

let v1: OpenApiDoc;
let v2: OpenApiDoc;
beforeAll(async () => {
  v1 = await loadDoc(YAML.parse(await readFile(join(import.meta.dirname, '../fixtures/payment-v1.yaml'), 'utf8')));
  v2 = await loadDoc(YAML.parse(await readFile(join(import.meta.dirname, '../fixtures/payment-v2.yaml'), 'utf8')));
});

describe('operations', () => {
  it('lists method, path, tag and resolves $refs', () => {
    const ops = operations(v1);
    expect(ops.map((o) => `${o.method} ${o.path}`)).toEqual([
      'GET /payment-orders', 'POST /payment-orders', 'GET /payment-orders/{id}', 'PUT /payment-orders/{id}/approve', 'GET /beneficiaries/{code}',
    ]);
    expect(ops[0]!.tag).toBe('orders');
  });
});

describe('diffSpecs', () => {
  it('reports added endpoints, new required fields and removed response fields', () => {
    const changes = diffSpecs([v1], [v2]);
    expect(changes).toContainEqual(expect.objectContaining({ kind: 'added', breaking: false, method: 'POST', path: '/payment-orders/{id}/cancel-request' }));
    const approve = changes.find((c) => c.path === '/payment-orders/{id}/approve')!;
    expect(approve).toMatchObject({ kind: 'changed', breaking: true, method: 'PUT' });
    expect(approve.note).toContain('approvalNote');
    const get = changes.find((c) => c.method === 'GET' && c.path === '/payment-orders/{id}')!;
    expect(get).toMatchObject({ kind: 'changed', breaking: true });
    expect(get.note).toContain('amount');
    expect(diffSpecs([v1], [v1])).toEqual([]);
  });

  it('reports removed endpoints as breaking', () => {
    expect(diffSpecs([v2], [v1])).toContainEqual(expect.objectContaining({ kind: 'removed', breaking: true, path: '/payment-orders/{id}/cancel-request' }));
  });
});

describe('planSmoke', () => {
  it('per operation: 401 without token, status+schema with token, 400 when a required field is missing', () => {
    const cases = planSmoke(v1, { role: 'maker', operations: { 'GET /payment-orders/{id}': { params: { id: '58213' } } } });
    const of = (op: string) => cases.filter((c) => c.operation === op).map((c) => c.kind);
    expect(of('GET /payment-orders')).toEqual(['unauth', 'ok']);
    expect(of('POST /payment-orders')).toEqual(['unauth', 'ok', 'missing-required']);
    const ok = cases.find((c) => c.operation === 'POST /payment-orders' && c.kind === 'ok')!;
    expect(ok.request.body).toEqual({ amount: 15000000, beneficiary: 'Công ty XYZ' });
    expect(ok.expect.statuses).toEqual([201]);
    expect(ok.expect.schema).toMatchObject({ type: 'object', required: ['id', 'status'] });
    expect(ok.mutation).toBe(true);
    const missing = cases.find((c) => c.operation === 'POST /payment-orders' && c.kind === 'missing-required')!;
    expect(missing.request.body).toEqual({ beneficiary: 'Công ty XYZ' });
    expect(missing.expect.statuses).toEqual([400, 422]);
    expect(cases.find((c) => c.operation === 'GET /payment-orders/{id}' && c.kind === 'ok')!.request.path).toBe('/payment-orders/58213');
    expect(cases.find((c) => c.kind === 'unauth')!.expect.statuses).toEqual([401, 403]);
  });

  it('operations needing path data without fixtures are skipped with "cần dữ liệu"', () => {
    const cases = planSmoke(v1, { role: 'maker', operations: {} });
    const b = cases.filter((c) => c.operation === 'GET /beneficiaries/{code}');
    expect(b.every((c) => c.skip === 'cần dữ liệu')).toBe(true);
  });

  it('generated file is a single defineSmoke call with the cases', () => {
    const src = generateSmoke('payment-service', planSmoke(v1, { role: 'maker', operations: {} }), 'maker');
    expect(src).toContain("import { defineSmoke } from '../fixtures/api-smoke.js';");
    expect(src).toContain("defineSmoke('payment-service', 'maker', ");
    expect(src.startsWith('// Sinh tự động')).toBe(true);
  });
});

describe('pullSpecs', () => {
  it('keeps only OpenAPI files matching the globs, stores them, records the commit and the diff', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tl-oa-'));
    const store = new FileStore(root);
    const files: Record<string, string> = {
      'src/main/resources/openapi/payment.yaml': await readFile(join(import.meta.dirname, '../fixtures/payment-v1.yaml'), 'utf8'),
      'src/main/resources/openapi/other.yaml': 'kind: Deployment\n',
      'docs/readme.md': '# x',
    };
    const gitlab = {
      listTree: async () => Object.keys(files).map((path) => ({ path, type: 'blob' as const })),
      rawFile: async (_p: string, _r: string, path: string) => files[path]!,
      headCommit: async () => 'abc123',
    };
    const src = { service: 'payment-service', repo: 'bpa/payment-service', ref: 'develop', globs: ['**/*.yaml'] };
    const first = await pullSpecs(src, gitlab, root, store);
    expect(first).toMatchObject({ service: 'payment-service', commit: 'abc123' });
    expect(first.changes.filter((c) => c.kind === 'added')).toHaveLength(5);
    expect((await store.get('openapiSource', 'payment-service')).data).toMatchObject({ pulledCommit: 'abc123' });
    expect(await readFile(join(root, 'data/openapi/payment-service/src__main__resources__openapi__payment.yaml'), 'utf8')).toContain('openapi: 3.0.3');

    files['src/main/resources/openapi/payment.yaml'] = await readFile(join(import.meta.dirname, '../fixtures/payment-v2.yaml'), 'utf8');
    const second = await pullSpecs(src, gitlab, root, store);
    expect(second.changes.some((c) => c.breaking && c.path === '/payment-orders/{id}/approve')).toBe(true);
  });
});
