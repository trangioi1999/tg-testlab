import { z } from 'zod';
import { RUN_ID } from '../ids.js';

export const RunStatusSchema = z.enum(['queued', 'running', 'passed', 'failed', 'cancelled']);
export type RunStatus = z.infer<typeof RunStatusSchema>;
export const NodeStatusSchema = z.enum(['pending', 'running', 'passed', 'failed', 'skipped']);
export type NodeStatus = z.infer<typeof NodeStatusSchema>;
export const SessionModeSchema = z.enum(['isolated', 'same-window']);
export type SessionMode = z.infer<typeof SessionModeSchema>;

export const RunSummarySchema = z.object({
  id: z.string().regex(RUN_ID),
  kind: z.enum(['workflow', 'api', 'ticket']),
  title: z.string(),
  env: z.string(),
  status: RunStatusSchema,
  counts: z.object({ passed: z.number().int(), failed: z.number().int(), skipped: z.number().int() }),
  startedAt: z.string(),
  finishedAt: z.string().optional(),
  by: z.string(),
  sessionMode: SessionModeSchema,
});
export type RunSummary = z.infer<typeof RunSummarySchema>;

export interface RunNode {
  id: string;
  label: string;
  kind: 'workflow' | 'step' | 'switch' | 'api';
  status: NodeStatus;
  durationMs: number;
  error?: { message: string; request?: string; expected?: string; received?: string };
  artifacts: { screenshot?: string; video?: string; trace?: string };
  children: RunNode[];
}
export const RunNodeSchema: z.ZodType<RunNode> = z.lazy(() => z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['workflow', 'step', 'switch', 'api']),
  status: NodeStatusSchema,
  durationMs: z.number().nonnegative(),
  error: z.object({
    message: z.string(),
    request: z.string().optional(),
    expected: z.string().optional(),
    received: z.string().optional(),
  }).optional(),
  artifacts: z.object({ screenshot: z.string().optional(), video: z.string().optional(), trace: z.string().optional() }),
  children: z.array(RunNodeSchema),
}));
