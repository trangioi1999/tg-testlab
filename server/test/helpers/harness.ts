import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIXTURES } from '@tg/shared';
import { createApp, type AppDeps } from '../../src/app.js';
import { GitSync } from '../../src/git/git-sync.js';
import { LocalConfigFile } from '../../src/local-config.js';
import { SecretsFile } from '../../src/secrets/secrets-file.js';
import type { TokenService, TokenStore } from '../../src/secrets/token-store.js';
import { FileStore } from '../../src/store/file-store.js';

export class MemoryTokenStore implements TokenStore {
  constructor(public tokens: Partial<Record<TokenService, string>> = {}) {}
  async get(s: TokenService) { return this.tokens[s] ?? null; }
  async set(s: TokenService, t: string) { this.tokens[s] = t; }
}

/** A git repo in a temp dir seeded with fixture data, and an app over it. */
export async function makeHarness(overrides: Partial<AppDeps> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'tl-app-'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 't@test');
  git('config', 'commit.gpgsign', 'false');
  const store = new FileStore(root);
  await store.put('project', 'project', FIXTURES.project.data, null);
  for (const e of FIXTURES.environments) await store.put('environment', e.data.id, e.data, null);
  for (const u of FIXTURES.users['uat']!) await store.put('user', u.data.username, u.data, null, 'uat');
  await store.put('roles', 'roles', FIXTURES.roles.data, null);
  for (const w of FIXTURES.workflows) await store.put('workflow', w.data.id, w.data, null);
  git('add', '.');
  git('commit', '-q', '-m', 'seed');
  const key = randomBytes(32).toString('base64');
  const deps: AppDeps = {
    rootDir: root,
    store,
    git: new GitSync(root),
    secrets: new SecretsFile(join(root, 'secrets.enc.yaml'), key),
    tokens: new MemoryTokenStore({ gitlab: 'glpat' }),
    local: new LocalConfigFile(join(root, '.testlab')),
    ...overrides,
  };
  const app = await createApp(deps);
  return { app, root, git, deps, key };
}
