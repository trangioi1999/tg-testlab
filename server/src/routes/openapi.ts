import type { FastifyInstance } from 'fastify';
import { ROUTES } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { overview, pullAll, regenerate } from '../openapi/service.js';

const Q = z.object({ service: z.string().optional() });

export async function openapiRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get(ROUTES.listOpenApiSources.path, () => overview(deps));
  app.post(ROUTES.pullOpenApi.path, (req) => pullAll(deps, Q.parse(req.query).service));
  app.post(ROUTES.regenerateApiTests.path, async (req, reply) => {
    const { service } = Q.parse(req.query);
    const services = service ? [service] : (await overview(deps)).services.map((s) => s.service);
    const files = [];
    for (const s of services) files.push(await regenerate(deps, s));
    await deps.git.commitPaths(files, `test: regenerate api smoke ${services.join(', ')}`);
    return reply.status(204).send();
  });
}
