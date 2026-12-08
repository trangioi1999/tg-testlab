const ID_LIKE = /^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z]{1,6}-\d+|[0-9a-f]{24,})$/i;

function templateRe(t: string): RegExp {
  return new RegExp(`^${t.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+')}$`);
}

/** '/payment-orders/58213' → '/payment-orders/{id}', preferring known OpenAPI templates (most specific first). */
export function normalizeApiPath(path: string, templates: string[]): string {
  const sorted = [...templates].sort((a, b) => b.split('/').length - a.split('/').length || a.split('{').length - b.split('{').length);
  const hit = sorted.find((t) => templateRe(t).test(path));
  if (hit) return hit;
  return path.split('/').map((seg) => (ID_LIKE.test(seg) ? '{id}' : seg)).join('/');
}

/** Remote MFE name from a remoteEntry URL: '/mfe/payment-mfe/remoteEntry.json' → 'payment-mfe'. */
export function remoteFromUrl(url: string): string | null {
  const m = /\/([^/]+)\/remoteEntry\.(?:m?js|json)(?:\?|$)/.exec(url);
  return m ? m[1]! : null;
}
