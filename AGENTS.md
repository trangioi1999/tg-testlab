# AGENTS.md — rules for AI agents working in this repo

TG TestLab: a local-first web app (Angular UI + local Node server) for API and E2E testing with Playwright.
Spec: `docs/superpowers/specs/2026-12-08-tg-testlab-poc-design.md`.
Plan: `docs/superpowers/plans/2026-12-08-poc-implementation.md`.
Mockups: `design/poc-mockups/` (open `screens/<Screen>.html` in a browser; PNGs in `screenshots/`).

## Two agents, two lanes

| Path | Owner |
|---|---|
| `app/**` | **Antigravity** (Lane U) |
| everything else: `shared/**`, `server/**`, `tests/**`, `data/**`, root config | Claude Code (Lane S) |
| `docs/contract-changes.md` | both, append only |

- Never edit files outside your lane. If you are Antigravity: do not touch `shared/`, root `package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.gitignore`.
- Need something in the contract (`shared/src/api.ts`, schemas, fixtures)? Append a dated entry to `docs/contract-changes.md` (what, why, proposed TypeScript) and keep working with the current contract. Do not wait.
- You may add dependencies to `app/package.json` only.

## Lane U (Antigravity): Angular app

Build the UI against `@tg/shared`:
- `ApiClient` interface and `ROUTES` in `shared/src/api.ts`, event types in `shared/src/events.ts`, schemas/types in `shared/src/schemas/`.
- `FIXTURES` in `shared/src/fixtures.ts`: data that matches every mockup. Your `FixtureApiClient` serves it (with ~300 ms latency, and the `liveScript` replayed as a fake `EventSource`).
- The app runs on fixtures with `npm run dev:fixture -w app` (configuration `fixture`), and against the local server with `npm run dev -w app` (`environment.api = 'http'`, proxy to 127.0.0.1:4321).

### Rules
- Angular latest stable, standalone components, signals, new control flow (`@if`, `@for`), `OnPush`. Angular CDK allowed. No other UI kit, no Tailwind needed: plain CSS with tokens.
- Copy the `:root{…}` block from the `<style>` in `design/poc-mockups/source/Main.dc.html` verbatim into `app/src/styles/tokens.css`. Use only those CSS variables for colour and font. Reuse the component classes from that `<style>` block (`.btn`, `.btn-p`, `.btn-ai`, `.panel`, `.pill ok|bad|warn|neu|ai`, `table.t`, `.tab`, `input.f`, `select.f`) in `app/src/styles/components.css`.
- Each screen must look like `design/poc-mockups/screenshots/<Screen>.png`. Vietnamese copy exactly as in the mockup.
- Green = primary action, selection, state. Purple (`--ai*`) only for AI-originated content. No gradients, no uppercase tracked labels, status always has text (never colour alone).
- Every data region has loading, empty, error and ready states (see `screenshots/States.png`).
- Never display a password or token after it is entered. Password columns show `••••••`.
- Accessibility: real `<button>`/`<a>`, `aria-current="page"` on active nav, visible `:focus-visible`, labels on inputs.
- Tests: Angular CLI default test runner + `@testing-library/angular`. Write the failing test first, then the code.
- After each task: `npm test -w app` and `npm run build -w app` must pass, then commit `feat(app): …` (only `app/**` and, if needed, an append to `docs/contract-changes.md`).

### Tasks (details and acceptance tests in the plan, section "Lane U")
1. **U1** Scaffold `app/` (`npx @angular/cli@latest new app --standalone --routing --style=css --skip-git --ssr=false --skip-install`, then `npm install` from the repo root), tokens, shell (Sidebar, Topbar), `API_CLIENT` token, `HttpApiClient` (409 → `ConflictError` carrying `details`), `FixtureApiClient`, routes, `proxy.conf.json` (`/api` → `http://127.0.0.1:4321`). Add `"@tg/shared": "*"` to app dependencies.
2. **U2** Khởi tạo (`/setup`) and Cài đặt (`/settings`). Mockups `Setup`, `Settings`.
3. **U3** Test users và roles (`/users`, 3 tabs). Mockup `TestUsers`.
4. **U4** Workflows list and detail with actor lane. Mockups `Workflows`, `WorkflowDetail`, conflict state from `States`.
5. **U5** Live session and Duyệt code AI. Mockups `LiveSession`, `AiReview`.
6. **U6** API specs and Test theo ticket. Mockups `ApiSpecs`, `TicketTesting`.
7. **U7** Lần chạy, Chi tiết lần chạy, Test cases, Tổng quan. Mockups `Runs`, `RunDetail`, `TestCases`, `Main`.

Routes: `/setup`, `/` (Tổng quan), `/workflows`, `/workflows/:id`, `/workflows/:id/live`, `/workflows/:id/review`, `/tickets`, `/api-specs`, `/runs`, `/runs/:id`, `/test-cases`, `/users`, `/settings`, `**` → not found.

## Lane S (Claude Code)
Server, Playwright tests, contract. See plan tasks S1–S11 and I1.
