import type { FastifyInstance } from 'fastify';
import { ROUTES, type OpenApiSource, type Project, type Workflow } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import type { RunStore } from '../runner/run-store.js';
import { StoreError } from '../store/store.js';
import { analyzeTicket, failuresOf, runComment } from '../tickets/analyze.js';

const Key = z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/, 'Mã ticket không hợp lệ') });

export function ticketRoutes(runs: RunStore, claudeBin?: string) {
  return async (app: FastifyInstance, deps: AppDeps): Promise<void> => {
    const clients = async () => {
      const jira = deps.jira ? await deps.jira() : null;
      if (!jira) throw new StoreError('VALIDATION', 'Chưa có Jira token. Vào Cài đặt để thêm.');
      const gitlab = deps.gitlab ? await deps.gitlab() : null;
      if (!gitlab) throw new StoreError('VALIDATION', 'Chưa có GitLab token. Vào Cài đặt để thêm.');
      return { jira, gitlab };
    };

    app.get(ROUTES.analyzeTicket.path, async (req) => {
      const { key } = Key.parse(req.params);
      const { jira, gitlab } = await clients();
      const ai = deps.aiAvailable && (await deps.aiAvailable().catch(() => false)) ? { timeoutMs: 120_000, ...(claudeBin ? { bin: claudeBin } : {}) } : undefined;
      return analyzeTicket(key, {
        rootDir: deps.rootDir, jira, gitlab,
        project: (await deps.store.get<Project>('project', 'project')).data,
        workflows: (await deps.store.list<Workflow>('workflow')).items.map((i) => i.data),
        sources: (await deps.store.list<OpenApiSource>('openapiSource')).items.map((i) => i.data),
        ...(ai ? { ai } : {}),
      });
    });

    app.post(ROUTES.commentTicket.path, async (req, reply) => {
      const { key } = Key.parse(req.params);
      const { runId } = z.object({ runId: z.string() }).parse(req.body);
      const run = await runs.get(runId).catch(() => null);
      if (!run) throw new StoreError('NOT_FOUND', `Không có lần chạy ${runId}`);
      if (run.summary.status === 'running' || run.summary.status === 'queued') throw new StoreError('VALIDATION', 'Lần chạy chưa xong');
      const { jira } = await clients();
      await jira.addComment(key, runComment(run.summary, failuresOf(run.tree)));
      return reply.status(204).send();
    });
  };
}
