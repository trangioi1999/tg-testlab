import { z } from 'zod';
import { TEST_CASE_KEY } from '../ids.js';

export const TestCaseSchema = z.object({
  key: z.string().regex(TEST_CASE_KEY),
  title: z.string().min(1),
  source: z.union([
    z.object({ workflow: z.string() }),
    z.object({ jira: z.string() }),
    z.object({ openapi: z.string() }),
  ]),
  origin: z.enum(['recorded', 'ai-draft', 'manual']),
  reviewStatus: z.enum(['draft', 'reviewed']),
  preconditions: z.array(z.string()).default([]),
  steps: z.array(z.object({
    actor: z.string(),
    action: z.string().min(1),
    expected: z.string().min(1),
    screenshot: z.boolean().optional(),
  })),
});
export type TestCase = z.infer<typeof TestCaseSchema>;
