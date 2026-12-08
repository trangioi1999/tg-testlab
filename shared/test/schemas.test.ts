import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import {
  EnvironmentSchema, FIXTURES, ROUTES, TestCaseSchema, WorkflowSchema, parseYaml, stringifyStable,
} from '../src/index.js';

const workflowYaml = `id: duyet-lenh-thanh-toan
name: Duyệt lệnh thanh toán
status: ready
tags:
  - payment
actors:
  maker:
    role: maker
    context: Công ty ABC
  approver:
    role: approver
steps:
  - id: tao-lenh
    name: Tạo lệnh thanh toán
    actor: maker
    run: payment.createOrder
    with:
      amount: 15000000
  - id: phe-duyet
    name: Phê duyệt
    actor: approver
    run: payment.approveOrder
    expect:
      status: Đã duyệt
`;

describe('WorkflowSchema', () => {
  it('accepts the spec example and round-trips byte-identical', () => {
    const r = parseYaml(WorkflowSchema, workflowYaml);
    expect(r.ok).toBe(true);
    if (r.ok) expect(stringifyStable(WorkflowSchema, r.data)).toBe(workflowYaml);
  });

  it('rejects a step whose actor is not declared', () => {
    const bad = workflowYaml.replace('actor: approver', 'actor: checker');
    const r = parseYaml(WorkflowSchema, bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Actor "checker" chưa khai báo');
  });

  it('writes keys in schema order whatever the input order', () => {
    const shuffled = YAML.parse(workflowYaml) as Record<string, unknown>;
    const reordered = Object.fromEntries(Object.entries(shuffled).reverse());
    expect(stringifyStable(WorkflowSchema, reordered as never)).toBe(workflowYaml);
  });
});

describe('other schemas', () => {
  it('rejects a non-URL Keycloak issuer', () => {
    const env = structuredClone(FIXTURES.environments[0]!.data);
    expect(EnvironmentSchema.safeParse({ ...env, keycloak: { ...env.keycloak, issuer: 'sso-uat' } }).success).toBe(false);
  });

  it('rejects test case key TC-1', () => {
    const t = structuredClone(FIXTURES.testCases[0]!.data);
    expect(TestCaseSchema.safeParse({ ...t, key: 'TC-1' }).success).toBe(false);
  });

  it('parseYaml reports broken YAML without throwing', () => {
    const r = parseYaml(WorkflowSchema, 'id: [unclosed');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^YAML không hợp lệ/);
  });
});

describe('contract', () => {
  it('fixtures cover every mockup list', () => {
    expect(FIXTURES.workflows).toHaveLength(6);
    expect(FIXTURES.runs.map((r) => r.id)).toContain('RUN-1041');
    expect(FIXTURES.runDetails['RUN-1041']!.tree[0]!.children).toHaveLength(6);
    expect(FIXTURES.users['uat']).toHaveLength(7);
    expect(FIXTURES.testCases.map((t) => t.data.key)).toEqual(['TC-0001', 'TC-0002', 'TC-0003', 'TC-0004', 'TC-0005', 'TC-0006', 'TC-0007', 'TC-0008']);
  });

  it('routes are unique per method and path', () => {
    const keys = Object.values(ROUTES).map((r) => `${r.method} ${r.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of Object.values(ROUTES)) expect(r.path.startsWith('/api/')).toBe(true);
  });
});
