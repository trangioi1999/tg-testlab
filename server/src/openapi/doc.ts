import SwaggerParser from '@apidevtools/swagger-parser';
import type { HttpMethod } from '@tg/shared';

export type JsonSchema = Record<string, unknown>;
export interface OpenApiDoc { openapi?: string; swagger?: string; paths?: Record<string, Record<string, unknown>> }

export interface Param { name: string; in: 'path' | 'query' | 'header' | 'cookie'; required: boolean; schema: JsonSchema; example?: unknown }
export interface Operation {
  method: HttpMethod;
  path: string;
  tag: string;
  params: Param[];
  requestSchema?: JsonSchema;
  requestRequired: boolean;
  /** status code → response JSON schema (undefined when the response has no JSON body) */
  responses: Record<string, JsonSchema | undefined>;
}

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Resolve every $ref (circular ones are left as-is). */
export async function loadDoc(raw: unknown): Promise<OpenApiDoc> {
  return (await SwaggerParser.dereference(structuredClone(raw) as never, { dereference: { circular: 'ignore' } })) as OpenApiDoc;
}

export function isOpenApi(raw: unknown): boolean {
  return !!raw && typeof raw === 'object' && ('openapi' in raw || 'swagger' in raw);
}

const jsonOf = (content: unknown): JsonSchema | undefined => {
  if (!content || typeof content !== 'object') return undefined;
  const c = content as Record<string, { schema?: JsonSchema }>;
  const key = Object.keys(c).find((k) => k.includes('json')) ?? Object.keys(c)[0];
  return key ? c[key]?.schema : undefined;
};

export function operations(doc: OpenApiDoc): Operation[] {
  const out: Operation[] = [];
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    const shared = (item['parameters'] as Param[] | undefined) ?? [];
    for (const m of METHODS) {
      const op = item[m.toLowerCase()] as Record<string, unknown> | undefined;
      if (!op) continue;
      const own = (op['parameters'] as (Param & { schema?: JsonSchema; type?: string })[] | undefined) ?? [];
      const merged = new Map<string, Param>();
      for (const p of [...shared, ...own]) {
        if ((p.in as string) === 'body') continue;
        merged.set(`${p.in}:${p.name}`, { name: p.name, in: p.in, required: !!p.required || p.in === 'path', schema: p.schema ?? ((p as { type?: string }).type ? { type: (p as { type?: string }).type } : {}), ...(p.example !== undefined ? { example: p.example } : {}) });
      }
      const bodyParam = own.find((p) => (p.in as string) === 'body') as { schema?: JsonSchema; required?: boolean } | undefined;
      const rb = op['requestBody'] as { content?: unknown; required?: boolean } | undefined;
      const requestSchema = rb ? jsonOf(rb.content) : bodyParam?.schema;
      const responses: Record<string, JsonSchema | undefined> = {};
      for (const [code, r] of Object.entries((op['responses'] as Record<string, { content?: unknown; schema?: JsonSchema }> | undefined) ?? {})) {
        responses[code] = r.content ? jsonOf(r.content) : r.schema;
      }
      out.push({
        method: m, path, tag: ((op['tags'] as string[] | undefined) ?? ['default'])[0]!,
        params: [...merged.values()],
        ...(requestSchema ? { requestSchema } : {}),
        requestRequired: !!(rb?.required ?? bodyParam?.required),
        responses,
      });
    }
  }
  return out;
}

export const opKey = (o: { method: string; path: string }) => `${o.method} ${o.path}`;
