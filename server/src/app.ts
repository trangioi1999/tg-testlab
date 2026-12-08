import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { UserHealth } from '@tg/shared';
import { errorHandler } from './errors.js';
import type { GitSync } from './git/git-sync.js';
import type { GitLabClient } from './integrations/gitlab/gitlab-client.js';
import type { JiraClient } from './integrations/jira/jira-client.js';
import type { LocalConfigFile } from './local-config.js';
import { dataRoutes } from './routes/data.js';
import { settingsRoutes } from './routes/settings.js';
import { statusRoutes } from './routes/status.js';
import { userRoutes } from './routes/users.js';
import type { SecretsFile } from './secrets/secrets-file.js';
import type { TokenStore } from './secrets/token-store.js';
import type { Store } from './store/store.js';

export interface AppDeps {
  rootDir: string;
  store: Store;
  git: GitSync;
  secrets: SecretsFile;
  tokens: TokenStore;
  local: LocalConfigFile;
  /** Built from data/project.yaml + the stored token; null when not configured. */
  gitlab?: () => Promise<GitLabClient | null>;
  jira?: () => Promise<JiraClient | null>;
  aiAvailable?: () => Promise<boolean>;
  /** Log a user in on an environment (session engine, Task S6). */
  checkUser?: (env: string, username: string) => Promise<UserHealth>;
  /** Extra route plugins added by later tasks (runner, live, openapi, tickets). */
  plugins?: ((app: FastifyInstance, deps: AppDeps) => Promise<void>)[];
}

const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export async function createApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: process.env['LOG_LEVEL'] ?? 'warn' }, bodyLimit: 10 * 1024 * 1024 });
  app.setErrorHandler(errorHandler);

  app.addHook('onRequest', async (req, reply) => {
    if (!LOCAL.has(req.socket.remoteAddress ?? req.ip)) {
      return reply.status(403).send({ code: 'VALIDATION', message: 'TestLab chỉ nhận kết nối từ máy này (localhost).' });
    }
  });

  await app.register(fastifyMultipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

  await app.register(statusRoutes, { deps });
  await app.register(dataRoutes, { deps });
  await app.register(userRoutes, { deps });
  await app.register(settingsRoutes, { deps });
  for (const p of deps.plugins ?? []) await p(app, deps);

  const dist = join(deps.rootDir, 'app/dist/app/browser');
  const hasApp = existsSync(join(dist, 'index.html'));
  if (hasApp) await app.register(fastifyStatic, { root: dist, wildcard: false });

  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith('/api/') || !hasApp || req.method !== 'GET') {
      return reply.status(404).send({ code: 'NOT_FOUND', message: `Không có đường dẫn ${req.method} ${req.url.split('?')[0]}` });
    }
    return reply.type('text/html').send(await readFile(join(dist, 'index.html')));
  });

  return app;
}
