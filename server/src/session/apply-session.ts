import type { BrowserContext, Cookie, Page } from 'playwright';
import { CONTEXT_KEYS, SESSION_KEYS, SYNC_FLAGS, TOKEN_KEYS } from './bpa-profile.js';
import type { Session } from './login.js';

interface Payload {
  session: Record<string, string>;
  local: Record<string, string>;
  clear: string[];
  accessKey: string;
}

function payload(s: Session): Payload {
  const session: Record<string, string> = {
    [TOKEN_KEYS.access]: s.accessToken,
    [TOKEN_KEYS.refresh]: s.refreshToken,
    [TOKEN_KEYS.expiresAt]: String(s.expiresAt),
    ...SYNC_FLAGS,
  };
  if (s.idToken) session[TOKEN_KEYS.idToken] = s.idToken;
  return {
    session,
    local: { [CONTEXT_KEYS.contextId]: s.contextId, [CONTEXT_KEYS.isLoggedIn]: 'true' },
    clear: SESSION_KEYS,
    accessKey: TOKEN_KEYS.access,
  };
}

/**
 * Isolated mode: one BrowserContext per actor. Tokens are written before any app script runs,
 * but only if the tab has no token yet, so a token the app rotated is never overwritten.
 */
export async function applyIsolated(context: BrowserContext, s: Session): Promise<void> {
  await context.addInitScript(({ p, origin }) => {
    if (location.origin !== origin) return;
    if (!sessionStorage.getItem(p.accessKey)) {
      for (const [k, v] of Object.entries(p.session)) sessionStorage.setItem(k, v);
    }
    for (const [k, v] of Object.entries(p.local)) if (!localStorage.getItem(k)) localStorage.setItem(k, v);
  }, { p: payload(s), origin: s.origin });
}

/**
 * Same-window mode (spec §6.2, like the extension's runSwitch):
 * 1. cookies first: clear all (the IdP SSO cookie always goes, it belongs to the previous user), then put back
 *    this user's own app/gateway cookies saved when we last left them;
 * 2. clear every session key and every tab-sync key (`*_st`) in both storages; tokens only in sessionStorage;
 * 3. write the new session and the sync flags, then navigate (never location.reload) to `landing` or the current URL.
 */
export async function applySameWindow(page: Page, s: Session, landing: string | 'stay', cookies: Cookie[] = []): Promise<void> {
  const current = page.url();
  const onOrigin = current.startsWith(s.origin + '/') || current === s.origin;
  const target = landing === 'stay' && onOrigin ? current : new URL(landing === 'stay' ? '/' : landing, s.origin).toString();
  await page.context().clearCookies();
  if (cookies.length) await page.context().addCookies(cookies);
  if (!onOrigin) await page.goto(new URL('/', s.origin).toString(), { waitUntil: 'commit' }).catch(() => undefined);
  await page.evaluate((p) => {
    for (const k of p.clear) { sessionStorage.removeItem(k); localStorage.removeItem(k); }
    for (const store of [sessionStorage, localStorage]) {
      for (const k of Object.keys(store)) if (k.endsWith('_st')) store.removeItem(k);
    }
    for (const [k, v] of Object.entries(p.session)) sessionStorage.setItem(k, v);
    for (const [k, v] of Object.entries(p.local)) localStorage.setItem(k, v);
  }, payload(s));
  await page.goto(target);
}
