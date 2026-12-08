import { z } from 'zod';

export const ProjectSchema = z.object({
  name: z.string().min(1),
  gitlab: z.object({ baseUrl: z.url() }),
  jira: z.object({
    baseUrl: z.url(),
    deployment: z.enum(['cloud', 'server']),
    projectKeys: z.array(z.string().min(1)),
  }),
  frontend: z.object({
    repo: z.string().min(1),
    localPath: z.string().optional(),
    nx: z.boolean().default(true),
  }),
  backend: z.array(z.object({
    service: z.string().min(1),
    repo: z.string().min(1),
    openapi: z.array(z.string().min(1)).min(1),
  })),
});
export type Project = z.infer<typeof ProjectSchema>;
