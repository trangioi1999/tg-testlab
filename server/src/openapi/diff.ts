import type { SpecChange } from '@tg/shared';
import { operations, opKey, type JsonSchema, type OpenApiDoc, type Operation } from './doc.js';

/** Flatten a schema into "a.b" → type; arrays use "[]". */
function fields(schema: JsonSchema | undefined, prefix = '', out = new Map<string, string>(), depth = 0): Map<string, string> {
  if (!schema || depth > 8) return out;
  const type = (schema['type'] as string | undefined) ?? (schema['properties'] ? 'object' : schema['items'] ? 'array' : 'any');
  if (prefix) out.set(prefix, type);
  if (type === 'object') {
    for (const [k, v] of Object.entries((schema['properties'] as Record<string, JsonSchema> | undefined) ?? {})) fields(v, prefix ? `${prefix}.${k}` : k, out, depth + 1);
  }
  if (type === 'array') fields(schema['items'] as JsonSchema | undefined, `${prefix}[]`, out, depth + 1);
  for (const key of ['allOf', 'oneOf', 'anyOf']) for (const s of (schema[key] as JsonSchema[] | undefined) ?? []) fields(s, prefix, out, depth + 1);
  return out;
}

function required(schema: JsonSchema | undefined): string[] {
  return (schema?.['required'] as string[] | undefined) ?? [];
}

const ok = (o: Operation) => Object.entries(o.responses).filter(([c]) => c.startsWith('2')).map(([, s]) => s);

function compare(a: Operation, b: Operation): SpecChange | null {
  const notes: string[] = [];
  let breaking = false;
  const newRequired = required(b.requestSchema).filter((f) => !required(a.requestSchema).includes(f));
  if (newRequired.length) { breaking = true; notes.push(`trường bắt buộc mới: ${newRequired.join(', ')}`); }
  if (b.requestRequired && !a.requestRequired) { breaking = true; notes.push('request body thành bắt buộc'); }
  const newReqParams = b.params.filter((p) => p.required && !a.params.some((q) => q.in === p.in && q.name === p.name));
  if (newReqParams.length) { breaking = true; notes.push(`tham số bắt buộc mới: ${newReqParams.map((p) => p.name).join(', ')}`); }
  const before = new Map<string, string>();
  const after = new Map<string, string>();
  for (const s of ok(a)) fields(s, '', before);
  for (const s of ok(b)) fields(s, '', after);
  const removed = [...before.keys()].filter((k) => !after.has(k));
  if (removed.length) { breaking = true; notes.push(`bỏ trường phản hồi: ${removed.join(', ')}`); }
  const retyped = [...before].filter(([k, t]) => after.has(k) && after.get(k) !== t && t !== 'any');
  if (retyped.length) { breaking = true; notes.push(`đổi kiểu: ${retyped.map(([k, t]) => `${k} ${t}→${after.get(k)}`).join(', ')}`); }
  if (!notes.length && JSON.stringify(a) !== JSON.stringify(b)) notes.push('thay đổi không phá vỡ tương thích');
  return notes.length ? { kind: 'changed', breaking, method: b.method, path: b.path, note: notes.join('; ') } : null;
}

/** Endpoint-level diff between two sets of documents of one service. */
export function diffSpecs(oldDocs: OpenApiDoc[], newDocs: OpenApiDoc[]): SpecChange[] {
  const index = (docs: OpenApiDoc[]) => new Map(docs.flatMap(operations).map((o) => [opKey(o), o]));
  const a = index(oldDocs);
  const b = index(newDocs);
  const out: SpecChange[] = [];
  for (const [k, o] of b) {
    const prev = a.get(k);
    if (!prev) out.push({ kind: 'added', breaking: false, method: o.method, path: o.path, note: 'endpoint mới' });
    else { const c = compare(prev, o); if (c) out.push(c); }
  }
  for (const [k, o] of a) if (!b.has(k)) out.push({ kind: 'removed', breaking: true, method: o.method, path: o.path, note: 'endpoint bị xóa' });
  return out;
}
