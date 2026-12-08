#!/usr/bin/env node
/**
 * Diagnostics for the user switch on a real BPA environment (run on a machine with VPN).
 *
 *   npm run switch-check -w server -- inspect --env uat
 *     Opens Chromium on the app. You log in and pick an SA by hand, press Enter: prints the storage keys,
 *     cookies and API calls the app really uses (values masked) to fill in src/session/bpa-profile.ts.
 *
 *   npm run switch-check -w server -- run --env uat --user maker01@"Công ty ABC" --user checker01 [--rounds 2]
 *     Switches between the users in one window like a workflow does, and checks every switch.
 *
 * Reports and screenshots: .testlab/switch-check/.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import type { Environment, TestUser } from '@tg/shared';
import { chromium, type Browser } from 'playwright';
import { SA_PATHS } from './session/bpa-profile.js';
import { SessionManager } from './session/session-manager.js';
import { jwtClaims, tokenUsername } from './session/page-session.js';
import { TOKEN_KEYS } from './session/bpa-profile.js';
import { SecretsFile } from './secrets/secrets-file.js';
import { FileStore } from './store/file-store.js';

const ROOT = resolve(process.env['TESTLAB_ROOT'] ?? join(import.meta.dirname, '../..'));
const OUT = join(ROOT, '.testlab/switch-check');
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

function ask(q: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    const w = (rl as unknown as { _writeToOutput: (s: string) => void });
    w._writeToOutput = (s: string) => { if (s.includes(q)) process.stdout.write(s); };
  }
  return new Promise((r) => rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); r(a); }));
}

async function loadEnv(id: string): Promise<Environment> {
  const store = new FileStore(ROOT);
  try { return (await store.get<Environment>('environment', id)).data; } catch (e) {
    throw new Error(`Không đọc được data/environments/${id}.yaml (${(e as Error).message}). Tạo môi trường trong Cài đặt hoặc viết file YAML trước.`);
  }
}

async function launch(headless: boolean, channel?: string): Promise<Browser> {
  const ch = channel ?? process.env['PW_CHANNEL'];
  return chromium.launch({ headless, ...(ch ? { channel: ch } : {}) });
}

/** Describe a stored value without revealing it. */
function describeValue(key: string, v: string): Record<string, unknown> {
  const c = jwtClaims(v);
  if (c) {
    const exp = typeof c['exp'] === 'number' ? new Date(c['exp'] * 1000).toISOString() : undefined;
    return { kind: 'jwt', typ: c['typ'], user: c['preferred_username'], azp: c['azp'], iss: c['iss'], exp, length: v.length };
  }
  const secretish = /token|secret|pass|session|auth|code/i.test(key) || v.length > 60;
  return secretish ? { kind: 'text', length: v.length, value: '••••' } : { kind: 'text', value: v };
}

async function inspect(envId: string | undefined, origin: string | undefined, channel?: string): Promise<void> {
  const env = envId ? await loadEnv(envId) : undefined;
  const appOrigin = origin ?? env?.appOrigin;
  if (!appOrigin) throw new Error('Cần --env <id> hoặc --origin <url>');
  const browser = await launch(false, channel);
  const page = await browser.newPage();
  const calls = new Map<string, { status: number; contextHeaders: string[] }>();
  page.on('response', (r) => {
    const t = r.request().resourceType();
    if (t !== 'fetch' && t !== 'xhr' && !r.url().includes('/protocol/openid-connect/')) return;
    const u = new URL(r.url());
    const ctx = Object.keys(r.headers()).filter((h) => /context|user|tenant|agreement/i.test(h));
    calls.set(`${r.request().method()} ${u.origin}${u.pathname}`, { status: r.status(), contextHeaders: ctx });
  });
  await page.goto(appOrigin);
  await ask('\nĐăng nhập và chọn Service Agreement trong cửa sổ Chromium. Khi đã vào được app, nhấn Enter ở đây… ');
  const storage = await page.evaluate(() => ({
    url: location.href,
    session: Object.fromEntries(Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k) ?? ''])),
    local: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k) ?? ''])),
  }));
  const cookies = (await page.context().cookies()).map((c) => ({ name: c.name, domain: c.domain, path: c.path, httpOnly: c.httpOnly, secure: c.secure, sameSite: c.sameSite }));
  const report = {
    at: new Date().toISOString(), url: storage.url,
    sessionStorage: Object.fromEntries(Object.entries(storage.session).map(([k, v]) => [k, describeValue(k, v)])),
    localStorage: Object.fromEntries(Object.entries(storage.local).map(([k, v]) => [k, describeValue(k, v)])),
    cookies,
    apiCalls: [...calls.entries()].map(([k, v]) => ({ call: k, ...v })),
  };
  await mkdir(OUT, { recursive: true });
  const file = join(OUT, `inspect-${stamp()}.json`);
  await writeFile(file, JSON.stringify(report, null, 2));

  const guess = (store: Record<string, Record<string, unknown>>, typ: RegExp) => Object.entries(store).find(([, d]) => d['kind'] === 'jwt' && typ.test(String(d['typ'] ?? '')))?.[0];
  console.log('\n== sessionStorage');
  for (const [k, d] of Object.entries(report.sessionStorage)) console.log(`  ${k}: ${JSON.stringify(d)}`);
  console.log('== localStorage');
  for (const [k, d] of Object.entries(report.localStorage)) console.log(`  ${k}: ${JSON.stringify(d)}`);
  console.log('== cookies (không in giá trị)');
  for (const c of cookies) console.log(`  ${c.name}  ${c.domain}${c.path}${c.httpOnly ? '  HttpOnly' : ''}`);
  console.log('== API app đã gọi');
  for (const c of report.apiCalls) console.log(`  ${c.status}  ${c.call}${c.contextHeaders.length ? `  header: ${c.contextHeaders.join(', ')}` : ''}`);
  console.log('\n== Gợi ý cho server/src/session/bpa-profile.ts (kiểm tra lại bằng mắt)');
  console.log(`  TOKEN_KEYS.access   = ${guess(report.sessionStorage, /bearer/i) ?? guess(report.localStorage, /bearer/i) ?? '? (không thấy JWT typ Bearer)'}`);
  console.log(`  TOKEN_KEYS.refresh  = ${guess(report.sessionStorage, /refresh|offline/i) ?? guess(report.localStorage, /refresh|offline/i) ?? '?'}`);
  console.log(`  TOKEN_KEYS.idToken  = ${guess(report.sessionStorage, /^id$/i) ?? guess(report.localStorage, /^id$/i) ?? '?'}`);
  const ctxKey = [...Object.keys(report.localStorage), ...Object.keys(report.sessionStorage)].find((k) => /context/i.test(k));
  console.log(`  CONTEXT_KEYS.contextId = ${ctxKey ?? '?'}`);
  console.log(`  Key đồng bộ tab (*_st): ${Object.keys(report.sessionStorage).filter((k) => k.endsWith('_st')).join(', ') || 'không có'}`);
  console.log(`\nĐã lưu: ${file}`);
  await browser.close();
}

interface Target { username: string; context?: string }

async function credentials(env: Environment, targets: Target[]): Promise<Map<string, { user: TestUser; password: string; context?: string }>> {
  const store = new FileStore(ROOT);
  const keyFile = join(ROOT, '.testlab/key');
  const key = process.env['TESTLAB_KEY'] || (existsSync(keyFile) ? (await readFile(keyFile, 'utf8')).trim() : undefined);
  const secrets = new SecretsFile(join(ROOT, 'secrets.enc.yaml'), key);
  const out = new Map<string, { user: TestUser; password: string; context?: string }>();
  for (const t of targets) {
    let user: TestUser = { username: t.username, displayName: t.username, attributes: {}, passwordRef: `${env.id}/${t.username}` };
    let password: string | undefined;
    try {
      user = (await store.get<TestUser>('user', t.username, env.id)).data;
      password = await secrets.get(user.passwordRef);
    } catch { /* not in data, or no key: ask */ }
    password ??= await ask(`Mật khẩu ${t.username} (không hiện khi gõ): `, true);
    const context = t.context ?? user.defaultContext;
    out.set(t.username, { user, password, ...(context ? { context } : {}) });
  }
  return out;
}

async function runCheck(o: { env: string; users: string[]; rounds: number; dwell: number; channel?: string; headless: boolean; from?: string }): Promise<number> {
  const base = await loadEnv(o.env);
  const env: Environment = o.from === 'page' || o.from === 'server' ? { ...base, keycloak: { ...base.keycloak, requestsFrom: o.from } } : base;
  const targets: Target[] = o.users.map((u) => { const [username, context] = u.split('@'); return { username: username!.trim(), ...(context ? { context: context.trim() } : {}) }; });
  if (targets.length < 2) throw new Error('Cần ít nhất 2 --user để thử switch');
  const creds = await credentials(env, targets);
  const mgr = new SessionManager(env, async (actor) => creds.get(actor)!);
  const browser = await launch(o.headless, o.channel);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const dir = join(OUT, `run-${stamp()}`);
  await mkdir(dir, { recursive: true });
  const issuer = new URL(env.keycloak.issuer);
  const rows: Record<string, unknown>[] = [];
  let failed = 0;
  console.log(`\nMôi trường ${env.name} (${env.appOrigin}), login ${env.keycloak.loginMode}, request từ ${env.keycloak.requestsFrom ?? 'server'}\n`);
  for (let round = 1; round <= o.rounds; round++) {
    for (const t of targets) {
      const t0 = Date.now();
      const row: Record<string, unknown> = { round, user: t.username };
      try {
        const s = await mgr.switchTo(t.username, page, 'same-window');
        await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
        await page.waitForTimeout(o.dwell * 1000); // let the app run (and rotate tokens) like a real step would
        const tr = mgr.trace.at(-1)!;
        const url = page.url();
        const onKeycloak = url.startsWith(issuer.origin + issuer.pathname.split('/realms')[0]) && url.includes('/realms/');
        const access = await page.evaluate((k) => sessionStorage.getItem(k), TOKEN_KEYS.access).catch(() => null);
        const owner = access ? tokenUsername(access) : undefined;
        const me = await page.evaluate(async ({ u, at }) => {
          try { const r = await fetch(u, { headers: { Authorization: `Bearer ${at}` }, credentials: 'include' }); return r.status; } catch (e) { return String(e); }
        }, { u: `${env.apiBaseUrl.replace(/\/$/, '')}${SA_PATHS.me}`, at: access ?? '' });
        const ok = !onKeycloak && !!access && (owner === undefined || owner.toLowerCase() === t.username.toLowerCase()) && me === 200;
        const shot = join(dir, `${round}-${t.username}.png`);
        await page.screenshot({ path: shot }).catch(() => undefined);
        Object.assign(row, { ok, via: tr.via, savedPrevious: tr.captured, sa: s.contextName, ms: Date.now() - t0, url, tokenOwner: owner ?? '(token không phải JWT)', usersMe: me, screenshot: shot });
        if (!ok) failed++;
        console.log(`${ok ? 'ĐẠT ' : 'LỖI '} vòng ${round}  ${t.username.padEnd(14)} ${String(tr.via).padEnd(9)} ${String(Date.now() - t0).padStart(5)} ms  SA ${s.contextName}  users/me ${me}  token của ${owner ?? '?'}${onKeycloak ? '  (đang ở trang Keycloak!)' : ''}`);
      } catch (e) {
        failed++;
        Object.assign(row, { ok: false, error: (e as Error).message, ms: Date.now() - t0 });
        console.log(`LỖI  vòng ${round}  ${t.username}: ${(e as Error).message}`);
        await page.screenshot({ path: join(dir, `${round}-${t.username}-error.png`) }).catch(() => undefined);
      }
      rows.push(row);
    }
  }
  await writeFile(join(dir, 'report.json'), JSON.stringify({ env: { id: env.id, appOrigin: env.appOrigin, loginMode: env.keycloak.loginMode, requestsFrom: env.keycloak.requestsFrom ?? 'server' }, rows }, null, 2));
  console.log(`\n${failed ? `${failed} lần switch lỗi` : 'Mọi lần switch đều đạt'}. Ảnh và report: ${dir}`);
  console.log('Cột thứ 3: login = đăng nhập mới, cached = dùng lại phiên, refreshed = làm mới token. Từ vòng 2 nên thấy cached/refreshed.');
  if (!o.headless) await ask('Nhấn Enter để đóng trình duyệt… ');
  await browser.close();
  return failed ? 1 : 0;
}

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      env: { type: 'string' }, origin: { type: 'string' }, user: { type: 'string', multiple: true },
      rounds: { type: 'string' }, dwell: { type: 'string' }, channel: { type: 'string' }, headless: { type: 'boolean' }, from: { type: 'string' },
    },
  });
  const cmd = positionals[0];
  if (cmd === 'inspect') { await inspect(values.env, values.origin, values.channel); return 0; }
  if (cmd === 'run' && values.env) {
    return runCheck({ env: values.env, users: values.user ?? [], rounds: Number(values.rounds ?? 2), dwell: Number(values.dwell ?? 3), headless: !!values.headless, ...(values.channel ? { channel: values.channel } : {}), ...(values.from ? { from: values.from } : {}) });
  }
  console.log(`Cách dùng:
  switch-check inspect --env <id> | --origin <url> [--channel chrome]
  switch-check run --env <id> --user <u>[@<SA>] --user <u>[@<SA>] [--rounds 2] [--dwell 3] [--from server|page] [--channel chrome] [--headless]`);
  return 2;
}

main(process.argv.slice(2)).then((c) => process.exit(c), (e: Error) => { console.error(`Lỗi: ${e.message}`); process.exit(1); });
