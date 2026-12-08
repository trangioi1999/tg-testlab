# TG TestLab POC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Two agents work this plan in parallel.** Lane **S** (server, test engine, contracts) belongs to **Claude Code**. Lane **U** (Angular app) belongs to **Antigravity**. Task 0 is done first by Claude Code and is the contract both lanes build on. Read "Lanes and ownership" before touching any file.

**Goal:** A local-first TG TestLab demo: Angular UI + local Node server that stores data as YAML in Git, logs into the BPA app through Keycloak + Service Agreement, records and replays multi-user workflows with Playwright, generates smoke tests from OpenAPI, and reports runs (also in GitLab CI).

**Architecture:** npm workspaces in one repo. `shared/` holds Zod schemas and the typed API contract. `server/` (Fastify) owns files, Git, secrets, GitLab/Jira, Playwright and the `claude` CLI, and serves REST + SSE on `localhost:4321`. `app/` (Angular) only talks to that API through an `ApiClient` interface, with a fixture implementation so it can be built before the server exists. `tests/` is the Playwright project the server runs.

**Tech Stack:** Node 22+, TypeScript strict, Fastify 5, Zod 4, `yaml`, `simple-git`, `@napi-rs/keyring`, `@playwright/test` + `playwright`, `ajv` + `ajv-formats`, `@apidevtools/swagger-parser`, `exceljs`, Vitest; Angular (latest stable, standalone, signals), Angular CDK.

**Spec:** `docs/superpowers/specs/2026-12-08-tg-testlab-poc-design.md`. **Mockups:** `design/poc-mockups/` (screens in `screens/*.html`, screenshots in `screenshots/`, design tokens in the `<style>` block of any `source/*.dc.html`).

## Global Constraints

- Node `>=22`. TypeScript `strict: true`; no `any` (`@typescript-eslint/no-explicit-any: error`); `unknown` only at boundaries, parsed with Zod immediately.
- One repo, npm workspaces: `shared`, `server`, `tests`, `app`. Import shared code as `@tg/shared`.
- Server listens on `127.0.0.1:4321` only (never `0.0.0.0`). All routes under `/api`. Server also serves the built app from `app/dist/app/browser` at `/`.
- Data lives in `data/` as YAML, one entity per file, keys in a fixed order, indent 2, written via `shared/src/yaml.ts` `stringifyStable()`.
- Local-only state lives in `.testlab/` (gitignored): `local.yaml`, `runs/`, `user-health.json`, `drafts/`.
- Passwords never appear in plaintext in `data/`, logs, API responses or the UI. `secrets.enc.yaml` values are AES-256-GCM, key from env `TESTLAB_KEY` (base64, 32 bytes).
- Personal tokens (GitLab, Jira) live in the OS keychain, service `tg-testlab`, accounts `gitlab` / `jira`; in CI they come from env `GITLAB_TOKEN` / `JIRA_TOKEN`. The API exposes only `hasToken: boolean`.
- UI copy is Vietnamese, technical terms kept in English (workflow, step, run, trace, endpoint), exactly as in the mockups.
- Visual tokens: copy the `:root{…}` block from `design/poc-mockups/source/Main.dc.html` verbatim into `app/src/styles/tokens.css`. Green only for primary action, selection and state; purple (`--ai`) only for AI-originated content. No gradients, no uppercase tracked labels.
- Every list/detail region in the app has loading, empty, error and ready states (mockup `States`).
- AI output is never applied without an explicit user approval action.
- Commit after every task, conventional commits, one lane's files per commit.

## Lanes and ownership

| Path | Owner | Rule for the other agent |
|---|---|---|
| `package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.gitignore`, `.gitlab-ci.yml` | Claude Code | Do not edit. Ask via `docs/contract-changes.md`. |
| `shared/**` (schemas, API contract, fixtures) | Claude Code | Read only. Need a change? Append a request to `docs/contract-changes.md` and keep using the current contract. |
| `server/**`, `tests/**`, `data/**` (seed) | Claude Code | Do not edit. |
| `app/**` | Antigravity | Claude Code does not edit until Task I1. |
| `docs/contract-changes.md` | both | Append only, dated entries. |

Antigravity's entry point: `AGENTS.md` at the repo root.

## Review Focus

1. **Concurrent edit of the same YAML file** (two people, or UI + hand edit): save must return 409 with the current version, never silently overwrite. Test in Task S1.
2. **A hand-edited YAML file that fails its schema**: that entity is listed with an error, every other entity still loads, the server does not crash. Test in Task S1.
3. **Missing or wrong `TESTLAB_KEY`**: anything that needs a password fails with code `SECRET_KEY_MISSING` / `SECRET_KEY_INVALID` and a Vietnamese message; nothing is written in plaintext. Test in Task S3.
4. **Switching back to a user whose access token expired while another user was active** (same-window mode): the engine refreshes, or logs in again if the refresh token was rotated or revoked, and never injects an expired token. Test in Task S6.
5. **A Playwright child process that crashes, hangs past its timeout, or is cancelled**: the run ends as `failed` / `cancelled` with whatever artifacts exist, and the next queued run starts. Test in Task S8.

---

## Task 0 (Claude Code, blocking): Workspace scaffold and shared contract

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.gitignore` (add `node_modules/`, `.testlab/`, `dist/`, `.env`), `.nvmrc` (`22`)
- Create: `shared/package.json` (`name: @tg/shared`), `shared/src/{index,ids,yaml,errors,schemas/*,api,events,fixtures}.ts`, `shared/test/*.test.ts`
- Create: `AGENTS.md`, `docs/contract-changes.md`

**Interfaces (Produces):**

```ts
// shared/src/schemas/*.ts — one file per entity, each exports XSchema and type X = z.infer<typeof XSchema>
ProjectSchema        // spec §4.1 project.yaml: name, gitlab{baseUrl}, jira{baseUrl, deployment:'cloud'|'server', projectKeys[]}, frontend{repo, nx}, backend[{service, repo, openapi: string[]}]
EnvironmentSchema    // id, name, appOrigin(url), apiBaseUrl(url), keycloak{issuer(url), clientId, loginMode:'direct'|'redirect'}, landingPath, allowMutations(boolean, default false)
TestUserSchema       // username, displayName, attributes: Record<string,string>, passwordRef, defaultContext?
RolesSchema          // roles: Record<role, Record<envId, username>>
WorkflowSchema       // spec §4.1: id(slug), name, status:'draft'|'ready', tags[], actors: Record<actor,{role, context?}>, steps[{id, name, actor, run, with?, expect?, captured?{routes[], remotes[], apis[]}}]
TestCaseSchema       // key /^TC-\d{4}$/, title, source{workflow?|jira?|openapi?}, origin:'recorded'|'ai-draft'|'manual', reviewStatus:'draft'|'reviewed', preconditions[], steps[{actor, action, expected, screenshot?}]
OpenApiSourceSchema  // service, repo, ref(default 'develop'), globs[], pulledCommit?, pulledAt?
RunSummarySchema     // id /^RUN-\d{4,}$/, kind:'workflow'|'api'|'ticket', title, env, status:'queued'|'running'|'passed'|'failed'|'cancelled', counts{passed,failed,skipped}, startedAt, finishedAt?, by, sessionMode:'isolated'|'same-window'
RunNodeSchema        // tree of tests/steps: id, label, kind:'workflow'|'step'|'switch'|'api', status, durationMs, error?{message, request?, expected?, received?}, artifacts{screenshot?, video?, trace?}, children[]
LocalConfigSchema    // .testlab/local.yaml: frontendPath?, defaultEnv, sessionMode, workers(1..8, default 2), keepRunsDays(default 30)
StatusSchema         // gitlab{ok, user?, hasToken}, jira{ok, hasToken}, ai{available}, secretKey:'ok'|'missing'|'invalid', git{branch, pending, behind}

// shared/src/api.ts
export interface Revisioned<T> { data: T; revision: string }            // revision = git blob sha of the file
export interface ApiError { code: ApiErrorCode; message: string; details?: unknown }   // message in Vietnamese
export type ApiErrorCode = 'NOT_FOUND'|'CONFLICT'|'VALIDATION'|'SECRET_KEY_MISSING'|'SECRET_KEY_INVALID'|'AUTH_FAILED'|'NO_SERVICE_AGREEMENT'|'UPSTREAM'|'AI_UNAVAILABLE'|'INTERNAL';
export interface Listed<T> { items: Revisioned<T>[]; invalid: { file: string; error: string }[] }
export interface ApiClient {   // implemented by app (Http + Fixture) and served by server
  status(): Promise<Status>;
  getProject(): Promise<Revisioned<Project>>;            saveProject(p: Project, baseRevision: string): Promise<Revisioned<Project>>;
  listEnvironments(): Promise<Listed<Environment>>;      saveEnvironment(e: Environment, baseRevision: string | null): Promise<Revisioned<Environment>>;
  listUsers(env: string): Promise<Listed<TestUser>>;     saveUser(env: string, u: TestUser, password: string | null, baseRevision: string | null): Promise<Revisioned<TestUser>>;
  previewUserImport(env: string, file: File | Blob): Promise<ImportPreview>;   commitUserImport(env: string, previewId: string): Promise<{ added: number }>;
  checkUser(env: string, username: string): Promise<UserHealth>;
  getRoles(): Promise<Revisioned<Roles>>;                saveRoles(r: Roles, baseRevision: string): Promise<Revisioned<Roles>>;
  listWorkflows(): Promise<Listed<Workflow>>;            getWorkflow(id: string): Promise<Revisioned<Workflow>>;   saveWorkflow(w: Workflow, baseRevision: string | null): Promise<Revisioned<Workflow>>;
  startLive(workflowId: string, env: string): Promise<{ sessionId: string }>;
  liveCommand(sessionId: string, cmd: LiveCommand): Promise<void>;
  liveEvents(sessionId: string): EventSource;            // SSE stream of LiveEvent
  getCleanup(workflowId: string, stepId: string): Promise<CleanupProposal>;   applyCleanup(workflowId: string, stepId: string, acceptedChangeIds: string[]): Promise<void>;
  listOpenApiSources(): Promise<OpenApiOverview>;        pullOpenApi(service?: string): Promise<PullResult>;   regenerateApiTests(service?: string): Promise<void>;
  analyzeTicket(key: string): Promise<TicketAnalysis>;   commentTicket(key: string, runId: string): Promise<void>;
  startRun(req: StartRunRequest): Promise<{ runId: string }>;   listRuns(): Promise<RunSummary[]>;   getRun(id: string): Promise<RunDetail>;
  runEvents(id: string): EventSource;                    cancelRun(id: string): Promise<void>;
  listTestCases(): Promise<Listed<TestCase>>;            saveTestCase(t: TestCase, baseRevision: string | null): Promise<Revisioned<TestCase>>;
  exportTestCasesUrl(format: 'xlsx' | 'md'): string;
  gitSync(): Promise<SyncResult>;                        getLocalConfig(): Promise<LocalConfig>;   saveLocalConfig(c: LocalConfig): Promise<LocalConfig>;
  setToken(service: 'gitlab' | 'jira', token: string): Promise<void>;  setSecretKey(key: string): Promise<void>;
}
export const ROUTES: Record<keyof Omit<ApiClient, 'liveEvents' | 'runEvents' | 'exportTestCasesUrl'>, { method: 'GET'|'POST'|'PUT'; path: string }>;
// e.g. listWorkflows → GET /api/workflows; saveWorkflow → PUT /api/workflows/:id (body {data, baseRevision}); 409 body = {code:'CONFLICT', details: Revisioned<T>}
// SSE paths: GET /api/live/:sessionId/events, GET /api/runs/:id/events. Export: GET /api/test-cases/export?format=xlsx|md

// shared/src/events.ts — discriminated unions on `type`
LiveCommand = {type:'switch', actor} | {type:'gotoStep', index} | {type:'record', on: boolean} | {type:'autoRunStep', index} | {type:'stop'}
LiveEvent   = {type:'switched', actor, username, context?} | {type:'action', stepIndex, t, act, locator, fragile: boolean, value?} | {type:'api', stepIndex, method, path, status} | {type:'route', stepIndex, path, remote?} | {type:'stepSaved', stepIndex, screenshot} | {type:'error', error: ApiError} | {type:'ended'}
RunEvent    = {type:'node', node: RunNode} | {type:'log', line} | {type:'status', status} | {type:'ended', summary: RunSummary}
// Also in api.ts: ImportPreview{previewId, rows[{row, username, role, result:'ok'|'duplicate'|'error', message?}]}, UserHealth{status:'ok'|'auth_failed'|'locked'|'no_sa'|'unchecked', message?, checkedAt},
// CleanupProposal{summary[], changes[{id, title, why, diff: {kind:'+'|'-'|' ', text}[]}], testIdSuggestions[{file, what}]},
// OpenApiOverview{services[{service, files, endpoints, changed}], endpoints: Record<service, Endpoint[]>}, Endpoint{method, path, tag, test:'yes'|'regenerate'|'new'|'needs-data', lastResult?, workflows[]},
// PullResult{service, commit, changes[{kind:'added'|'removed'|'changed', breaking, method, path, note}]}[],
// TicketAnalysis{ticket{key, summary, status, acceptance[]}, mrs[{iid, repo, title, state, files[]}], affected{remotes[], apis[], uncovered[]}, suggestions[{kind:'workflow'|'api', id, name, why, selected}], aiDrafts: TestCase[]},
// StartRunRequest{kind, workflowIds?, services?, ticket?, env, sessionMode?}, RunDetail{summary: RunSummary, tree: RunNode[]}, SyncResult{pulled, pushed, conflicts[{file}]}
```

`shared/src/fixtures.ts` exports `FIXTURES` with data matching every mockup screen (BPA project, envs dev/staging/uat, users maker01…rm01, roles, 6 workflows, runs RUN-1034…RUN-1042, endpoints, ticket BPA-1284, test cases TC-0001…0008), each value parsed by its schema at module load.

- [ ] **Step 1: Write failing tests** `shared/test/schemas.test.ts`: `WorkflowSchema` accepts the spec §4.1 example and rejects a step whose `actor` is not a key of `actors`; `EnvironmentSchema` rejects a non-URL issuer; `TestCaseSchema` rejects key `TC-1`; `stringifyStable(parse(x))` is byte-identical for the spec examples and orders keys as declared in the schema; every `FIXTURES` value parses.
- [ ] **Step 2: Run** `npm test -w shared` → FAIL (modules missing).
- [ ] **Step 3: Implement** schemas, `stringifyStable(value: unknown, keyOrder: string[][]): string` (uses `yaml` with `sortMapEntries` by the schema's key order), `ROUTES`, events, fixtures. Root `package.json` scripts: `dev` (server + `ng serve` with proxy), `build`, `test`, `lint`, `start`.
- [ ] **Step 4: Write `AGENTS.md`**: lane rules from this plan, the Lane U task list (U1–U7 below, copied with their acceptance tests), how to run the app against fixtures (`npm run dev -w app`), the contract-change procedure, "match `design/poc-mockups/screenshots/<Screen>.png`".
- [ ] **Step 5: Run** `npm test -w shared && npm run lint` → PASS. Commit `chore: scaffold workspaces and shared API contract`.

---

## Lane S (Claude Code)

### Task S1: FileStore with revisions

**Files:** Create `server/src/store/{store,file-store,paths}.ts`, `server/test/file-store.test.ts`

**Interfaces:**
- Consumes: schemas, `stringifyStable`, `Revisioned`, `Listed`.
- Produces: `interface Store { list<T>(kind: EntityKind, scope?: string): Promise<Listed<T>>; get<T>(kind, id, scope?): Promise<Revisioned<T>>; put<T>(kind, id, data: T, baseRevision: string | null, scope?): Promise<Revisioned<T>>; remove(kind, id, baseRevision, scope?): Promise<void> }`, `EntityKind = 'project'|'environment'|'user'|'roles'|'workflow'|'testCase'|'openapiSource'`, `class FileStore implements Store { constructor(rootDir: string) }`, `class StoreError extends Error { code: ApiErrorCode; details?: unknown }`.

- [ ] **Step 1: Failing tests** (temp dir per test): put then get round-trips and file content equals `stringifyStable`; `put` with stale `baseRevision` throws `CONFLICT` whose `details` is the current `Revisioned` (Review Focus 1); `put` with `baseRevision: null` on an existing file throws `CONFLICT`; `list` with one file containing invalid YAML and one failing schema returns the valid items plus two `invalid` entries (Review Focus 2); writes are atomic (temp file + rename; a thrown write leaves the old file intact).
- [ ] **Step 2: Run** `npm test -w server -- file-store` → FAIL.
- [ ] **Step 3: Implement.** Revision = `git hash-object` equivalent: sha1 of `blob <len>\0<content>` computed in Node. Paths per spec §4 (`users/<env>/<username>.yaml`).
- [ ] **Step 4: Run** → PASS. Commit `feat(server): yaml file store with optimistic revisions`.

### Task S2: Git sync

**Files:** Create `server/src/git/git-sync.ts`, `server/test/git-sync.test.ts`

**Interfaces:** Produces `class GitSync { constructor(repoDir: string); status(): Promise<{branch: string; pending: number; behind: number}>; commitPaths(paths: string[], message: string): Promise<void>; sync(): Promise<SyncResult>; startAutoPull(intervalMs: number): () => void }`.

- [ ] **Step 1: Failing tests** with two clones of a bare temp repo: commit in A, `sync()` in B pulls it; both edit the same file differently → B's `sync()` returns `conflicts: [{file}]` and aborts the rebase leaving B's working tree as before; auto-pull skips when there are uncommitted changes.
- [ ] **Step 2–4:** Run FAIL → implement with `simple-git` (`pull --rebase`, on conflict `rebase --abort`) → PASS. `FileStore.put` callers commit with message `data: update <kind> <id>`; author from local git config.
- [ ] **Step 5:** Commit `feat(server): git sync with conflict detection`.

### Task S3: Secrets and personal tokens

**Files:** Create `server/src/secrets/{secret-box,secrets-file,token-store}.ts`, tests.

**Interfaces:** Produces `encrypt(plain: string, key: Buffer): string` / `decrypt(box: string, key: Buffer): string` (format `v1:<iv b64>:<tag b64>:<ct b64>`), `class SecretsFile { constructor(path: string, keyB64: string | undefined); get(ref: string): Promise<string>; set(ref: string, plain: string): Promise<void>; check(): 'ok'|'missing'|'invalid' }`, `interface TokenStore { get(service: 'gitlab'|'jira'): Promise<string | null>; set(service, token): Promise<void> }` with `KeychainTokenStore` and `EnvTokenStore` (CI).

- [ ] **Step 1: Failing tests:** round-trip; tampered ciphertext throws; no key → `get` throws `SECRET_KEY_MISSING`; wrong key → `SECRET_KEY_INVALID` and the file is unchanged; `set` never writes the plaintext (grep the file) (Review Focus 3).
- [ ] **Step 2–4:** FAIL → implement (Node `crypto` aes-256-gcm, 12-byte IV) → PASS. Commit `feat(server): encrypted secrets and keychain tokens`.

### Task S4: GitLab and Jira clients

**Files:** Copy and adapt `~/Documents/vibe-code/task-pilot/src/sources/http.ts`, `gitlab/gitlabClient.ts`, `jira/jiraClient.ts`, `jira/adf.ts` into `server/src/integrations/`; tests `server/test/integrations/*.test.ts` with a stub `FetchLike`.

**Interfaces:** Produces `GitLabClient` additions: `listTree(project, ref, path?): Promise<{path, type}[]>`, `rawFile(project, ref, path): Promise<string>`, `findMergeRequestsByKey(key: string): Promise<MergeRequestRef[]>`, `mrChanges(project, iid): Promise<{oldPath, newPath}[]>`, `mrRefs(project, iid): Promise<{base: string; head: string}>`, `me()`. `JiraClient` additions: `getIssue(key): Promise<{key, summary, status, descriptionText, acceptance: string[]}>`, `addComment(key, bodyText: string): Promise<void>`, `myself()`.

- [ ] **Step 1: Failing tests:** `findMergeRequestsByKey('BPA-1284')` matches title, source branch or description case-insensitively; `listTree` follows `X-Next-Page`; 401 maps to `AUTH_FAILED`; Jira Server uses `Authorization: Bearer`, Cloud uses Basic; acceptance criteria are extracted from a description section titled "Acceptance criteria" (numbered lines).
- [ ] **Step 2–4:** FAIL → port (keep task-pilot error mapping, drop VS Code-specific parts) → PASS. Commit `feat(server): gitlab and jira clients ported from task-pilot`.

### Task S5: HTTP server and CRUD routes

**Files:** Create `server/src/main.ts`, `server/src/app.ts`, `server/src/routes/{status,project,environments,users,roles,workflows,test-cases,settings,git}.ts`, `server/src/sse.ts`, `server/src/users/import.ts`, tests with `app.inject`.

**Interfaces:** Consumes S1–S4. Produces every `ROUTES` entry except live, cleanup, openapi, tickets, runs (those come in S6–S11), and `createApp(deps: AppDeps): FastifyInstance` where `AppDeps = { store, git, secrets, tokens, gitlab, jira, local }` so tests inject fakes. `sse(reply, source: AsyncIterable<unknown>)` helper.

- [ ] **Step 1: Failing tests:** PUT workflow with stale revision → 409 body `{code:'CONFLICT', details}`; a saved user's `password` lands only in `secrets.enc.yaml` and GET users never returns it; `previewUserImport` on a CSV with a duplicate, a username with a space and an unknown role returns the three results shown in mockup TestUsers/Import; server refuses connections not from 127.0.0.1; `GET /` serves `index.html` when `app/dist` exists.
- [ ] **Step 2–4:** FAIL → implement (CSV via a small parser, XLSX via `exceljs`) → PASS. Commit `feat(server): rest api for project data`.

### Task S6: Session engine (Keycloak + Service Agreement)

**Files:** Create `server/src/session/{keycloak,service-agreement,apply-session,session-manager}.ts`; test harness `server/test/session/fake-bpa.ts` (one HTTP server acting as Keycloak token endpoint + `users/me`, `service-agreements`, `user-context` + a page whose script stores tokens like BPA and shows the logged-in username); tests.

**Interfaces:**
- Produces `loginAs(env: Environment, user: TestUser, password: string, context: string | undefined): Promise<Session>`, `Session = { username, origin, accessToken, refreshToken, expiresAt, refreshExpiresAt, contextId, contextName }`, `refresh(env, s: Session): Promise<Session>`, `applyIsolated(context: BrowserContext, s: Session): Promise<void>`, `applySameWindow(page: Page, s: Session, landing: string | 'stay'): Promise<void>`, `class SessionManager { constructor(env, users: (actor) => {user, password, context?}); switchTo(actor: string, target: Page | BrowserContext, mode: 'isolated'|'same-window'): Promise<Session> }`.
- **[Blocked on spec §15.1]** exact storage keys, cookie names and SA API paths: put them in `server/src/session/bpa-profile.ts` as constants (`TOKEN_KEYS`, `CONTEXT_KEYS`, `SYNC_FLAGS = { got_session_data_st: 'synced', checked_terminate_session: 'true' }`, `SA_PATHS`). Use placeholders matching the fake until the extension source arrives; only that file changes then.

- [ ] **Step 1: Failing tests** against `fake-bpa`: `loginAs` picks the SA whose name contains `context` and throws `NO_SERVICE_AGREEMENT` (no fallback to the first SA) when none matches; `applySameWindow` then reload shows the new username and the old user's tokens are gone from both storages; `applyIsolated` does not overwrite a token the page already rotated; switching maker → checker → maker after maker's access token expired calls refresh, and when refresh returns 400 (rotated) falls back to `loginAs` (Review Focus 4); redirect mode fills the Keycloak form once and stops on wrong password.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(server): keycloak session engine with same-window and isolated modes`.

### Task S7: Playwright project and workflow runner spec

**Files:** Create `tests/package.json`, `tests/playwright.config.ts`, `tests/fixtures/{testlab,session,schema}.ts`, `tests/steps/index.ts`, `tests/workflows.spec.ts`, `tests/self-test/*.spec.ts` (runs against `fake-bpa`).

**Interfaces:**
- Consumes: `SessionManager` (import from `server/src/session`), schemas.
- Produces: fixture `ctx` = `{ switchTo(actor): Promise<Page>; shared: Record<string, unknown>; with: Record<string, unknown>; waitForApi(spec: string): Promise<APIResponse | Response> }`; `expectSchema(res, schemaName: string, service?: string)`; step registry `defineSteps(area: string, steps: Record<string, (page: Page, ctx: StepCtx) => Promise<void>>)`; `workflows.spec.ts` creates one test per `data/workflows/*.yaml` with `status: ready` (or the ids in env `TESTLAB_WORKFLOWS`), one `test.step` per step, tagged `@workflow:<id>`, and annotates each switch as a step named `→ <username>`.
- Config reads `TESTLAB_ENV`, `TESTLAB_RUN_DIR` (outputDir, reporter paths), `TESTLAB_SESSION_MODE`; `video: 'on'`, `trace: 'on'`, `screenshot: 'only-on-failure'`.

- [ ] **Step 1: Failing self-test** `tests/self-test/workflow.spec.ts` with a 3-step workflow YAML against `fake-bpa`: step 2 runs as checker, `shared.orderId` from step 1 is visible in step 2, a missing step function fails with `Step payment.xyz is not registered`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`npx playwright test -c tests tests/self-test`). Commit `feat(tests): playwright workflow runner with actor switching`.

### Task S8: Run queue and results

**Files:** Create `server/src/runner/{queue,run-store,playwright-job,reporter}.ts`, `tests/reporters/testlab-reporter.ts`, `server/src/routes/runs.ts`, tests.

**Interfaces:** Produces `class RunQueue { enqueue(req: StartRunRequest, by: string): RunSummary; cancel(id): void; events(id): AsyncIterable<RunEvent> }`, `RunStore` (`.testlab/runs/<id>/run.json`, `tree.json`, artifacts), ids `RUN-<4+ digits>` incrementing, routes `startRun`, `listRuns`, `getRun`, `runEvents`, `cancelRun`, artifacts under `GET /api/runs/:id/artifacts/*` (path-traversal safe). Reporter sends `RunEvent`s over the child's IPC channel.

- [ ] **Step 1: Failing tests** with a stub job command: success → `passed` with counts; child exits 1 mid-run → `failed`, partial tree kept, next queued run starts; child exceeding `timeoutMs` is killed → `failed` with message "Quá thời gian"; `cancel` → `cancelled` (Review Focus 5); artifact route rejects `../`; runs older than `keepRunsDays` are pruned on startup.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(server): run queue with live events`.

### Task S9: OpenAPI pull, diff and smoke test generation

**Files:** Create `server/src/openapi/{pull,diff,generate,overview}.ts`, `server/src/routes/openapi.ts`, generated output `tests/api/<service>.spec.ts`, `data/openapi/fixtures.yaml` (empty template), tests with a sample spec in `server/test/fixtures/payment.yaml`.

**Interfaces:** Produces `pullSpecs(source: OpenApiSource, gitlab): Promise<PullResult>` (keeps only files with top-level `openapi:`/`swagger:`), `diffSpecs(oldDoc, newDoc): PullResult['changes']` (breaking = removed endpoint, new required request field, removed response field, changed type), `generateSmoke(service: string, doc, opts: {allowMutationsEnvVar: 'TESTLAB_ALLOW_MUTATIONS'}): string`, routes `listOpenApiSources`, `pullOpenApi`, `regenerateApiTests`.

- [ ] **Step 1: Failing tests:** diff of the sample before/after reports `approvalNote` as breaking on `PUT /payment-orders/{id}/approve`; generated spec contains, per operation, a 401 test without token, a status+schema test with token, a 400 test when a required body field is missing; operations with path params and no entry in `fixtures.yaml` are generated as `test.skip` with reason "cần dữ liệu"; non-GET tests are wrapped in a skip unless `TESTLAB_ALLOW_MUTATIONS=1`; generated file compiles (`tsc --noEmit`).
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(server): openapi pull, diff and smoke generation`.

### Task S10: Live session and recorder

**Files:** Create `server/src/live/{live-session,recorder-script,locator,network}.ts`, `server/src/routes/live.ts`, tests against `fake-bpa`.

**Interfaces:** Produces routes `startLive`, `liveCommand`, `liveEvents`; `generateLocator(el: ElementInfo): { code: string; fragile: boolean }` with priority `data-testid` → role+name → label → placeholder → `formcontrolname` → text → CSS (fragile); drafts saved to `.testlab/drafts/<workflowId>/<stepId>.ts` plus `captured` merged into the workflow YAML on `stop`.

- [ ] **Step 0: Spike (time-box 2 h).** Record the fake page and one real BPA screen with (a) the injected recorder and (b) Playwright's internal recorder. Write the result and the choice in `docs/superpowers/notes/recorder-spike.md`. Continue with the chosen one.
- [ ] **Step 1: Failing tests:** `generateLocator` cases for each priority level and a CSS fallback marked fragile; a recorded session on the fake page yields `switched`, `action`, `api`, `route` events in order; `stop` writes drafts and `captured.apis` normalised to OpenAPI paths (`/payment-orders/58213` → `/payment-orders/{id}`).
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(server): live session with recorder and network capture`.

### Task S11: AI cleanup, test case wording, ticket analysis, CLI and CI

**Files:** Create `server/src/ai/{claude,cleanup,wording}.ts`, `server/src/tickets/{analyze,impact,comment}.ts`, `server/src/testcases/{from-workflow,export}.ts`, `server/src/routes/{ai,tickets}.ts`, `server/src/cli.ts` (bin `testlab`), `.gitlab-ci.yml`, tests with a stub `claude` executable on `PATH`.

**Interfaces:** Produces `runClaude(prompt: string, opts: {cwd?: string; timeoutMs: number}): Promise<unknown>` (spawns `claude -p --output-format json`, throws `AI_UNAVAILABLE` if missing), `proposeCleanup(...) : Promise<CleanupProposal>` and `applyCleanup` (moves accepted code into `tests/steps/<area>.ts`), `analyzeTicket(key): Promise<TicketAnalysis>` (MRs → changed files → `nx show projects --affected --base --head` in `frontendPath`, falling back to `apps/<remote>/` prefixes; OpenAPI diff → endpoints; match against workflow `captured`), `commentTicket`, `testCasesFromWorkflow(w): TestCase`, `exportXlsx(cases): Buffer`, `exportMarkdown(cases): string`. CLI: `testlab run api --env <env> [--service <s>] [--jira <KEY>]` exits non-zero on failures and writes JUnit to `.testlab/runs/<id>/junit.xml`.

- [ ] **Step 1: Failing tests:** cleanup with stub claude output yields `changes` with stable ids; `applyCleanup` with a subset writes only those changes; a malformed claude response → `AI_UNAVAILABLE` with message, nothing written; `analyzeTicket` on fixture MR files `apps/approval-mfe/...` selects workflows whose `captured.remotes` include `approval-mfe` and lists the reason; ticket with no MR → suggestions empty, `affected.uncovered` explains; export xlsx has one sheet per workflow; CLI exit code is 1 when a test fails.
- [ ] **Step 2–4:** FAIL → implement → PASS. `.gitlab-ci.yml` job `api-smoke` (`rules: if $CI_PIPELINE_SOURCE == "trigger"`), image `mcr.microsoft.com/playwright:v<installed version>-noble`, artifacts `.testlab/runs/**` 14 days.
- [ ] **Step 5:** Commit `feat: ai cleanup, ticket analysis, test case export and ci job`.

---

## Lane U (Antigravity)

Every Lane U task: build against `FixtureApiClient` (data from `@tg/shared` `FIXTURES`), match the mockup screenshot named in the task, use only tokens from `app/src/styles/tokens.css`, Vietnamese copy from the mockup, and draw loading / empty / error / ready for each data region (mockup `States`). Component tests use the Angular CLI default runner plus `@testing-library/angular`.

### Task U1: App scaffold, shell, API client

**Files:** Create `app/` with `ng new app --standalone --routing --style=css --skip-git --ssr=false`, `app/src/styles/tokens.css`, `app/src/app/shell/{sidebar,topbar,shell}.ts`, `app/src/app/api/{api-client.token,http-api-client,fixture-api-client}.ts`, `app/proxy.conf.json` (`/api` → `http://127.0.0.1:4321`).

**Interfaces:** Consumes `ApiClient`, `ROUTES`, `FIXTURES` from `@tg/shared`. Produces `API_CLIENT` InjectionToken; `provideApi(mode: 'http' | 'fixture')` chosen by `environment.api`; routes: `/setup`, `/` (Tổng quan), `/workflows`, `/workflows/:id`, `/workflows/:id/live`, `/workflows/:id/review`, `/tickets`, `/api-specs`, `/runs`, `/runs/:id`, `/test-cases`, `/users`, `/settings`, `**` → not found. `HttpApiClient` maps 409 to `ConflictError<T>` carrying `details`.

- [ ] **Step 1: Failing tests:** sidebar renders the 8 items in mockup order with Vietnamese labels and marks the active one with `aria-current="page"`; topbar shows "N thay đổi chưa đồng bộ" from `status().git.pending` and "Đã đồng bộ với GitLab" when 0; `HttpApiClient.saveWorkflow` on a 409 response rejects with `ConflictError` holding the server's revision.
- [ ] **Step 2–4:** FAIL → implement (match `screenshots/Main.png` shell) → PASS. Commit `feat(app): shell, routing and api client`.

### Task U2: Khởi tạo and Cài đặt

**Files:** `app/src/app/features/setup/*`, `app/src/app/features/settings/*`. **Mockups:** `Setup.png`, `Settings.png`.
- [ ] **Step 1: Failing tests:** setup stepper moves through the 4 steps, "Tiếp tục" disabled until the step's check passes; tokens are sent via `setToken` and the input is cleared afterwards, never re-displayed; settings toggling "Cho phép POST, PUT, DELETE" saves the environment with `allowMutations`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(app): setup and settings`.

### Task U3: Test users và roles

**Files:** `app/src/app/features/users/*`. **Mockup:** `TestUsers.png` (3 tabs).
- [ ] **Step 1: Failing tests:** password column always shows `••••••`; import tab shows preview rows with ok/duplicate/error pills and the commit button says "Thêm N user hợp lệ" with N = ok rows; roles matrix highlights a cell whose user health is not ok; "Kiểm tra đăng nhập tất cả" updates each row from `checkUser`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(app): test users and roles`.

### Task U4: Workflows list and detail

**Files:** `app/src/app/features/workflows/{list,detail,lane}/*`. **Mockups:** `Workflows.png`, `WorkflowDetail.png`.
- [ ] **Step 1: Failing tests:** filter chips Tất cả / Ready / Draft with counts; the actor lane grid puts each step in its actor's row; saving after a `ConflictError` opens the conflict panel from mockup `States` ("… vừa sửa workflow này") with both versions.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(app): workflows list and detail`.

### Task U5: Live session and Duyệt code AI

**Files:** `app/src/app/features/live/*`, `app/src/app/features/review/*`. **Mockups:** `LiveSession.png`, `AiReview.png`.
- [ ] **Step 1: Failing tests:** live page renders `action` events in order and styles `fragile` locators with the warn tokens; clicking a step sends `{type:'gotoStep'}` then the switch button sends `{type:'switch'}`; SSE disconnect shows an inline error with "Kết nối lại"; review page's approve button label counts the checked changes and calls `applyCleanup` with exactly those ids; `AI_UNAVAILABLE` shows the "Chưa tìm thấy claude CLI" state.
- [ ] **Step 2–4:** FAIL → implement (fixture client emits a scripted event stream) → PASS. Commit `feat(app): live session and ai review`.

### Task U6: API specs and Test theo ticket

**Files:** `app/src/app/features/api-specs/*`, `app/src/app/features/tickets/*`. **Mockups:** `ApiSpecs.png`, `TicketTesting.png`.
- [ ] **Step 1: Failing tests:** breaking changes render in the warn banner; method colours follow the mockup; ticket suggestions start with `selected` from the analysis and the run button counts selected items; AI drafts section uses the `--ai` tokens and needs "Duyệt và thêm vào Test cases" to save.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(app): api specs and ticket testing`.

### Task U7: Lần chạy, Chi tiết lần chạy, Test cases, Tổng quan

**Files:** `app/src/app/features/{runs,run-detail,test-cases,overview}/*`. **Mockups:** `Runs.png`, `RunDetail.png`, `TestCases.png`, `Main.png`.
- [ ] **Step 1: Failing tests:** run tree shows text status pills (not colour only) and indents children; tabs Lỗi / Ảnh và video / Trace / API trong bước switch content; a running run updates live from `runEvents`; test cases export buttons link to `exportTestCasesUrl('xlsx'|'md')`; overview "Cần xử lý" derives items from status, users health, workflows in draft and OpenAPI changes (no hard-coded items).
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(app): runs, test cases and overview`.

---

## Integration (Claude Code, after S1–S11 and U1–U7)

### Task I1: Wire app to server and demo script

**Files:** Modify `app/src/environments/*` (api: 'http'), `server/src/app.ts` (static), create `docs/demo.md`, `tests/e2e-testlab/*.spec.ts` (Playwright against TestLab itself with `fake-bpa`).

- [ ] **Step 1: Failing e2e:** open `/setup`, finish with fake tokens and key; record a 2-step workflow on `fake-bpa`, approve a stub AI cleanup, run it, see the run as `passed` with a video; edit the same workflow from a second browser context → conflict panel.
- [ ] **Step 2–4:** FAIL → fix integration gaps → PASS. `npm run build && npm start` serves the app on `http://127.0.0.1:4321`.
- [ ] **Step 5:** `docs/demo.md`: install, `TESTLAB_KEY`, VPN note, the 7 demo steps from spec §14. Commit `feat: integrate app and server, demo guide`.

## Order and parallelism

```
Task 0 (Claude) ──┬── S1 → S2 → S3 → S4 → S5 ─┬─ S8 → S9 ─┐
                  │             S6 → S7 ───────┤           ├─ S10 → S11 ─┐
                  │                            └───────────┘             ├── I1
                  └── U1 → U2 → U3 → U4 → U5 → U6 → U7 (Antigravity) ────┘
```
Lane U never waits on Lane S: it runs on fixtures until I1.
