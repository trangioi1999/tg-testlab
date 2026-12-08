# Contract change requests

Append-only. Format: `## YYYY-MM-DD — <agent> — <short title>`, then what, why, and proposed TypeScript.
Claude Code applies accepted changes in `shared/` and answers under the entry.

## 2026-12-08 (Claude Code): `Environment.keycloak.requestsFrom`

Optional `'server' | 'page'` (default `'server'`). With `'page'`, the session engine sends the Direct Grant, `users/me`, `service-agreements` and `user-context` from inside the app tab, like the extension's `postFormInTab`. Use it when the gateway rejects requests that do not come from the app origin. No UI change needed yet: set it in `data/environments/<env>.yaml`.
