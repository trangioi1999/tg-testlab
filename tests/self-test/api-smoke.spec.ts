import { test } from '@playwright/test';
import { FakeBpa } from '../../server/src/testing/fake-bpa.js';
import { loginAs } from '../../server/src/session/login.js';
import { loadDoc } from '../../server/src/openapi/doc.js';
import { planSmoke } from '../../server/src/openapi/generate.js';
import { defineSmoke, type SmokeTarget } from '../fixtures/api-smoke.js';

const orders = new Map<string, { id: string; status: string }>([['58213', { id: '58213', status: 'NEW' }]]);
let bpa: FakeBpa | undefined;
const target = async (): Promise<SmokeTarget> => {
  bpa ??= await new FakeBpa({
    users: { maker01: { password: 'pm', sas: [{ id: 'a', name: 'ABC' }] } },
    api: (method, path, body) => {
      if (method === 'GET' && path === '/payment-orders') return { status: 200, body: [...orders.values()] };
      if (method === 'GET' && path.startsWith('/payment-orders/')) {
        const o = orders.get(path.split('/')[2]!);
        return o ? { status: 200, body: { id: o.id } } : { status: 404 }; // missing "status": schema failure
      }
      if (method === 'POST' && path === '/payment-orders') {
        const b = body as Record<string, unknown>;
        if (!b?.['amount']) return { status: 400, body: { field: 'amount' } };
        return { status: 201, body: { id: '1', status: 'NEW' } };
      }
      return undefined;
    },
  }).start();
  const s = await loginAs(bpa.env(), { username: 'maker01', displayName: 'm', attributes: {}, passwordRef: 'x' }, 'pm', undefined);
  return { baseUrl: bpa.env().apiBaseUrl, envName: 'Fake', allowMutations: true, headers: { Authorization: `Bearer ${s.accessToken}` } };
};
test.afterAll(async () => { await bpa?.stop(); });

const doc = await loadDoc({
  openapi: '3.0.3', info: { title: 't', version: '1' },
  paths: {
    '/payment-orders': {
      get: { responses: { 200: { description: 'ok', content: { 'application/json': { schema: { type: 'array', items: { type: 'object', required: ['id', 'status'] } } } } } } },
      post: { requestBody: { content: { 'application/json': { schema: { type: 'object', required: ['amount'], properties: { amount: { type: 'integer', example: 5 }, note: { type: 'string' } } } } } }, responses: { 201: { description: 'ok' } } },
    },
    '/payment-orders/{id}': { get: { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok', content: { 'application/json': { schema: { type: 'object', required: ['id', 'status'] } } } } } } },
    '/beneficiaries/{code}': { get: { parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok' } } } },
  },
});
const cases = planSmoke(doc, { role: 'maker', operations: { 'GET /payment-orders/{id}': { params: { id: '58213' } } } });
// The schema case for GET /payment-orders/{id} must fail: mark it so this self-test passes when it does.
const schemaCase = cases.find((c) => c.operation === 'GET /payment-orders/{id}' && c.kind === 'ok')!;
schemaCase.name = '[mong đợi fail] ' + schemaCase.name;

test.describe('api smoke runtime', () => {
  test.beforeEach(({}, info) => { if (info.title.startsWith('[mong đợi fail]')) test.fail(); });
  defineSmoke('fake-payment', 'maker', cases, target);
});
