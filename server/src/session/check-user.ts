import type { Environment, TestUser, UserHealth } from '@tg/shared';
import { chromium } from 'playwright';
import type { SecretsFile } from '../secrets/secrets-file.js';
import type { Store } from '../store/store.js';
import { loginAs, SessionError } from './login.js';
import { loginViaRedirect } from './redirect-login.js';

/** Real login for one user (spec §6.4). Never throws: every failure becomes a health status. */
export async function checkUserHealth(store: Store, secrets: SecretsFile, envId: string, username: string): Promise<UserHealth> {
  const checkedAt = new Date().toISOString();
  try {
    const env = (await store.get<Environment>('environment', envId)).data;
    const user = (await store.get<TestUser>('user', username, envId)).data;
    const password = await secrets.get(user.passwordRef);
    if (env.keycloak.loginMode === 'redirect') {
      const browser = await chromium.launch();
      try {
        await loginViaRedirect(await browser.newPage(), env, user, password, undefined);
      } finally {
        await browser.close();
      }
    } else {
      await loginAs(env, user, password, undefined);
    }
    return { status: 'ok', checkedAt };
  } catch (e) {
    if (e instanceof SessionError && e.health !== 'error') return { status: e.health, message: e.message, checkedAt };
    return { status: 'unchecked', message: (e as Error).message, checkedAt };
  }
}
