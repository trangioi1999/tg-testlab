import type { Browser, BrowserContext, Page, Response } from '@playwright/test';
import type { Environment, SessionMode } from '@tg/shared';
import { SessionManager, type ActorCredentials } from '../../server/src/session/session-manager.js';
import type { Session } from '../../server/src/session/login.js';
import type { StepCtx } from './registry.js';

/** Turn 'POST /orders/{id}' into a matcher on method + path under apiBaseUrl. */
export function apiMatcher(apiBaseUrl: string, spec: string): (r: Response) => boolean {
  const [method, path] = spec.trim().split(/\s+/, 2);
  if (!method || !path) throw new Error(`waitForApi: "${spec}" phải có dạng "METHOD /path"`);
  const base = new URL(apiBaseUrl);
  const prefix = base.pathname.replace(/\/$/, '');
  const re = new RegExp(`^${prefix}${path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[^}]+\\?\}/g, '[^/]+')}$`);
  return (r) => {
    if (r.request().method() !== method.toUpperCase()) return false;
    const u = new URL(r.url());
    return u.origin === base.origin && re.test(u.pathname);
  };
}

export interface LabOptions { contextOptions?: Parameters<Browser['newContext']>[0]; onSwitch?: (actor: string, s: Session) => void }

/**
 * One workflow run: owns the browser contexts and switches users.
 * same-window: one context, one page for every actor. isolated: one context and page per actor.
 */
export class Lab {
  readonly sessions: SessionManager;
  readonly ctx: StepCtx;
  private contexts = new Map<string, BrowserContext>();
  private pages = new Map<string, Page>();
  private current: Page | undefined;

  constructor(
    private readonly browser: Browser,
    readonly env: Environment,
    resolve: (actor: string) => Promise<ActorCredentials>,
    readonly mode: SessionMode,
    private readonly opts: LabOptions = {},
  ) {
    this.sessions = new SessionManager(env, resolve, opts.onSwitch ? { onSwitch: opts.onSwitch } : {});
    this.ctx = {
      shared: {},
      with: {},
      waitForApi: (spec: string, timeoutMs = 30_000) => {
        if (!this.current) throw new Error('waitForApi gọi trước khi switch user');
        return this.current.waitForResponse(apiMatcher(this.env.apiBaseUrl, spec), { timeout: timeoutMs });
      },
    };
  }

  private async newContext(): Promise<BrowserContext> {
    const c = await this.browser.newContext({ baseURL: this.env.appOrigin, ...this.opts.contextOptions });
    return c;
  }

  /** Video files of every page opened so far (resolve after close()). */
  videos(): Promise<string | null>[] {
    return [...new Set([this.current, ...this.pages.values()])].filter((p): p is Page => !!p).map((p) => p.video()?.path().catch(() => null) ?? Promise.resolve(null));
  }

  /** The page to use as `actor`, already logged in with the actor's SA. */
  async switchTo(actor: string): Promise<Page> {
    if (this.mode === 'same-window') {
      if (!this.current) {
        const c = await this.newContext();
        this.contexts.set('*', c);
        this.current = await c.newPage();
      }
      await this.sessions.switchTo(actor, this.current, 'same-window');
      return this.current;
    }
    let page = this.pages.get(actor);
    if (!page) {
      const c = await this.newContext();
      await this.sessions.switchTo(actor, c, 'isolated');
      this.contexts.set(actor, c);
      page = await c.newPage();
      await page.goto(this.env.landingPath);
      this.pages.set(actor, page);
    }
    this.current = page;
    return page;
  }

  get page(): Page | undefined {
    return this.current;
  }

  allContexts(): BrowserContext[] {
    return [...this.contexts.values()];
  }

  async close(): Promise<void> {
    await Promise.all(this.allContexts().map((c) => c.close()));
  }
}
