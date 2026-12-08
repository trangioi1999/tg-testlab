import { opKey, operations, type JsonSchema, type OpenApiDoc, type Operation } from './doc.js';

export interface SmokeFixtures {
  /** Role whose token calls the API (default maker). */
  role: string;
  /** "METHOD /path" → path/query values and an optional body. */
  operations: Record<string, { params?: Record<string, string>; query?: Record<string, string>; body?: unknown }>;
}

export interface SmokeCase {
  name: string;
  operation: string;
  kind: 'unauth' | 'ok' | 'missing-required';
  mutation: boolean;
  skip?: string;
  request: { method: string; path: string; query?: Record<string, string>; body?: unknown };
  expect: { statuses: number[]; schema?: JsonSchema };
}

/** Example or the smallest valid value for a schema. */
export function sample(schema: JsonSchema | undefined, depth = 0): unknown {
  if (!schema || depth > 6) return null;
  for (const k of ['example', 'default']) if (schema[k] !== undefined) return schema[k];
  const examples = schema['examples'];
  if (Array.isArray(examples) && examples.length) return examples[0];
  const en = schema['enum'];
  if (Array.isArray(en) && en.length) return en[0];
  const all = (schema['allOf'] ?? schema['oneOf'] ?? schema['anyOf']) as JsonSchema[] | undefined;
  if (all?.length) return sample(schema['allOf'] ? Object.assign({}, ...all) : all[0], depth + 1);
  const type = schema['type'] ?? (schema['properties'] ? 'object' : undefined);
  switch (type) {
    case 'object': {
      const props = (schema['properties'] as Record<string, JsonSchema> | undefined) ?? {};
      const req = (schema['required'] as string[] | undefined) ?? [];
      return Object.fromEntries(req.filter((k) => props[k]).map((k) => [k, sample(props[k], depth + 1)]));
    }
    case 'array': return [];
    case 'integer':
    case 'number': return (schema['minimum'] as number | undefined) ?? 1;
    case 'boolean': return true;
    case 'string': {
      const f = schema['format'];
      if (f === 'date') return '2026-01-01';
      if (f === 'date-time') return '2026-01-01T00:00:00Z';
      if (f === 'uuid') return '00000000-0000-0000-0000-000000000000';
      if (f === 'email') return 'test@example.com';
      return 'test';
    }
    default: return null;
  }
}

function okStatuses(o: Operation): number[] {
  const codes = Object.keys(o.responses).filter((c) => /^2\d\d$/.test(c)).map(Number);
  return codes.length ? codes : [200];
}

/** Test cases for every operation (spec §7.2). */
export function planSmoke(doc: OpenApiDoc, fx: SmokeFixtures): SmokeCase[] {
  const out: SmokeCase[] = [];
  for (const o of operations(doc)) {
    const key = opKey(o);
    const f = fx.operations[key] ?? {};
    const mutation = o.method !== 'GET';
    let skip: string | undefined;
    let path = o.path;
    for (const p of o.params.filter((x) => x.in === 'path')) {
      const v = f.params?.[p.name] ?? (p.example !== undefined ? String(p.example) : undefined);
      if (v === undefined) { skip = 'cần dữ liệu'; continue; }
      path = path.replace(`{${p.name}}`, encodeURIComponent(v));
    }
    const query: Record<string, string> = { ...f.query };
    for (const p of o.params.filter((x) => x.in === 'query' && x.required && !(x.name in query))) query[p.name] = String(sample(p.schema) ?? 'test');
    const body = o.requestSchema ? (f.body ?? sample(o.requestSchema)) : undefined;
    const req = { method: o.method, path, ...(Object.keys(query).length ? { query } : {}), ...(body !== undefined ? { body } : {}) };
    const base = { operation: key, mutation, ...(skip ? { skip } : {}) };
    out.push({ ...base, kind: 'unauth', name: `${key}: không có token thì bị từ chối`, request: req, expect: { statuses: [401, 403] } });
    const schema = o.responses[String(okStatuses(o)[0])];
    out.push({ ...base, kind: 'ok', name: `${key}: có token thì đúng status và schema`, request: req, expect: { statuses: okStatuses(o), ...(schema ? { schema } : {}) } });
    const reqd = (o.requestSchema?.['required'] as string[] | undefined) ?? [];
    if (reqd.length && body && typeof body === 'object' && !Array.isArray(body)) {
      const { [reqd[0]!]: _drop, ...rest } = body as Record<string, unknown>;
      void _drop;
      out.push({ ...base, kind: 'missing-required', name: `${key}: thiếu ${reqd[0]} thì trả 400`, request: { ...req, body: rest }, expect: { statuses: [400, 422] } });
    }
  }
  return out;
}

/** The generated tests/api/<service>.spec.ts. Regenerated on every pull, never edited by hand. */
export function generateSmoke(service: string, cases: SmokeCase[], role: string): string {
  return [
    `// Sinh tự động bởi TG TestLab từ OpenAPI của ${service}. Không sửa tay: sửa data/openapi/${service}/fixtures.yaml rồi sinh lại.`,
    `import { defineSmoke } from '../fixtures/api-smoke.js';`,
    '',
    `defineSmoke(${JSON.stringify(service).replace(/"/g, "'")}, ${JSON.stringify(role).replace(/"/g, "'")}, ${JSON.stringify(cases, null, 2)});`,
    '',
  ].join('\n');
}
