import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Environment, Roles, SessionMode, TestUser, Workflow } from '@tg/shared';
import { SecretsFile } from '../../server/src/secrets/secrets-file.js';
import { FileStore } from '../../server/src/store/file-store.js';
import type { ActorCredentials } from '../../server/src/session/session-manager.js';

export const REPO_ROOT = resolve(process.env['TESTLAB_ROOT'] ?? join(dirname(fileURLToPath(import.meta.url)), '../..'));

export interface RunData {
  env: Environment;
  roles: Roles;
  store: FileStore;
  secrets: SecretsFile;
  sessionMode: SessionMode;
}

function readKey(root: string): string | undefined {
  if (process.env['TESTLAB_KEY']) return process.env['TESTLAB_KEY'];
  const p = join(root, '.testlab/key');
  return existsSync(p) ? readFileSync(p, 'utf8').trim() : undefined;
}

export async function loadRunData(root = REPO_ROOT): Promise<RunData> {
  const store = new FileStore(root);
  const envId = process.env['TESTLAB_ENV'] ?? 'uat';
  const env = (await store.get<Environment>('environment', envId)).data;
  const roles = (await store.get<Roles>('roles', 'roles')).data;
  const mode = process.env['TESTLAB_SESSION_MODE'];
  return {
    env, roles, store,
    secrets: new SecretsFile(join(root, 'secrets.enc.yaml'), readKey(root)),
    sessionMode: mode === 'isolated' || mode === 'same-window' ? mode : 'same-window',
  };
}

/** Workflows to run: ids in TESTLAB_WORKFLOWS (any status), else every `ready` one. */
export async function loadWorkflows(root = REPO_ROOT): Promise<Workflow[]> {
  const ids = (process.env['TESTLAB_WORKFLOWS'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const all = await new FileStore(root).list<Workflow>('workflow');
  const items = all.items.map((i) => i.data);
  return ids.length ? ids.map((id) => {
    const w = items.find((x) => x.id === id);
    if (!w) throw new Error(`Không tìm thấy workflow ${id}`);
    return w;
  }) : items.filter((w) => w.status === 'ready');
}

/** actor → role → user on this environment → password from secrets.enc.yaml. */
export function credentialsFor(wf: Workflow, data: RunData): (actor: string) => Promise<ActorCredentials> {
  return async (actor) => {
    const a = wf.actors[actor];
    if (!a) throw new Error(`Workflow ${wf.id} không có actor ${actor}`);
    const username = data.roles.roles[a.role]?.[data.env.id];
    if (!username) throw new Error(`Role ${a.role} chưa gán user trên môi trường ${data.env.id} (data/roles.yaml)`);
    const user = (await data.store.get<TestUser>('user', username, data.env.id)).data;
    const password = await data.secrets.get(user.passwordRef);
    return { user, password, ...(a.context ? { context: a.context } : {}) };
  };
}
