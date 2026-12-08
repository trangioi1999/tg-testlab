import type { LiveCommand } from './events.js';
import type { Environment } from './schemas/environment.js';
import type { LocalConfig, Status } from './schemas/local.js';
import type { Endpoint, SpecChange } from './schemas/openapi.js';
import type { Project } from './schemas/project.js';
import type { RunNode, RunSummary, SessionMode } from './schemas/run.js';
import type { TestCase } from './schemas/test-case.js';
import type { Roles, TestUser, UserHealth } from './schemas/user.js';
import type { Workflow } from './schemas/workflow.js';

/** Every stored entity travels with its revision (git blob sha of its file). Send it back as baseRevision when saving. */
export interface Revisioned<T> { data: T; revision: string }

/** A list never fails because one file is broken: broken files are reported in `invalid`. */
export interface Listed<T> { items: Revisioned<T>[]; invalid: { file: string; error: string }[] }

/** Body of PUT requests that save an entity. baseRevision null = create; 409 CONFLICT if the file exists. */
export interface SaveBody<T> { data: T; baseRevision: string | null }

export interface ImportPreview {
  previewId: string;
  rows: { row: number; username: string; role: string; result: 'ok' | 'duplicate' | 'error'; message?: string }[];
}

export interface CleanupChange { id: string; title: string; why: string; diff: { kind: '+' | '-' | ' '; text: string }[] }
export interface CleanupProposal {
  workflowId: string;
  stepId: string;
  summary: string[];
  changes: CleanupChange[];
  testIdSuggestions: { file: string; what: string }[];
}

export interface OpenApiOverview {
  services: { service: string; files: number; endpoints: number; changed: number; pulledCommit?: string; pulledAt?: string }[];
  endpoints: Record<string, Endpoint[]>;
}
export interface PullResult { service: string; commit: string; changes: SpecChange[] }

export interface TicketAnalysis {
  ticket: { key: string; summary: string; status: string; acceptance: string[] };
  mrs: { iid: number; repo: string; title: string; state: 'opened' | 'merged' | 'closed'; files: string[] }[];
  affected: { remotes: string[]; apis: string[]; uncovered: string[] };
  suggestions: { kind: 'workflow' | 'api'; id: string; name: string; why: string; selected: boolean }[];
  aiDrafts: TestCase[];
}

export interface StartRunRequest {
  kind: 'workflow' | 'api' | 'ticket';
  env: string;
  workflowIds?: string[];
  services?: string[];
  ticket?: string;
  sessionMode?: SessionMode;
}
export interface RunDetail { summary: RunSummary; tree: RunNode[] }
export interface SyncResult { pulled: number; pushed: number; conflicts: { file: string }[] }

/**
 * The whole contract between app and server.
 * The app implements it twice (HttpApiClient, FixtureApiClient); the server serves it at ROUTES.
 * Promises reject with ApiError (or, in the app, ConflictError for 409).
 */
export interface ApiClient {
  status(): Promise<Status>;

  getProject(): Promise<Revisioned<Project>>;
  saveProject(p: Project, baseRevision: string): Promise<Revisioned<Project>>;
  listEnvironments(): Promise<Listed<Environment>>;
  saveEnvironment(e: Environment, baseRevision: string | null): Promise<Revisioned<Environment>>;

  listUsers(env: string): Promise<Listed<TestUser>>;
  /** password: plaintext to store encrypted, or null to keep the current one. Never returned by any endpoint. */
  saveUser(env: string, u: TestUser, password: string | null, baseRevision: string | null): Promise<Revisioned<TestUser>>;
  previewUserImport(env: string, file: Blob): Promise<ImportPreview>;
  commitUserImport(env: string, previewId: string): Promise<{ added: number }>;
  checkUser(env: string, username: string): Promise<UserHealth>;
  getRoles(): Promise<Revisioned<Roles>>;
  saveRoles(r: Roles, baseRevision: string): Promise<Revisioned<Roles>>;

  listWorkflows(): Promise<Listed<Workflow>>;
  getWorkflow(id: string): Promise<Revisioned<Workflow>>;
  saveWorkflow(w: Workflow, baseRevision: string | null): Promise<Revisioned<Workflow>>;

  startLive(workflowId: string, env: string): Promise<{ sessionId: string }>;
  liveCommand(sessionId: string, cmd: LiveCommand): Promise<void>;
  /** SSE; each message's data is a JSON LiveEvent. */
  liveEvents(sessionId: string): EventSource;
  getCleanup(workflowId: string, stepId: string): Promise<CleanupProposal>;
  applyCleanup(workflowId: string, stepId: string, acceptedChangeIds: string[]): Promise<void>;

  listOpenApiSources(): Promise<OpenApiOverview>;
  pullOpenApi(service?: string): Promise<PullResult[]>;
  regenerateApiTests(service?: string): Promise<void>;

  analyzeTicket(key: string): Promise<TicketAnalysis>;
  commentTicket(key: string, runId: string): Promise<void>;

  startRun(req: StartRunRequest): Promise<{ runId: string }>;
  listRuns(): Promise<RunSummary[]>;
  getRun(id: string): Promise<RunDetail>;
  /** SSE; each message's data is a JSON RunEvent. */
  runEvents(id: string): EventSource;
  cancelRun(id: string): Promise<void>;

  listTestCases(): Promise<Listed<TestCase>>;
  saveTestCase(t: TestCase, baseRevision: string | null): Promise<Revisioned<TestCase>>;
  exportTestCasesUrl(format: 'xlsx' | 'md'): string;

  gitSync(): Promise<SyncResult>;
  getLocalConfig(): Promise<LocalConfig>;
  saveLocalConfig(c: LocalConfig): Promise<LocalConfig>;
  setToken(service: 'gitlab' | 'jira', token: string): Promise<void>;
  setSecretKey(key: string): Promise<void>;
}

export type HttpVerb = 'GET' | 'POST' | 'PUT';
export type RoutedMethod = Exclude<keyof ApiClient, 'liveEvents' | 'runEvents' | 'exportTestCasesUrl'>;

/**
 * HTTP mapping of ApiClient. `:name` segments are path params (URL-encoded).
 * Body rules: PUT save* → SaveBody<T>; saveUser → SaveBody<TestUser> & { password: string | null };
 * previewUserImport → multipart field "file"; other POSTs → JSON of the remaining arguments by name.
 * Optional `service` → query ?service=.
 */
export const ROUTES: Record<RoutedMethod, { method: HttpVerb; path: string }> = {
  status: { method: 'GET', path: '/api/status' },
  getProject: { method: 'GET', path: '/api/project' },
  saveProject: { method: 'PUT', path: '/api/project' },
  listEnvironments: { method: 'GET', path: '/api/environments' },
  saveEnvironment: { method: 'PUT', path: '/api/environments/:id' },
  listUsers: { method: 'GET', path: '/api/environments/:env/users' },
  saveUser: { method: 'PUT', path: '/api/environments/:env/users/:username' },
  previewUserImport: { method: 'POST', path: '/api/environments/:env/users/import' },
  commitUserImport: { method: 'POST', path: '/api/environments/:env/users/import/:previewId' },
  checkUser: { method: 'POST', path: '/api/environments/:env/users/:username/check' },
  getRoles: { method: 'GET', path: '/api/roles' },
  saveRoles: { method: 'PUT', path: '/api/roles' },
  listWorkflows: { method: 'GET', path: '/api/workflows' },
  getWorkflow: { method: 'GET', path: '/api/workflows/:id' },
  saveWorkflow: { method: 'PUT', path: '/api/workflows/:id' },
  startLive: { method: 'POST', path: '/api/live' },
  liveCommand: { method: 'POST', path: '/api/live/:sessionId/commands' },
  getCleanup: { method: 'GET', path: '/api/workflows/:workflowId/steps/:stepId/cleanup' },
  applyCleanup: { method: 'POST', path: '/api/workflows/:workflowId/steps/:stepId/cleanup' },
  listOpenApiSources: { method: 'GET', path: '/api/openapi' },
  pullOpenApi: { method: 'POST', path: '/api/openapi/pull' },
  regenerateApiTests: { method: 'POST', path: '/api/openapi/generate' },
  analyzeTicket: { method: 'GET', path: '/api/tickets/:key' },
  commentTicket: { method: 'POST', path: '/api/tickets/:key/comment' },
  startRun: { method: 'POST', path: '/api/runs' },
  listRuns: { method: 'GET', path: '/api/runs' },
  getRun: { method: 'GET', path: '/api/runs/:id' },
  cancelRun: { method: 'POST', path: '/api/runs/:id/cancel' },
  listTestCases: { method: 'GET', path: '/api/test-cases' },
  saveTestCase: { method: 'PUT', path: '/api/test-cases/:key' },
  gitSync: { method: 'POST', path: '/api/git/sync' },
  getLocalConfig: { method: 'GET', path: '/api/local-config' },
  saveLocalConfig: { method: 'PUT', path: '/api/local-config' },
  setToken: { method: 'PUT', path: '/api/tokens/:service' },
  setSecretKey: { method: 'PUT', path: '/api/secret-key' },
};

export const SSE_PATHS = {
  live: (sessionId: string) => `/api/live/${encodeURIComponent(sessionId)}/events`,
  run: (id: string) => `/api/runs/${encodeURIComponent(id)}/events`,
} as const;

export const exportTestCasesPath = (format: 'xlsx' | 'md') => `/api/test-cases/export?format=${format}`;
export const runArtifactPath = (runId: string, file: string) => `/api/runs/${encodeURIComponent(runId)}/artifacts/${file}`;
