import type { Environment, Roles, TestUser, Workflow } from '@tg/shared';
import type { SecretsFile } from '../secrets/secrets-file.js';
import type { Store } from '../store/store.js';
import { StoreError } from '../store/store.js';
import type { ActorCredentials } from './session-manager.js';

/** actor → role → user on this environment → password from secrets.enc.yaml. */
export function credentialsResolver(wf: Workflow, env: Environment, store: Store, secrets: SecretsFile): (actor: string) => Promise<ActorCredentials> {
  return async (actor) => {
    const a = wf.actors[actor];
    if (!a) throw new StoreError('VALIDATION', `Workflow ${wf.id} không có actor ${actor}`);
    const roles = (await store.get<Roles>('roles', 'roles')).data;
    const username = roles.roles[a.role]?.[env.id];
    if (!username) throw new StoreError('VALIDATION', `Role ${a.role} chưa gán user trên ${env.name}`);
    const user = (await store.get<TestUser>('user', username, env.id)).data;
    return { user, password: await secrets.get(user.passwordRef), ...(a.context ? { context: a.context } : {}) };
  };
}
