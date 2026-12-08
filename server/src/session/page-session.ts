import type { Page } from 'playwright';
import { CONTEXT_KEYS, TOKEN_KEYS } from './bpa-profile.js';
import type { Session } from './login.js';

/** Claims of a JWT, or null for opaque tokens. Never verifies: only used to read the owner and expiry. */
export function jwtClaims(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try { return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>; } catch { return null; }
}

export function tokenUsername(token: string): string | undefined {
  const c = jwtClaims(token);
  const u = c?.['preferred_username'] ?? c?.['username'];
  return typeof u === 'string' ? u : undefined;
}

/**
 * Read the session the app holds in the tab right now (extension: autoCaptureCurrent). The app rotates the
 * refresh token while it runs, so this must be saved before switching away, or switching back finds a revoked token.
 * Returns null when the tab is not on the app, has no token, or the token belongs to someone else.
 */
export async function readPageSession(page: Page, previous: Session): Promise<Session | null> {
  if (!page.url().startsWith(previous.origin)) return null;
  const raw = await page.evaluate((k) => ({
    access: sessionStorage.getItem(k.access), refresh: sessionStorage.getItem(k.refresh), id: sessionStorage.getItem(k.id),
    expiresAt: sessionStorage.getItem(k.expiresAt), contextId: localStorage.getItem(k.contextId),
  }), { access: TOKEN_KEYS.access, refresh: TOKEN_KEYS.refresh, id: TOKEN_KEYS.idToken, expiresAt: TOKEN_KEYS.expiresAt, contextId: CONTEXT_KEYS.contextId }).catch(() => null);
  if (!raw?.access || !raw.refresh) return null;
  const owner = tokenUsername(raw.access);
  if (owner && owner.toLowerCase() !== previous.username.toLowerCase()) return null;
  if (raw.access === previous.accessToken && raw.refresh === previous.refreshToken) return previous;
  const exp = (t: string) => { const e = jwtClaims(t)?.['exp']; return typeof e === 'number' ? e * 1000 : undefined; };
  const s: Session = {
    ...previous,
    accessToken: raw.access,
    refreshToken: raw.refresh,
    expiresAt: Number(raw.expiresAt) || exp(raw.access) || previous.expiresAt,
    refreshExpiresAt: exp(raw.refresh) ?? previous.refreshExpiresAt,
    contextId: raw.contextId || previous.contextId,
  };
  if (raw.id) s.idToken = raw.id;
  return s;
}
