import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import type { TestUser } from '@tg/shared';
import { FakeBpa } from '../../src/testing/fake-bpa.js';
import { loginAs } from '../../src/session/login.js';
import { applyIsolated, applySameWindow } from '../../src/session/apply-session.js';
import { loginViaRedirect } from '../../src/session/redirect-login.js';
import { SessionManager } from '../../src/session/session-manager.js';
import { TOKEN_KEYS } from '../../src/session/bpa-profile.js';

const user = (username: string, defaultContext?: string): TestUser => ({ username, displayName: username, attributes: {}, passwordRef: `fake/${username}`, ...(defaultContext ? { defaultContext } : {}) });

let bpa: FakeBpa;
let browser: Browser;

beforeAll(async () => {
  bpa = await new FakeBpa({
    users: {
      maker01: { password: 'p-maker', sas: [{ id: 'sa1', name: 'Công ty ABC' }, { id: 'sa2', name: 'Công ty DEF' }] },
      checker01: { password: 'p-checker', sas: [{ id: 'sa1', name: 'Công ty ABC' }] },
      approver02: { password: 'p-appr', locked: true, sas: [] },
    },
  }).start();
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); await bpa?.stop(); });

const shownUser = async (page: import('playwright').Page) => {
  await page.waitForFunction(() => document.getElementById('user')?.textContent !== 'Đang tải…');
  return page.locator('#user').textContent();
};

describe('loginAs (direct grant)', () => {
  it('logs in and selects the SA by name', async () => {
    const s = await loginAs(bpa.env(), user('maker01'), 'p-maker', 'Công ty DEF');
    expect(s).toMatchObject({ username: 'maker01', contextId: 'ctx-maker01-sa2', contextName: 'Công ty DEF', origin: bpa.origin });
    expect(s.expiresAt).toBeGreaterThan(Date.now());
  });

  it('refuses to fall back to another SA when the name does not match', async () => {
    const err = await loginAs(bpa.env(), user('maker01'), 'p-maker', 'Công ty XYZ').catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'NO_SERVICE_AGREEMENT', health: 'no_sa' });
    expect((err as Error).message).toContain('Công ty ABC');
  });

  it('classifies wrong password and locked accounts', async () => {
    await expect(loginAs(bpa.env(), user('maker01'), 'sai', undefined)).rejects.toMatchObject({ code: 'AUTH_FAILED', health: 'auth_failed' });
    await expect(loginAs(bpa.env(), user('approver02'), 'p-appr', undefined)).rejects.toMatchObject({ code: 'AUTH_FAILED', health: 'locked' });
  });
});

describe('apply session', () => {
  it('same-window: switching replaces the old user completely', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const maker = await loginAs(bpa.env(), user('maker01'), 'p-maker', 'Công ty ABC');
    await applySameWindow(page, maker, '/home');
    expect(await shownUser(page)).toBe('maker01');

    const checker = await loginAs(bpa.env(), user('checker01'), 'p-checker', undefined);
    await applySameWindow(page, checker, 'stay');
    expect(await shownUser(page)).toBe('checker01');
    expect(page.url()).toBe(`${bpa.origin}/home`);
    const storage = await page.evaluate(() => ({ ...sessionStorage, ...Object.fromEntries(Object.entries(localStorage).map(([k, v]) => [`ls:${k}`, v])) }));
    expect(storage[TOKEN_KEYS.access]).toBe(checker.accessToken);
    expect(storage['ls:contextId']).toBe('ctx-checker01-sa1');
    expect(storage['got_session_data_st']).toBe('synced');
    expect(storage['checked_terminate_session']).toBe('true');
    expect(JSON.stringify(storage)).not.toContain('maker01');
    await ctx.close();
  });

  it('isolated: init script does not overwrite a token the app rotated', async () => {
    const ctx = await browser.newContext();
    const maker = await loginAs(bpa.env(), user('maker01'), 'p-maker', 'Công ty ABC');
    await applyIsolated(ctx, maker);
    const page = await ctx.newPage();
    await page.goto(`${bpa.origin}/home`);
    expect(await shownUser(page)).toBe('maker01');
    const rotated = await loginAs(bpa.env(), user('maker01'), 'p-maker', 'Công ty ABC');
    await page.evaluate(([k, v]) => sessionStorage.setItem(k!, v!), [TOKEN_KEYS.access, rotated.accessToken]);
    await page.reload();
    expect(await page.evaluate((k) => sessionStorage.getItem(k), TOKEN_KEYS.access)).toBe(rotated.accessToken);
    await ctx.close();
  });
});

describe('SessionManager', () => {
  const resolve = async (actor: string) => actor === 'maker'
    ? { user: user('maker01'), password: 'p-maker', context: 'Công ty ABC' }
    : { user: user('checker01'), password: 'p-checker' };

  it('maker → checker → maker refreshes an expired token, and logs in again when refresh is rejected', async () => {
    let clock = Date.now();
    const mgr = new SessionManager(bpa.env(), resolve, { now: () => clock });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();

    await mgr.switchTo('maker', page, 'same-window');
    expect(await shownUser(page)).toBe('maker01');
    await mgr.switchTo('checker', page, 'same-window');
    expect(await shownUser(page)).toBe('checker01');

    bpa.expireAccessTokens();
    clock += 400_000; // past the 300 s access TTL, within the 1800 s refresh TTL
    const before = bpa.log.length;
    const s = await mgr.switchTo('maker', page, 'same-window');
    const calls = bpa.log.slice(before);
    expect(calls.filter((c) => c.endsWith('/token'))).toHaveLength(1);
    expect(await shownUser(page)).toBe('maker01');
    expect(s.contextName).toBe('Công ty ABC');

    bpa.expireAccessTokens();
    bpa.revokeRefreshTokens();
    clock += 400_000;
    const s2 = await mgr.switchTo('checker', page, 'same-window');
    expect(s2.username).toBe('checker01');
    expect(await shownUser(page)).toBe('checker01');
    await ctx.close();
  });

  it('a fresh cached session is reused without calling Keycloak', async () => {
    const mgr = new SessionManager(bpa.env(), resolve);
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await mgr.switchTo('maker', page, 'same-window');
    await mgr.switchTo('checker', page, 'same-window');
    const before = bpa.log.length;
    await mgr.switchTo('maker', page, 'same-window');
    expect(bpa.log.slice(before).filter((c) => c.endsWith('/token'))).toHaveLength(0);
    await ctx.close();
  });
});

describe('redirect mode', () => {
  it('fills the Keycloak form, picks the SA card and ends on the landing page', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const s = await loginViaRedirect(page, bpa.env({ keycloak: { ...bpa.env().keycloak, loginMode: 'redirect' } }), user('maker01'), 'p-maker', 'Công ty DEF');
    expect(await shownUser(page)).toBe('maker01');
    expect(s.contextId).toBe('ctx-maker01-sa2');
    await ctx.close();
  });

  it('stops after one wrong-password attempt', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const before = bpa.log.length;
    await expect(loginViaRedirect(page, bpa.env(), user('maker01'), 'sai', undefined)).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect(bpa.log.slice(before).filter((c) => c.includes('login-actions'))).toHaveLength(1);
    await ctx.close();
  });
});
