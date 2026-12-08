import type { Environment, SessionMode, TestUser } from '@tg/shared';
import type { BrowserContext, Cookie, Page } from 'playwright';
import { applyIsolated, applySameWindow } from './apply-session.js';
import { loginAs, refresh, SessionError, type LoginOptions, type Session } from './login.js';
import { loginViaRedirect } from './redirect-login.js';
import { pageFetch } from './page-fetch.js';
import { readPageSession } from './page-session.js';

export interface ActorCredentials { user: TestUser; password: string; context?: string }

/** Refresh this long before expiry so a token never expires mid-step. */
const SKEW_MS = 30_000;

/**
 * Keeps one Session per actor for a run and switches the browser to it (spec §6.2).
 * Cached and fresh → reuse; access expired but refresh valid → refresh; otherwise log in again.
 */
export class SessionManager {
  private cache = new Map<string, Session>();
  /** App/gateway cookies per actor, saved when the browser leaves that actor (never the IdP's). */
  private cookies = new Map<string, Cookie[]>();
  /** Who the same-window page is logged in as right now. */
  private current?: string;
  /** How each switch was served, for diagnostics: 'cached' | 'captured' | 'refreshed' | 'login'. */
  readonly trace: { actor: string; via: 'cached' | 'refreshed' | 'login'; captured: boolean }[] = [];
  private lastVia: 'cached' | 'refreshed' | 'login' = 'login';

  constructor(
    private readonly env: Environment,
    private readonly resolve: (actor: string) => Promise<ActorCredentials>,
    private readonly opts: LoginOptions & { onSwitch?: (actor: string, s: Session) => void } = {},
  ) {}

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  /** A valid session for the actor, without touching any browser. */
  async session(actor: string, page?: Page): Promise<Session> {
    const cached = this.cache.get(actor);
    if (cached && cached.expiresAt - SKEW_MS > this.now()) { this.lastVia = 'cached'; return cached; }
    const opts = this.requestOpts(page);
    if (cached && cached.refreshExpiresAt - SKEW_MS > this.now()) {
      try {
        const s = await refresh(this.env, cached, opts);
        this.cache.set(actor, s);
        this.lastVia = 'refreshed';
        return s;
      } catch (e) {
        if (!(e instanceof SessionError) || e.code !== 'AUTH_FAILED') throw e;
        // refresh token rotated or revoked: fall through to a full login
      }
    }
    const cred = await this.resolve(actor);
    const s = this.env.keycloak.loginMode === 'redirect' && page
      ? await loginViaRedirect(page, this.env, cred.user, cred.password, cred.context)
      : await loginAs(this.env, cred.user, cred.password, cred.context, opts);
    this.cache.set(actor, s);
    this.cookies.delete(actor); // a new login gets new gateway cookies
    this.lastVia = 'login';
    return s;
  }

  /** env.keycloak.requestsFrom = 'page': send login/SA requests from inside the app tab. */
  private requestOpts(page?: Page): LoginOptions {
    if (this.opts.fetch || this.env.keycloak.requestsFrom !== 'page' || !page) return this.opts;
    return { ...this.opts, fetch: pageFetch(page, new URL(this.env.appOrigin).origin) };
  }

  /** Keycloak's own cookies (SSO session): never restored, they would log the next user in as the previous one. */
  private isIdpCookie(c: Cookie): boolean {
    const idp = new URL(this.env.keycloak.issuer).hostname;
    const app = new URL(this.env.appOrigin).hostname;
    return /^(KEYCLOAK_|KC_|AUTH_SESSION_ID)/.test(c.name) || /^\/(auth\/)?realms\//.test(c.path) || (idp !== app && c.domain.replace(/^\./, '') === idp);
  }

  /** Save what the tab holds for the actor we are leaving: rotated tokens and its app cookies. */
  private async captureCurrent(page: Page): Promise<boolean> {
    const actor = this.current;
    const prev = actor ? this.cache.get(actor) : undefined;
    if (!actor || !prev) return false;
    const now = await readPageSession(page, prev);
    if (!now) return false;
    this.cache.set(actor, now);
    const all = await page.context().cookies().catch(() => [] as Cookie[]);
    this.cookies.set(actor, all.filter((c) => !this.isIdpCookie(c)));
    return now !== prev;
  }

  /**
   * Make `target` act as `actor`. same-window: `target` is the page, switched in place (stays on the current URL
   * if it is on the app, else opens landingPath). isolated: `target` is a fresh context for this actor.
   */
  async switchTo(actor: string, target: Page | BrowserContext, mode: SessionMode): Promise<Session> {
    if (mode === 'same-window') {
      const page = target as Page;
      const captured = await this.captureCurrent(page);
      // Decide where to land before logging in: requestsFrom 'page' may navigate the tab to the app root.
      const wasOnApp = page.url().startsWith(new URL(this.env.appOrigin).origin);
      const landing = this.env.landingPath === '/' || wasOnApp ? 'stay' : this.env.landingPath;
      const before = page.url();
      const s = await this.session(actor, page);
      const via = this.lastVia;
      if (wasOnApp && page.url() !== before) await page.goto(before, { waitUntil: 'commit' }).catch(() => undefined);
      await applySameWindow(page, s, landing, via === 'login' ? [] : this.cookies.get(actor) ?? []);
      this.current = actor;
      this.trace.push({ actor, via, captured });
      this.opts.onSwitch?.(actor, s);
      return s;
    }
    let helper: Page | undefined;
    if (this.env.keycloak.requestsFrom === 'page' && !this.cache.get(actor)) helper = await (target as BrowserContext).newPage();
    const s = await this.session(actor, helper).finally(() => helper?.close());
    this.trace.push({ actor, via: this.lastVia, captured: false });
    await applyIsolated(target as BrowserContext, s);
    this.opts.onSwitch?.(actor, s);
    return s;
  }

  forget(actor?: string): void {
    if (actor) { this.cache.delete(actor); this.cookies.delete(actor); if (this.current === actor) this.current = undefined; }
    else { this.cache.clear(); this.cookies.clear(); this.current = undefined; }
  }
}
