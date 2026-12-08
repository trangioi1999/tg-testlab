import type { Page } from 'playwright';

/**
 * A fetch that runs inside the app tab (like the extension's postFormInTab): the request carries the app's
 * Origin and cookies, for gateways that reject anything else. Opens the app origin first if needed.
 */
export function pageFetch(page: Page, origin: string): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (!page.url().startsWith(origin)) await page.goto(new URL('/', origin).toString(), { waitUntil: 'commit' });
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => { headers[k] = v; });
    const body = init?.body === undefined || init.body === null ? undefined : String(init.body);
    const r = await page.evaluate(async ({ url, method, headers, body }) => {
      const res = await fetch(url, { method, headers, body, credentials: 'include' });
      const h: [string, string][] = [];
      res.headers.forEach((v, k) => h.push([k, v]));
      return { status: res.status, headers: h, text: await res.text() };
    }, { url, method: init?.method ?? 'GET', headers, body });
    return new Response(r.status === 204 || r.status === 304 ? null : r.text, { status: r.status, headers: r.headers });
  }) as typeof fetch;
}
