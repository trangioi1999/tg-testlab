import type { Environment, TestUser, UserHealth } from '@tg/shared';
import { StoreError } from '../store/store.js';
import { CONTEXT_HEADER, readServiceAgreement, SA_PATHS, userContextBody } from './bpa-profile.js';

/** A logged-in user on one environment, with the Service Agreement already chosen. */
export interface Session {
  username: string;
  origin: string;
  accessToken: string;
  refreshToken: string;
  idToken?: string;
  /** epoch ms */
  expiresAt: number;
  refreshExpiresAt: number;
  contextId: string;
  contextName: string;
}

export type FailureHealth = Exclude<UserHealth['status'], 'ok' | 'unchecked'>;

export class SessionError extends StoreError {
  constructor(code: 'AUTH_FAILED' | 'NO_SERVICE_AGREEMENT' | 'UPSTREAM', message: string, readonly health: FailureHealth | 'error') {
    super(code, message);
    this.name = 'SessionError';
  }
}

export interface LoginOptions { fetch?: typeof fetch; now?: () => number }

interface TokenResponse {
  access_token: string; refresh_token: string; id_token?: string; expires_in: number; refresh_expires_in?: number;
}

const tokenUrl = (env: Environment) => `${env.keycloak.issuer.replace(/\/$/, '')}/protocol/openid-connect/token`;

async function tokenRequest(env: Environment, form: Record<string, string>, f: typeof fetch, who: string): Promise<TokenResponse> {
  let res: Response;
  try {
    res = await f(tokenUrl(env), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.keycloak.clientId, ...form }) });
  } catch (e) {
    throw new SessionError('UPSTREAM', `Không gọi được Keycloak ${env.keycloak.issuer} (${(e as Error).message}). Kiểm tra VPN.`, 'error');
  }
  const body = (await res.json().catch(() => ({}))) as Partial<TokenResponse> & { error?: string; error_description?: string };
  if (res.ok && body.access_token && body.refresh_token) return body as TokenResponse;
  const desc = body.error_description ?? body.error ?? `HTTP ${res.status}`;
  if (/disabled|locked|temporarily/i.test(desc)) throw new SessionError('AUTH_FAILED', `Tài khoản ${who} bị khóa (${desc})`, 'locked');
  if (body.error === 'unauthorized_client' || /not allowed|direct access/i.test(desc)) {
    throw new SessionError('AUTH_FAILED', `Realm chưa bật Direct Access Grant cho ${env.keycloak.clientId}. Đổi loginMode sang redirect.`, 'error');
  }
  throw new SessionError('AUTH_FAILED', `Đăng nhập ${who} thất bại: ${desc}`, 'auth_failed');
}

function api(env: Environment, path: string): string {
  return `${env.apiBaseUrl.replace(/\/$/, '')}${path}`;
}

/** Pick the SA whose name contains `context` (case-insensitive). No context: the first SA. Never guesses otherwise. */
export async function selectContext(env: Environment, accessToken: string, context: string | undefined, who: string, f: typeof fetch = fetch): Promise<{ contextId: string; contextName: string }> {
  const auth = { Authorization: `Bearer ${accessToken}` };
  const me = await f(api(env, SA_PATHS.me), { headers: auth });
  if (!me.ok) throw new SessionError('UPSTREAM', `GET ${SA_PATHS.me} trả ${me.status}`, 'error');
  const listRes = await f(api(env, SA_PATHS.serviceAgreements), { headers: auth });
  if (!listRes.ok) throw new SessionError('UPSTREAM', `GET ${SA_PATHS.serviceAgreements} trả ${listRes.status}`, 'error');
  const raw = (await listRes.json()) as unknown;
  const sas = (Array.isArray(raw) ? raw : []).map(readServiceAgreement).filter((x): x is { id: string; name: string } => !!x);
  const wanted = context?.trim().toLowerCase();
  const sa = wanted ? sas.find((s) => s.name.toLowerCase().includes(wanted)) : sas[0];
  if (!sa) {
    const have = sas.map((s) => s.name).join(', ') || 'không có SA nào';
    throw new SessionError('NO_SERVICE_AGREEMENT', wanted ? `${who} không có SA "${context}". SA hiện có: ${have}` : `${who} không có SA nào`, 'no_sa');
  }
  const ctxRes = await f(api(env, SA_PATHS.userContext), { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(userContextBody(sa.id)) });
  const contextId = ctxRes.headers.get(CONTEXT_HEADER);
  if (!ctxRes.ok || !contextId) throw new SessionError('UPSTREAM', `POST ${SA_PATHS.userContext} không trả ${CONTEXT_HEADER} (HTTP ${ctxRes.status})`, 'error');
  return { contextId, contextName: sa.name };
}

function toSession(env: Environment, username: string, t: TokenResponse, ctx: { contextId: string; contextName: string }, now: number): Session {
  const s: Session = {
    username, origin: new URL(env.appOrigin).origin,
    accessToken: t.access_token, refreshToken: t.refresh_token,
    expiresAt: now + t.expires_in * 1000,
    refreshExpiresAt: now + (t.refresh_expires_in ?? t.expires_in) * 1000,
    ...ctx,
  };
  if (t.id_token) s.idToken = t.id_token;
  return s;
}

/** Direct Access Grant, then Service Agreement selection (spec §6.1). */
export async function loginAs(env: Environment, user: TestUser, password: string, context: string | undefined, opts: LoginOptions = {}): Promise<Session> {
  const f = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const t = await tokenRequest(env, { grant_type: 'password', username: user.username, password, scope: 'openid' }, f, user.username);
  const ctx = await selectContext(env, t.access_token, context ?? user.defaultContext, user.username, f);
  return toSession(env, user.username, t, ctx, now());
}

/** Refresh grant. Keeps the SA; throws AUTH_FAILED if the refresh token was rotated or revoked. */
export async function refresh(env: Environment, s: Session, opts: LoginOptions = {}): Promise<Session> {
  const f = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const t = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: s.refreshToken }, f, s.username);
  return toSession(env, s.username, t, { contextId: s.contextId, contextName: s.contextName }, now());
}
