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
import { SecretsFile } from './secrets/secrets-file.js';
import { ChainTokenStore, EnvTokenStore, KeychainTokenStore, type TokenStore } from './secrets/token-store.js';
import { FileStore } from './store/file-store.js';

const run = promisify(execFile);

/** Wire the real dependencies for a repo checkout at `rootDir`. */
export async function buildDeps(rootDir: string, env: NodeJS.ProcessEnv = process.env): Promise<AppDeps> {
  const store = new FileStore(rootDir);
  const local = new LocalConfigFile(join(rootDir, '.testlab'));
  const key = env['TESTLAB_KEY'] || (await local.readKey());
  const tokens: TokenStore = env['CI'] ? new EnvTokenStore(env) : new ChainTokenStore(new EnvTokenStore(env), new KeychainTokenStore());
  const project = async () => (await store.get<Project>('project', 'project').catch(() => null))?.data ?? null;

  let aiCache: boolean | undefined;
  const secrets = new SecretsFile(join(rootDir, 'secrets.enc.yaml'), key);
  return {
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
      if (aiCache === undefined) aiCache = await run('claude', ['--version'], { timeout: 5000 }).then(() => true, () => false);
      return aiCache;
    },
  };
}
