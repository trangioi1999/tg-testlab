import type { Environment, TestUser } from '@tg/shared';
import type { Page } from 'playwright';
import { CONTEXT_KEYS, TOKEN_KEYS } from './bpa-profile.js';
import { SessionError, type Session } from './login.js';

/**
 * loginMode: redirect (realm without Direct Access Grant): fill the Keycloak form once, click the SA card
 * by name, then read the session back from storage so it can be cached and re-applied like a direct one.
 */
export async function loginViaRedirect(page: Page, env: Environment, user: TestUser, password: string, context: string | undefined): Promise<Session> {
  const origin = new URL(env.appOrigin).origin;
  const authUrl = new URL(`${env.keycloak.issuer.replace(/\/$/, '')}/protocol/openid-connect/auth`);
  authUrl.search = new URLSearchParams({ client_id: env.keycloak.clientId, response_type: 'code', scope: 'openid', redirect_uri: new URL(env.landingPath, origin).toString() }).toString();
  await page.context().clearCookies();
  await page.goto(authUrl.toString());
  await page.locator('#username').fill(user.username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();

  const wanted = context ?? user.defaultContext;
  const outcome = await Promise.race([
    page.locator('#input-error, .kc-feedback-text, .alert-error').first().waitFor({ timeout: 15_000 }).then(() => 'error' as const),
    page.locator('.sa-card').first().waitFor({ timeout: 15_000 }).then(() => 'sa' as const),
    page.waitForURL((u) => u.origin === origin && !u.href.startsWith(env.keycloak.issuer) && !u.pathname.startsWith('/select-sa'), { timeout: 15_000 }).then(() => 'home' as const),
  ]).catch(() => 'timeout' as const);

  if (outcome === 'error') {
    const msg = (await page.locator('#input-error, .kc-feedback-text, .alert-error').first().textContent())?.trim() ?? '';
    throw new SessionError('AUTH_FAILED', `Đăng nhập ${user.username} thất bại: ${msg}`, /disabled|locked/i.test(msg) ? 'locked' : 'auth_failed');
  }
  if (outcome === 'timeout') throw new SessionError('UPSTREAM', `Không thấy trang chọn SA hoặc trang chủ sau khi đăng nhập ${user.username}`, 'error');
  if (outcome === 'sa') {
    const cards = page.locator('.sa-card');
    const card = wanted ? cards.filter({ hasText: wanted }) : cards.first();
    if ((await card.count()) === 0) {
      const have = (await cards.allTextContents()).join(', ');
      throw new SessionError('NO_SERVICE_AGREEMENT', `${user.username} không có SA "${wanted}". SA hiện có: ${have}`, 'no_sa');
    }
    await card.first().click();
    await page.waitForURL((u) => !u.pathname.startsWith('/select-sa'));
  }
  const st = await page.evaluate(([t, c]) => ({
    access: sessionStorage.getItem(t!.access), refresh: sessionStorage.getItem(t!.refresh), idToken: sessionStorage.getItem(t!.idToken),
    expiresAt: sessionStorage.getItem(t!.expiresAt), contextId: localStorage.getItem(c!.contextId),
  }), [TOKEN_KEYS, CONTEXT_KEYS] as const);
  if (!st.access || !st.refresh || !st.contextId) throw new SessionError('UPSTREAM', 'Đăng nhập xong nhưng không đọc được token hoặc contextId từ trình duyệt', 'error');
  const expiresAt = Number(st.expiresAt) || Date.now() + 60_000;
  const s: Session = {
    username: user.username, origin, accessToken: st.access, refreshToken: st.refresh,
    expiresAt, refreshExpiresAt: expiresAt, contextId: st.contextId, contextName: wanted ?? '',
  };
  if (st.idToken) s.idToken = st.idToken;
  return s;
}
