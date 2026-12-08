import { z } from 'zod';

export const OpenApiSourceSchema = z.object({
  service: z.string().min(1),
  repo: z.string().min(1),
  ref: z.string().default('develop'),
  globs: z.array(z.string()).min(1),
  pulledCommit: z.string().optional(),
  pulledAt: z.string().optional(),
});
export type OpenApiSource = z.infer<typeof OpenApiSourceSchema>;

export const HttpMethodSchema = z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
export type HttpMethod = z.infer<typeof HttpMethodSchema>;

export const EndpointSchema = z.object({
  method: HttpMethodSchema,
  path: z.string().startsWith('/'),
  tag: z.string(),
  test: z.enum(['yes', 'regenerate', 'new', 'needs-data']),
  lastResult: z.object({ status: z.enum(['passed', 'failed', 'skipped', 'not-run']), note: z.string().optional() }).optional(),
  workflows: z.array(z.string()).default([]),
});
export type Endpoint = z.infer<typeof EndpointSchema>;

export const SpecChangeSchema = z.object({
  kind: z.enum(['added', 'removed', 'changed']),
  breaking: z.boolean(),
  method: HttpMethodSchema,
  path: z.string(),
  note: z.string(),
});
export type SpecChange = z.infer<typeof SpecChangeSchema>;
