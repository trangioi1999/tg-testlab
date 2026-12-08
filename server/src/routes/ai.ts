import type { FastifyInstance } from 'fastify';
import { ROUTES, type TestCase, type Workflow } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { applyCleanup, proposeCleanup } from '../ai/cleanup.js';
import type { ClaudeOptions } from '../ai/claude.js';
import { exportMarkdown, exportXlsx } from '../testcases/export.js';
import { nextTestCaseKey, testCaseFromWorkflow } from '../testcases/from-workflow.js';
import { StoreError } from '../store/store.js';

const Params = z.object({ workflowId: z.string(), stepId: z.string() });

export function aiRoutes(ai: Omit<ClaudeOptions, 'cwd'> = { timeoutMs: 180_000 }) {
  return async (app: FastifyInstance, deps: AppDeps): Promise<void> => {
    const draftsDir = deps.local.path('drafts');
    const workflow = async (id: string, stepId: string) => {
      const wf = (await deps.store.get<Workflow>('workflow', id)).data;
      if (!wf.steps.some((s) => s.id === stepId)) throw new StoreError('NOT_FOUND', `Workflow ${id} không có bước ${stepId}`);
      return wf;
    };
    const cwd = async () => (await deps.store.get<{ frontend: { localPath?: string } }>('project', 'project').catch(() => null))?.data.frontend.localPath ?? deps.rootDir;

    app.get(ROUTES.getCleanup.path, async (req) => {
      const p = Params.parse(req.params);
      const refresh = (req.query as { refresh?: string }).refresh === '1';
      return proposeCleanup(await workflow(p.workflowId, p.stepId), p.stepId, draftsDir, { ...ai, cwd: await cwd() }, refresh);
    });

    app.post(ROUTES.applyCleanup.path, async (req, reply) => {
      const p = Params.parse(req.params);
      const { acceptedChangeIds } = z.object({ acceptedChangeIds: z.array(z.string()) }).parse(req.body);
      const wf = await workflow(p.workflowId, p.stepId);
      const files = await applyCleanup(wf, p.stepId, acceptedChangeIds, draftsDir, deps.rootDir);
      // First approved step of a workflow also gets a readable test case (spec §8.5).
      const cases = (await deps.store.list<TestCase>('testCase')).items.map((i) => i.data);
      if (!cases.some((c) => 'workflow' in c.source && c.source.workflow === wf.id)) {
        const key = nextTestCaseKey(cases.map((c) => c.key));
        await deps.store.put('testCase', key, testCaseFromWorkflow(wf, key), null);
        files.push(deps.store.pathOf('testCase', key));
      }
      await deps.git.commitPaths(files, `test: approve recorded step ${wf.id}/${p.stepId}`);
      return reply.status(204).send();
    });

    app.get('/api/test-cases/export', async (req, reply) => {
      const { format } = z.object({ format: z.enum(['xlsx', 'md']) }).parse(req.query);
      const cases = (await deps.store.list<TestCase>('testCase')).items.map((i) => i.data);
      if (format === 'md') return reply.type('text/markdown; charset=utf-8').header('content-disposition', 'attachment; filename="test-cases.md"').send(exportMarkdown(cases));
      return reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('content-disposition', 'attachment; filename="test-cases.xlsx"').send(await exportXlsx(cases));
    });
  };
}
