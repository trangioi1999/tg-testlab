import { z } from 'zod';
import { SessionModeSchema } from './run.js';

/** .testlab/local.yaml — per machine, never committed */
export const LocalConfigSchema = z.object({
  frontendPath: z.string().optional(),
  defaultEnv: z.string().default('uat'),
  sessionMode: SessionModeSchema.default('same-window'),
  workers: z.number().int().min(1).max(8).default(2),
  keepRunsDays: z.number().int().min(1).default(30),
});
export type LocalConfig = z.infer<typeof LocalConfigSchema>;

export const StatusSchema = z.object({
  gitlab: z.object({ ok: z.boolean(), user: z.string().optional(), hasToken: z.boolean() }),
  jira: z.object({ ok: z.boolean(), user: z.string().optional(), hasToken: z.boolean() }),
  ai: z.object({ available: z.boolean() }),
  secretKey: z.enum(['ok', 'missing', 'invalid']),
  git: z.object({ branch: z.string(), pending: z.number().int(), behind: z.number().int() }),
});
export type Status = z.infer<typeof StatusSchema>;
