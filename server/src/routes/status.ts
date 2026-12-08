import type { FastifyPluginAsync } from 'fastify';
import { ROUTES, type Status } from '@tg/shared';
import type { AppDeps } from '../app.js';

async function probe<T>(fn: () => Promise<T>, ms = 4000): Promise<T | null> {
  try {
    return await Promise.race([fn(), new Promise<null>((r) => setTimeout(() => r(null), ms).unref())]);
  } catch {
    return null;
  }
}

export const statusRoutes: FastifyPluginAsync<{ deps: AppDeps }> = async (app, { deps }) => {
  app.get(ROUTES.status.path, async (): Promise<Status> => {
    const [glToken, jiraToken, secretKey, git, ai] = await Promise.all([
      deps.tokens.get('gitlab'), deps.tokens.get('jira'), deps.secrets.check(),
      deps.git.status().catch(() => ({ branch: '?', pending: 0, behind: 0 })),
      deps.aiAvailable ? deps.aiAvailable().catch(() => false) : Promise.resolve(false),
    ]);
    const gl = glToken && deps.gitlab ? await probe(async () => (await deps.gitlab!())?.me()) : null;
    const jr = jiraToken && deps.jira ? await probe(async () => (await deps.jira!())?.myself()) : null;
    const jiraUser = jr?.name ?? jr?.displayName;
    return {
      gitlab: { ok: !!gl, hasToken: !!glToken, ...(gl ? { user: gl.username } : {}) },
      jira: { ok: !!jr, hasToken: !!jiraToken, ...(jiraUser ? { user: jiraUser } : {}) },
      ai: { available: ai },
      secretKey,
      git,
    };
  });
};
