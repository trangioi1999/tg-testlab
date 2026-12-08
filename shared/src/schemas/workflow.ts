import { z } from 'zod';
import { SLUG } from '../ids.js';

export const CapturedSchema = z.object({
  routes: z.array(z.string()).default([]),
  remotes: z.array(z.string()).default([]),
  apis: z.array(z.string()).default([]),
});
export type Captured = z.infer<typeof CapturedSchema>;

export const WorkflowStepSchema = z.object({
  id: z.string().regex(SLUG),
  name: z.string().min(1),
  actor: z.string().min(1),
  run: z.string().regex(/^[a-zA-Z][\w-]*\.[a-zA-Z]\w*$/, 'run phải có dạng <area>.<hàm>'),
  with: z.record(z.string(), z.unknown()).optional(),
  expect: z.record(z.string(), z.unknown()).optional(),
  captured: CapturedSchema.optional(),
});
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;

export const ActorSchema = z.object({ role: z.string().min(1), context: z.string().optional() });
export type Actor = z.infer<typeof ActorSchema>;

export const WorkflowSchema = z.object({
  id: z.string().regex(SLUG),
  name: z.string().min(1),
  status: z.enum(['draft', 'ready']),
  tags: z.array(z.string()).default([]),
  actors: z.record(z.string(), ActorSchema),
  steps: z.array(WorkflowStepSchema),
}).superRefine((w, ctx) => {
  const ids = new Set<string>();
  w.steps.forEach((s, i) => {
    if (!(s.actor in w.actors)) {
      ctx.addIssue({ code: 'custom', path: ['steps', i, 'actor'], message: `Actor "${s.actor}" chưa khai báo trong actors` });
    }
    if (ids.has(s.id)) ctx.addIssue({ code: 'custom', path: ['steps', i, 'id'], message: `Trùng id bước "${s.id}"` });
    ids.add(s.id);
  });
});
export type Workflow = z.infer<typeof WorkflowSchema>;
