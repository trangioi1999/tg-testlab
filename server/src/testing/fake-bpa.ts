/**
 * A tiny stand-in for BPA + Keycloak, for tests and demos without VPN.
 * Keycloak: password grant, refresh grant with rotation, a login form (redirect mode).
 * BPA API: users/me, service-agreements, user-context (contextId in header x-user-context).
 * BPA web: /home shows the logged-in user, read the way the real app does (tokens in sessionStorage).
 * Storage key names come from bpa-profile.ts so the fake and the engine always agree.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Environment } from '@tg/shared';
import { CONTEXT_HEADER, CONTEXT_KEYS, SA_PATHS, SYNC_FLAGS, TOKEN_KEYS } from '../session/bpa-profile.js';

export interface FakeUser { password: string; locked?: boolean; sas: { id: string; name: string }[] }

export interface FakeBpaOptions {
  users: Record<string, FakeUser>;
  accessTtlSec?: number;
  refreshTtlSec?: number;
  /** Extra pages: path → html body (gets the standard session script). */
  pages?: Record<string, string>;
  /** Extra API routes under /api for logged-in users; return undefined for 404. */
  api?: (method: string, path: string, body: unknown, username: string) => { status: number; body?: unknown } | undefined;
}

interface Grant { username: string; expires: number }

export class FakeBpa {
  private server: Server | undefined;
  private n = 0;
  readonly access = new Map<string, Grant>();
  readonly refresh = new Map<string, Grant>();
  readonly contexts = new Map<string, string>();
  readonly log: string[] = [];
  /** Origin header of each request in `log` (undefined for server-to-server calls). */
  readonly origins: (string | undefined)[] = [];
  origin = '';
  accessTtlSec: number;
  refreshTtlSec: number;

  constructor(private readonly opts: FakeBpaOptions) {
    this.accessTtlSec = opts.accessTtlSec ?? 300;
    this.refreshTtlSec = opts.refreshTtlSec ?? 1800;
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => { this.handle(req, res).catch((e) => { res.statusCode = 500; res.end(String(e)); }); });
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r));
    this.origin = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop(): Promise<void> {
    await new Promise<void>((r) => this.server?.close(() => r()));
  }

  env(overrides: Partial<Environment> = {}): Environment {
    return {
      id: 'fake', name: 'Fake BPA', appOrigin: this.origin, apiBaseUrl: `${this.origin}/api`,
      keycloak: { issuer: `${this.origin}/realms/bpa`, clientId: 'bpa-web', loginMode: 'direct' },
      landingPath: '/home', allowMutations: true, ...overrides,
    };
  }

  /** Make every access token expire now (refresh tokens stay valid). */
  expireAccessTokens(): void {
    for (const g of this.access.values()) g.expires = 0;
  }

  /** Invalidate every refresh token (as after rotation by another client or a logout). */
  revokeRefreshTokens(): void {
    this.refresh.clear();
  }

  private issue(username: string) {
    const n = ++this.n;
    const at = `at-${username}-${n}`;
    const rt = `rt-${username}-${n}`;
    this.access.set(at, { username, expires: Date.now() + this.accessTtlSec * 1000 });
    this.refresh.set(rt, { username, expires: Date.now() + this.refreshTtlSec * 1000 });
    return { access_token: at, refresh_token: rt, id_token: `id-${username}-${n}`, expires_in: this.accessTtlSec, refresh_expires_in: this.refreshTtlSec, token_type: 'Bearer' };
  }

  private bearer(req: IncomingMessage): string | null {
    const h = req.headers.authorization ?? '';
    const at = h.startsWith('Bearer ') ? h.slice(7) : '';
    const g = this.access.get(at);
    return g && g.expires > Date.now() ? g.username : null;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.origin);
    const body = await readBody(req);
    this.log.push(`${req.method} ${url.pathname}`);
    this.origins.push(req.headers.origin);
    const json = (status: number, data: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Expose-Headers': CONTEXT_HEADER, ...headers });
      res.end(JSON.stringify(data));
    };
    const html = (s: string) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(s); };

    // ---- Keycloak
    if (url.pathname === '/realms/bpa/protocol/openid-connect/token' && req.method === 'POST') {
      const f = new URLSearchParams(body);
      if (f.get('grant_type') === 'password') {
        const u = this.opts.users[f.get('username') ?? ''];
        if (!u || u.password !== f.get('password')) return json(401, { error: 'invalid_grant', error_description: 'Invalid user credentials' });
        if (u.locked) return json(400, { error: 'invalid_grant', error_description: 'Account disabled' });
        return json(200, this.issue(f.get('username')!));
      }
      if (f.get('grant_type') === 'refresh_token') {
        const g = this.refresh.get(f.get('refresh_token') ?? '');
        if (!g || g.expires < Date.now()) return json(400, { error: 'invalid_grant', error_description: 'Token is not active' });
        this.refresh.delete(f.get('refresh_token')!);
        return json(200, this.issue(g.username));
      }
      return json(400, { error: 'unsupported_grant_type' });
    }
    if (url.pathname === '/realms/bpa/protocol/openid-connect/auth') {
      return html(`<!doctype html><title>Đăng nhập</title><form method="post" action="/realms/bpa/login-actions/authenticate">
        <input type="hidden" name="redirect_uri" value="${url.searchParams.get('redirect_uri') ?? ''}">
        <label>Username <input id="username" name="username"></label>
        <label>Password <input id="password" name="password" type="password"></label>
        <button id="kc-login" type="submit">Sign In</button></form>`);
    }
    if (url.pathname === '/realms/bpa/login-actions/authenticate') {
      const f = new URLSearchParams(body);
      const u = this.opts.users[f.get('username') ?? ''];
      if (!u || u.password !== f.get('password') || u.locked) {
        return html(`<!doctype html><span id="input-error" class="kc-feedback-text">Invalid username or password.</span>`);
      }
      const t = this.issue(f.get('username')!);
      const redirect = f.get('redirect_uri') || '/home';
      return html(`<!doctype html><script>
        sessionStorage.setItem(${JSON.stringify(TOKEN_KEYS.access)}, ${JSON.stringify(t.access_token)});
        sessionStorage.setItem(${JSON.stringify(TOKEN_KEYS.refresh)}, ${JSON.stringify(t.refresh_token)});
        sessionStorage.setItem(${JSON.stringify(TOKEN_KEYS.expiresAt)}, String(Date.now() + ${t.expires_in * 1000}));
        location.href = '/select-sa?next=' + encodeURIComponent(${JSON.stringify(redirect)});
      </script>`);
    }

    // ---- BPA API
    if (url.pathname.startsWith('/api/')) {
      const user = this.bearer(req);
      if (!user) return json(401, { message: 'Unauthorized' });
      const path = url.pathname.slice(4);
      if (path === SA_PATHS.me) return json(200, { username: user });
      if (path === SA_PATHS.serviceAgreements) return json(200, this.opts.users[user]?.sas ?? []);
      if (path === SA_PATHS.userContext && req.method === 'POST') {
        const { serviceAgreementId } = JSON.parse(body || '{}') as { serviceAgreementId?: string };
        const sa = this.opts.users[user]?.sas.find((s) => s.id === serviceAgreementId);
        if (!sa) return json(422, { message: 'SA không thuộc user' });
        const ctx = `ctx-${user}-${sa.id}`;
        this.contexts.set(ctx, sa.name);
        return json(200, {}, { [CONTEXT_HEADER]: ctx });
      }
      const extra = this.opts.api?.(req.method ?? 'GET', path, body ? safeJson(body) : undefined, user);
      if (extra) return json(extra.status, extra.body ?? {});
      return json(404, { message: 'not found' });
    }

    // ---- BPA web
    if (url.pathname === '/select-sa') {
      return html(page('Chọn SA', `<div id="sas"></div><script>
        (async () => {
          const at = sessionStorage.getItem(${JSON.stringify(TOKEN_KEYS.access)});
          const sas = await (await fetch('/api${SA_PATHS.serviceAgreements}', { headers: { Authorization: 'Bearer ' + at } })).json();
          const box = document.getElementById('sas');
          for (const sa of sas) {
            const b = document.createElement('button'); b.textContent = sa.name; b.className = 'sa-card';
            b.onclick = async () => {
              const r = await fetch('/api${SA_PATHS.userContext}', { method: 'POST', headers: { Authorization: 'Bearer ' + at, 'Content-Type': 'application/json' }, body: JSON.stringify({ serviceAgreementId: sa.id }) });
              localStorage.setItem(${JSON.stringify(CONTEXT_KEYS.contextId)}, r.headers.get(${JSON.stringify(CONTEXT_HEADER)}));
              localStorage.setItem(${JSON.stringify(CONTEXT_KEYS.isLoggedIn)}, 'true');
              location.href = new URLSearchParams(location.search).get('next') || '/home';
            };
            box.appendChild(b);
          }
        })();
      </script>`));
    }
    const extra = this.opts.pages?.[url.pathname];
    if (url.pathname === '/home' || extra !== undefined) return html(page('BPA', extra ?? '<p>Trang chủ</p>'));
    res.statusCode = 404;
    res.end('not found');
  }
}

/** Every page shows who is logged in (from sessionStorage) and the SA from localStorage. */
function page(title: string, content: string): string {
  return `<!doctype html><html lang="vi"><title>${title}</title><body>
  <header><h1 id="user">Đang tải…</h1><p id="context"></p></header>${content}
  <script>
    (async () => {
      const at = sessionStorage.getItem(${JSON.stringify(TOKEN_KEYS.access)});
      const el = document.getElementById('user');
      document.getElementById('context').textContent = localStorage.getItem(${JSON.stringify(CONTEXT_KEYS.contextId)}) || '';
      document.body.dataset.flags = [${JSON.stringify(Object.keys(SYNC_FLAGS)[0])}].map(k => sessionStorage.getItem(k)).join(',');
      if (!at) { el.textContent = 'Chưa đăng nhập'; return; }
      const r = await fetch('/api${SA_PATHS.me}', { headers: { Authorization: 'Bearer ' + at } });
      el.textContent = r.ok ? (await r.json()).username : 'Hết phiên';
    })();
  </script></body></html>`;
}

function safeJson(s: string): unknown {
  try { return JSON.parse(s); } catch { return s; }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let s = '';
    req.setEncoding('utf8');
    req.on('data', (c: string) => { s += c; });
    req.on('end', () => resolve(s));
    req.on('error', reject);
  });
}
