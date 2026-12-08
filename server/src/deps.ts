import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Project } from '@tg/shared';
import type { AppDeps } from './app.js';
import { GitSync } from './git/git-sync.js';
import { GitLabClient } from './integrations/gitlab/gitlab-client.js';
import { JiraClient } from './integrations/jira/jira-client.js';
import { LocalConfigFile } from './local-config.js';
import { checkUserHealth } from './session/check-user.js';
import { playwrightExecutor } from './runner/playwright-job.js';
import { RunQueue } from './runner/queue.js';
import { RunStore } from './runner/run-store.js';
import { runRoutes } from './routes/runs.js';
import { openapiRoutes } from './routes/openapi.js';
import { liveRoutes } from './routes/live.js';
import { aiRoutes } from './routes/ai.js';
import { ticketRoutes } from './routes/tickets.js';
import { SecretsFile } from './secrets/secrets-file.js';
import { ChainTokenStore, EnvTokenStore, KeychainTokenStore, type TokenStore } from './secrets/token-store.js';
import { FileStore } from './store/file-store.js';

const run = promisify(execFile);

/** Wire the real dependencies for a repo checkout at `rootDir`. */
export async function buildDeps(rootDir: string, env: NodeJS.ProcessEnv = process.env): Promise<AppDeps> {
  return (await buildRuntime(rootDir, env)).deps;
}

/** Dependencies plus the run queue, for the server and the CLI. */
export async function buildRuntime(rootDir: string, env: NodeJS.ProcessEnv = process.env): Promise<{ deps: AppDeps; queue: RunQueue; runStore: RunStore; who: () => Promise<string> }> {
  const store = new FileStore(rootDir);
  const local = new LocalConfigFile(join(rootDir, '.testlab'));
  const key = env['TESTLAB_KEY'] || (await local.readKey());
  const tokens: TokenStore = env['CI'] ? new EnvTokenStore(env) : new ChainTokenStore(new EnvTokenStore(env), new KeychainTokenStore());
  const project = async () => (await store.get<Project>('project', 'project').catch(() => null))?.data ?? null;

  let aiCache: boolean | undefined;
  const claudeBin = env['TESTLAB_CLAUDE_BIN'] || 'claude';
  const secrets = new SecretsFile(join(rootDir, 'secrets.enc.yaml'), key);
  const who = async () => (await run('git', ['config', 'user.name'], { cwd: rootDir }).then((r) => r.stdout.trim(), () => '')) || process.env['USER'] || 'Tôi';

  const runStore = new RunStore(join(rootDir, '.testlab/runs'));
  const localCfg = await local.get();
  await runStore.prune(localCfg.keepRunsDays).catch(() => undefined);
  const queue: RunQueue = new RunQueue(runStore, playwrightExecutor({
    rootDir, store,
    request: (id) => queue.request(id),
    secretKey: () => secrets.currentKey,
    workers: async () => (await local.get()).workers,
  }), { defaultSessionMode: localCfg.sessionMode });
  await queue.init();

  const deps: AppDeps = {
    plugins: [runRoutes(queue, runStore, who), openapiRoutes, liveRoutes({ headless: env['TESTLAB_LIVE_HEADLESS'] === '1' }), aiRoutes({ timeoutMs: 180_000, bin: claudeBin }), ticketRoutes(runStore, claudeBin)],
    rootDir,
    store,
    git: new GitSync(rootDir),
    secrets,
    checkUser: (envId, username) => checkUserHealth(store, secrets, envId, username),
    tokens,
    local,
    gitlab: async () => {
      const [p, token] = await Promise.all([project(), tokens.get('gitlab')]);
      return p && token ? new GitLabClient({ baseUrl: p.gitlab.baseUrl, token }) : null;
    },
    jira: async () => {
      const [p, token] = await Promise.all([project(), tokens.get('jira')]);
      return p && token ? new JiraClient({ deployment: p.jira.deployment, baseUrl: p.jira.baseUrl, token }) : null;
    },
    aiAvailable: async () => {
      if (aiCache === undefined) aiCache = await run(claudeBin, ['--version'], { timeout: 5000 }).then(() => true, () => false);
      return aiCache;
    },
  };
  return { deps, queue, runStore, who };
}
