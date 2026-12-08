import YAML from 'yaml';
import type { z } from 'zod';

/**
 * Validate `value` with `schema` and write it as YAML with keys in the schema's
 * declared order, indent 2, no line wrapping. Same input always gives the same bytes.
 */
export function stringifyStable<S extends z.ZodType>(schema: S, value: z.input<S>): string {
  const parsed = schema.parse(value);
  return YAML.stringify(parsed, { indent: 2, lineWidth: 0, minContentWidth: 0 });
}

export type ParseResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Parse YAML text and validate it. Never throws: returns a readable error instead. */
export function parseYaml<S extends z.ZodType>(schema: S, text: string): ParseResult<z.output<S>> {
  let raw: unknown;
  try {
    raw = YAML.parse(text);
  } catch (e) {
    return { ok: false, error: `YAML không hợp lệ: ${(e as Error).message}` };
  }
  const res = schema.safeParse(raw);
  if (res.success) return { ok: true, data: res.data };
  const msg = res.error.issues.map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; ');
  return { ok: false, error: msg };
}
