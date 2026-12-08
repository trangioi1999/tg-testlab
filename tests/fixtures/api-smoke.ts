import { expect, test, type APIRequestContext } from '@playwright/test';
import { createRequire } from 'node:module';
import type AjvType from 'ajv';
import type addFormatsType from 'ajv-formats';
import { loginAs } from '../../server/src/session/login.js';
import type { SmokeCase } from '../../server/src/openapi/generate.js';
import { credentialsFor, loadRunData } from './data.js';

export interface SmokeTarget { baseUrl: string; headers: Record<string, string>; envName: string; allowMutations: boolean }

// ajv and ajv-formats are CommonJS; load them with require to avoid default-export interop differences.
const require = createRequire(import.meta.url);
const Ajv = (require('ajv') as typeof AjvType).default;
const addFormats = (require('ajv-formats') as typeof addFormatsType).default;
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);

/** Default target: TESTLAB_ENV's apiBaseUrl, a token of `role`, with its Service Agreement. */
async function defaultTarget(role: string): Promise<SmokeTarget> {
  const data = await loadRunData();
  const creds = await credentialsFor({ id: 'api', name: 'api', status: 'ready', tags: [], actors: { api: { role } }, steps: [] }, data)('api');
  const s = await loginAs(data.env, creds.user, creds.password, creds.context ?? creds.user.defaultContext);
  return {
    baseUrl: data.env.apiBaseUrl, envName: data.env.name,
    allowMutations: process.env['TESTLAB_ALLOW_MUTATIONS'] === '1' || data.env.allowMutations,
    headers: { Authorization: `Bearer ${s.accessToken}`, 'x-user-context': s.contextId },
  };
}

async function send(request: APIRequestContext, t: SmokeTarget, c: SmokeCase, auth: boolean) {
  const headers = auth ? t.headers : {};
  return request.fetch(`${t.baseUrl.replace(/\/$/, '')}${c.request.path}`, {
    method: c.request.method, headers, failOnStatusCode: false,
    ...(c.request.query ? { params: c.request.query } : {}),
    ...(c.request.body !== undefined ? { data: c.request.body } : {}),
  });
}

/** Smoke tests generated from OpenAPI (spec §7.2). Called by tests/api/<service>.spec.ts. */
export function defineSmoke(service: string, role: string, cases: SmokeCase[], target: () => Promise<SmokeTarget> = () => defaultTarget(role)): void {
  let cached: Promise<SmokeTarget> | undefined;
  const get = () => (cached ??= target());
  test.describe(service, { tag: `@api:${service}` }, () => {
    for (const c of cases) {
      test(c.name, async ({ request }) => {
        test.skip(!!c.skip, c.skip);
        const t = await get();
        test.skip(c.mutation && !t.allowMutations, `Tắt trên ${t.envName}: môi trường chưa cho phép POST, PUT, DELETE`);
        const res = await send(request, t, c, c.kind !== 'unauth');
        expect(c.expect.statuses, `${c.request.method} ${c.request.path} trả ${res.status()}: ${(await res.text()).slice(0, 300)}`).toContain(res.status());
        if (c.kind === 'ok' && c.expect.schema) {
          const body: unknown = await res.json().catch(() => undefined);
          const validate = ajv.compile(c.expect.schema);
          const ok = validate(body);
          expect(ok, `Body không khớp schema: ${ajv.errorsText(validate.errors, { separator: '; ' })}`).toBe(true);
        }
      });
    }
  });
}
