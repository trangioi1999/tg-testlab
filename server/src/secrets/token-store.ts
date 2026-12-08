import { Entry } from '@napi-rs/keyring';

export type TokenService = 'gitlab' | 'jira';

/** Personal API tokens. Never written to the repo; the API only says whether one exists. */
export interface TokenStore {
  get(service: TokenService): Promise<string | null>;
  set(service: TokenService, token: string): Promise<void>;
}

const KEYCHAIN_SERVICE = 'tg-testlab';

export class KeychainTokenStore implements TokenStore {
  async get(service: TokenService): Promise<string | null> {
    try {
      return new Entry(KEYCHAIN_SERVICE, service).getPassword() ?? null;
    } catch {
      return null;
    }
  }

  async set(service: TokenService, token: string): Promise<void> {
    new Entry(KEYCHAIN_SERVICE, service).setPassword(token);
  }
}

/** CI: tokens come from GITLAB_TOKEN / JIRA_TOKEN. */
export class EnvTokenStore implements TokenStore {
  constructor(private readonly env: Record<string, string | undefined> = process.env) {}

  async get(service: TokenService): Promise<string | null> {
    return this.env[service === 'gitlab' ? 'GITLAB_TOKEN' : 'JIRA_TOKEN'] || null;
  }

  async set(): Promise<void> {
    throw new Error('Trong CI, token đặt qua biến môi trường GITLAB_TOKEN / JIRA_TOKEN');
  }
}

/** Env first (CI or override), then keychain. */
export class ChainTokenStore implements TokenStore {
  constructor(private readonly env: EnvTokenStore, private readonly keychain: TokenStore) {}

  async get(service: TokenService): Promise<string | null> {
    return (await this.env.get(service)) ?? (await this.keychain.get(service));
  }

  set(service: TokenService, token: string): Promise<void> {
    return this.keychain.set(service, token);
  }
}
