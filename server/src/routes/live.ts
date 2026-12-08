import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import type { FastifyInstance } from 'fastify';
import { ROUTES, SSE_PATHS, type Environment, type LiveCommand, type Workflow } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { LiveSession } from '../live/live-session.js';
import { operations } from '../openapi/doc.js';
import { readServiceDocs } from '../openapi/pull.js';
import { credentialsResolver } from '../session/credentials.js';
import { sse } from '../sse.js';
import { StoreError } from '../store/store.js';

const Command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('switch'), actor: z.string() }),
  z.object({ type: z.literal('gotoStep'), index: z.number().int().min(0) }),
  z.object({ type: z.literal('record'), on: z.boolean() }),
  z.object({ type: z.literal('autoRunStep'), index: z.number().int().min(0) }),
  z.object({ type: z.literal('stop') }),
]);

async function apiTemplates(deps: AppDeps): Promise<string[]> {
  const services = (await deps.store.list<{ service: string }>('openapiSource')).items.map((i) => i.data.service);
  const out: string[] = [];
  for (const s of services) for (const d of await readServiceDocs(deps.rootDir, s)) out.push(...operations(d.doc).map((o) => o.path));
  return out;
}

type StepFn = (page: Page, ctx: { shared: Record<string, unknown>; with: Record<string, unknown>; waitForApi: (spec: string, timeoutMs?: number) => Promise<unknown> }) => Promise<void>;

/** Run a registered step (tests/steps) inside the live browser: same code as a Playwright run. */
function stepRunner(rootDir: string, env: Environment) {
  const shared: Record<string, unknown> = {};
  const url = (p: string) => pathToFileURL(join(rootDir, p)).href;
  return async (run: string, page: Page, withData: Record<string, unknown>) => {
    const { getStep } = await import(url('tests/fixtures/registry.ts')) as { getStep: (r: string) => StepFn };
    await import(`${url('tests/steps/index.ts')}?t=${Date.now()}`); // picks up steps approved since the last call
    const { apiMatcher } = await import(url('tests/fixtures/lab.ts')) as { apiMatcher: (base: string, spec: string) => (r: unknown) => boolean };
    await getStep(run)(page, {
      shared, with: withData,
      waitForApi: (spec, timeoutMs = 15_000) => page.waitForResponse(apiMatcher(env.apiBaseUrl, spec) as never, { timeout: timeoutMs }),
    });
  };
}

export function liveRoutes(opts: { headless?: boolean } = {}) {
  return async (app: FastifyInstance, deps: AppDeps): Promise<void> => {
    const sessions = new Map<string, LiveSession>();
    const draftsDir = deps.local.path('drafts');

    app.post(ROUTES.startLive.path, async (req) => {
      const { workflowId, env: envId } = z.object({ workflowId: z.string(), env: z.string() }).parse(req.body);
      if ([...sessions.values()].some((s) => !s.ended)) throw new StoreError('CONFLICT', 'Đang có một live session mở. Dừng phiên đó trước.');
      const wf = (await deps.store.get<Workflow>('workflow', workflowId)).data;
      const env = (await deps.store.get<Environment>('environment', envId)).data;
      const id = randomUUID();
      const live = new LiveSession({
        id, workflow: wf, env, draftsDir, headless: opts.headless ?? false,
        runStep: stepRunner(deps.rootDir, env),
        apiTemplates: await apiTemplates(deps),
        credentials: credentialsResolver(wf, env, deps.store, deps.secrets),
        saveWorkflow: async (w) => {
          const cur = await deps.store.get<Workflow>('workflow', w.id);
          const merged = { ...cur.data, steps: cur.data.steps.map((s) => ({ ...s, ...(w.steps.find((x) => x.id === s.id)?.captured ? { captured: w.steps.find((x) => x.id === s.id)!.captured } : {}) })) };
          await deps.store.put('workflow', w.id, merged, cur.revision);
          await deps.git.commitPaths([deps.store.pathOf('workflow', w.id)], `data: record workflow ${w.id}`);
        },
      });
      sessions.set(id, live);
      await live.start();
      return { sessionId: id };
    });

    const get = (id: string) => {
      const s = sessions.get(id);
      if (!s) throw new StoreError('NOT_FOUND', 'Live session không tồn tại hoặc đã đóng');
      return s;
    };

    app.post(ROUTES.liveCommand.path, async (req, reply) => {
      const { sessionId } = z.object({ sessionId: z.string() }).parse(req.params);
      await get(sessionId).command(Command.parse(req.body) as LiveCommand);
      return reply.status(204).send();
    });

    app.get(SSE_PATHS.live(':sessionId').replace('%3AsessionId', ':sessionId'), async (req, reply) => {
      const { sessionId } = z.object({ sessionId: z.string() }).parse(req.params);
      await sse(reply, get(sessionId).events());
    });

    app.get('/api/live/drafts/*', async (req, reply) => {
      const rest = (req.params as { '*': string })['*'];
      const target = normalize(join(draftsDir, rest));
      if (!target.startsWith(draftsDir + sep)) throw new StoreError('VALIDATION', 'Đường dẫn không hợp lệ');
      return reply.type(target.endsWith('.png') ? 'image/png' : 'text/plain; charset=utf-8').send(createReadStream(target));
    });

    app.addHook('onClose', async () => {
      for (const s of sessions.values()) if (!s.ended) await s.command({ type: 'stop' }).catch(() => undefined);
    });
  };
}
