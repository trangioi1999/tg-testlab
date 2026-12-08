import type { Environment, SessionMode, TestUser } from '@tg/shared';
import type { BrowserContext, Page } from 'playwright';
import { applyIsolated, applySameWindow } from './apply-session.js';
import { loginAs, refresh, SessionError, type LoginOptions, type Session } from './login.js';
import { loginViaRedirect } from './redirect-login.js';

export interface ActorCredentials { user: TestUser; password: string; context?: string }

/** Refresh this long before expiry so a token never expires mid-step. */
const SKEW_MS = 30_000;

/**
 * Keeps one Session per actor for a run and switches the browser to it (spec §6.2).
 * Cached and fresh → reuse; access expired but refresh valid → refresh; otherwise log in again.
 */
export class SessionManager {
  private cache = new Map<string, Session>();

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
    if (cached && cached.expiresAt - SKEW_MS > this.now()) return cached;
    if (cached && cached.refreshExpiresAt - SKEW_MS > this.now()) {
      try {
        const s = await refresh(this.env, cached, this.opts);
        this.cache.set(actor, s);
        return s;
      } catch (e) {
        if (!(e instanceof SessionError) || e.code !== 'AUTH_FAILED') throw e;
        // refresh token rotated or revoked: fall through to a full login
      }
    }
    const cred = await this.resolve(actor);
    const s = this.env.keycloak.loginMode === 'redirect' && page
      ? await loginViaRedirect(page, this.env, cred.user, cred.password, cred.context)
      : await loginAs(this.env, cred.user, cred.password, cred.context, this.opts);
    this.cache.set(actor, s);
    return s;
  }

  /**
   * Make `target` act as `actor`. same-window: `target` is the page, switched in place (stays on the current URL
   * if it is on the app, else opens landingPath). isolated: `target` is a fresh context for this actor.
   */
  async switchTo(actor: string, target: Page | BrowserContext, mode: SessionMode): Promise<Session> {
    if (mode === 'same-window') {
      const page = target as Page;
      const s = await this.session(actor, page);
      await applySameWindow(page, s, this.env.landingPath === '/' ? 'stay' : page.url().startsWith(s.origin) ? 'stay' : this.env.landingPath);
      this.opts.onSwitch?.(actor, s);
      return s;
    }
    const s = await this.session(actor);
    await applyIsolated(target as BrowserContext, s);
    this.opts.onSwitch?.(actor, s);
    return s;
  }

  forget(actor?: string): void {
    if (actor) this.cache.delete(actor);
    else this.cache.clear();
  }
}
