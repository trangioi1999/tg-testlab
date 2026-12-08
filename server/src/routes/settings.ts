import type { FastifyPluginAsync } from 'fastify';
import { ROUTES } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { StoreError } from '../store/store.js';

export const settingsRoutes: FastifyPluginAsync<{ deps: AppDeps }> = async (app, { deps }) => {
  app.get(ROUTES.getLocalConfig.path, () => deps.local.get());
  app.put(ROUTES.saveLocalConfig.path, (req) => deps.local.save(req.body));

  app.put(ROUTES.setToken.path, async (req, reply) => {
    const { service } = z.object({ service: z.enum(['gitlab', 'jira']) }).parse(req.params);
    const { token } = z.object({ token: z.string().trim().min(1) }).parse(req.body);
    await deps.tokens.set(service, token);
    return reply.status(204).send();
  });

  app.put(ROUTES.setSecretKey.path, async (req, reply) => {
    const { key } = z.object({ key: z.string().trim() }).parse(req.body);
    if (Buffer.from(key, 'base64').length !== 32) throw new StoreError('VALIDATION', 'Khóa phải là 32 byte mã hóa base64');
    const previous = deps.secrets.currentKey;
    deps.secrets.setKey(key);
    if ((await deps.secrets.check()) !== 'ok') {
      deps.secrets.setKey(previous);
      throw new StoreError('SECRET_KEY_INVALID', 'Khóa này không mở được secrets.enc.yaml của team');
    }
    await deps.local.writeKey(key);
    return reply.status(204).send();
  });

  app.post(ROUTES.gitSync.path, () => deps.git.sync());
};
