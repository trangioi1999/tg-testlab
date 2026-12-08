import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import type { TestUser } from '@tg/shared';
import { FakeBpa } from '../../src/testing/fake-bpa.js';
import { SessionManager } from '../../src/session/session-manager.js';
import { TOKEN_KEYS } from '../../src/session/bpa-profile.js';
import { jwtClaims, tokenUsername } from '../../src/session/page-session.js';

const user = (username: string): TestUser => ({ username, displayName: username, attributes: {}, passwordRef: `fake/${username}` });
const resolve = async (actor: string) => (actor === 'maker'
  ? { user: user('maker01'), password: 'p-maker', context: 'Công ty ABC' }
  : { user: user('checker01'), password: 'p-checker' });

let bpa: FakeBpa;
let browser: Browser;
beforeAll(async () => {
  bpa = await new FakeBpa({ users: { maker01: { password: 'p-maker', sas: [{ id: 'sa1', name: 'Công ty ABC' }] }, checker01: { password: 'p-checker', sas: [{ id: 'sa1', name: 'Công ty ABC' }] } } }).start();
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); await bpa?.stop(); });

const shownUser = async (page: Page) => {
  await page.waitForFunction(() => document.getElementById('user')?.textContent !== 'Đang tải…');
  return page.locator('#user').textContent();
};

/** What the real app does while the user works: refresh grant from the tab, new tokens written back (old refresh token revoked). */
const appRotatesTokens = (page: Page, origin: string) => page.evaluate(async ({ origin, k }) => {
  const rt = sessionStorage.getItem(k.refresh)!;
  const r = await fetch(`${origin}/realms/bpa/protocol/openid-connect/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: rt, client_id: 'bpa-web' }) });
  const t = await r.json();
  sessionStorage.setItem(k.access, t.access_token);
  sessionStorage.setItem(k.refresh, t.refresh_token);
}, { origin, k: { access: TOKEN_KEYS.access, refresh: TOKEN_KEYS.refresh } });

describe('same-window switch, the way the extension does it', () => {
  it('saves tokens the app rotated before leaving, so switching back refreshes instead of logging in again', async () => {
    let clock = Date.now();
    const mgr = new SessionManager(bpa.env(), resolve, { now: () => clock });
    const page = await (await browser.newContext()).newPage();
    await mgr.switchTo('maker', page, 'same-window');
    expect(await shownUser(page)).toBe('maker01');
    await appRotatesTokens(page, bpa.origin); // the refresh token TestLab got at login is now revoked

    await mgr.switchTo('checker', page, 'same-window');
    expect(await shownUser(page)).toBe('checker01');

    bpa.expireAccessTokens();
    clock += 400_000;
    await mgr.switchTo('maker', page, 'same-window');
    expect(await shownUser(page)).toBe('maker01');
    expect(mgr.trace.map((t) => [t.actor, t.via, t.captured])).toEqual([
      ['maker', 'login', false], ['checker', 'login', true], ['maker', 'refreshed', false],
    ]);
  });

  it('keeps each user’s own app cookies, drops the other user’s and all IdP cookies, clears every *_st key', async () => {
    const mgr = new SessionManager(bpa.env(), resolve);
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await mgr.switchTo('maker', page, 'same-window');
    const host = new URL(bpa.origin).hostname;
    await ctx.addCookies([{ name: 'GW_SESSION', value: 'maker-gw', domain: host, path: '/' }]);
    await page.evaluate(() => { sessionStorage.setItem('menu_st', 'old'); localStorage.setItem('x_st', 'old'); });

    await mgr.switchTo('checker', page, 'same-window');
    expect((await ctx.cookies()).map((c) => c.name)).not.toContain('GW_SESSION');
    expect(await page.evaluate(() => [sessionStorage.getItem('menu_st'), localStorage.getItem('x_st'), sessionStorage.getItem('got_session_data_st')])).toEqual([null, null, 'synced']);

    await mgr.switchTo('maker', page, 'same-window');
    expect((await ctx.cookies()).find((c) => c.name === 'GW_SESSION')?.value).toBe('maker-gw');
    expect(await shownUser(page)).toBe('maker01');
  });

  it("requestsFrom: 'page' sends login and SA requests from the app tab (Origin = app)", { timeout: 30_000 }, async () => {
    const env = bpa.env();
    const mgr = new SessionManager({ ...env, keycloak: { ...env.keycloak, requestsFrom: 'page' } }, resolve);
    const page = await (await browser.newContext()).newPage();
    const before = bpa.log.length;
    await mgr.switchTo('maker', page, 'same-window');
    expect(await shownUser(page)).toBe('maker01');
    const sent = bpa.log.slice(before).map((l, i) => [l, bpa.origins[before + i]] as const);
    // Browsers send Origin on POST (same-origin GETs carry none), so the POSTs prove where requests came from.
    for (const path of ['/token', '/user-context']) {
      const hit = sent.find(([l]) => l.endsWith(path));
      expect(hit?.[1], path).toBe(bpa.origin);
    }
  });

  it('reads owner and expiry from JWTs, tolerates opaque tokens', () => {
    const jwt = `x.${Buffer.from(JSON.stringify({ preferred_username: 'maker01', exp: 100 })).toString('base64url')}.y`;
    expect(tokenUsername(jwt)).toBe('maker01');
    expect(jwtClaims(jwt)?.['exp']).toBe(100);
    expect(tokenUsername('at-maker01-1')).toBeUndefined();
  });
});
