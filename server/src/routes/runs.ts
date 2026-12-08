import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { ROUTES, SSE_PATHS, type StartRunRequest, type Workflow } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import type { RunQueue } from '../runner/queue.js';
import type { RunStore } from '../runner/run-store.js';
import { sse } from '../sse.js';
import { StoreError } from '../store/store.js';

const StartRun = z.object({
  kind: z.enum(['workflow', 'api', 'ticket']),
  env: z.string().min(1),
  workflowIds: z.array(z.string()).optional(),
  services: z.array(z.string()).optional(),
  ticket: z.string().optional(),
  sessionMode: z.enum(['isolated', 'same-window']).optional(),
});

const TYPES: Record<string, string> = { '.webm': 'video/webm', '.png': 'image/png', '.jpg': 'image/jpeg', '.zip': 'application/zip', '.json': 'application/json', '.html': 'text/html', '.md': 'text/markdown' };

export function runRoutes(queue: RunQueue, store: RunStore, who: () => Promise<string>) {
  return async (app: FastifyInstance, deps: AppDeps): Promise<void> => {
    app.post(ROUTES.startRun.path, async (req) => {
      const body = StartRun.parse(req.body) as StartRunRequest;
      if (body.kind !== 'api' && body.kind !== 'ticket' && !body.workflowIds?.length) throw new StoreError('VALIDATION', 'Chọn ít nhất một workflow');
      await deps.store.get('environment', body.env).catch(() => { throw new StoreError('NOT_FOUND', `Không có môi trường ${body.env}`); });
      let title: string | undefined;
      if (body.kind === 'workflow') {
        const all = await deps.store.list<Workflow>('workflow');
        const missing = body.workflowIds!.filter((id) => !all.items.some((w) => w.data.id === id));
        if (missing.length) throw new StoreError('NOT_FOUND', `Không có workflow ${missing.join(', ')}`);
        title = body.workflowIds!.map((id) => all.items.find((w) => w.data.id === id)!.data.name).join(', ');
      }
      if (body.kind === 'ticket') title = `${body.ticket ?? 'Ticket'}: ${body.workflowIds?.length ?? 0} workflow, ${body.services?.length ?? 0} service`;
      const s = queue.enqueue(body, await who(), title);
      return { runId: s.id };
    });
    app.get(ROUTES.listRuns.path, () => queue.list());
    app.get(ROUTES.getRun.path, async (req) => {
      const { id } = z.object({ id: z.string() }).parse(req.params);
      try {
        return await store.get(id);
      } catch {
        throw new StoreError('NOT_FOUND', `Không có lần chạy ${id}`);
      }
    });
    app.post(ROUTES.cancelRun.path, async (req, reply) => {
      queue.cancel(z.object({ id: z.string() }).parse(req.params).id);
      return reply.status(204).send();
    });
    app.get(SSE_PATHS.run(':id').replace('%3Aid', ':id'), async (req, reply) => {
      const { id } = z.object({ id: z.string() }).parse(req.params);
      await sse(reply, queue.events(id));
    });
    app.get('/api/runs/:id/artifacts/*', async (req, reply) => {
      const { id, '*': rest } = z.object({ id: z.string(), '*': z.string() }).parse(req.params);
      let base: string;
      try { base = store.runDir(id); } catch { throw new StoreError('NOT_FOUND', 'Không có lần chạy này'); }
      const target = normalize(join(base, rest));
      if (!target.startsWith(base + sep)) throw new StoreError('VALIDATION', 'Đường dẫn không hợp lệ');
      const st = await stat(target).catch(() => null);
      if (!st?.isFile()) throw new StoreError('NOT_FOUND', 'Không có file này');
      return reply.type(TYPES[extname(target)] ?? 'application/octet-stream').send(createReadStream(target));
    });
  };
}
