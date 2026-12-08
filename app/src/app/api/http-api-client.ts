import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  exportTestCasesPath,
  isApiError,
  ROUTES,
  SSE_PATHS,
  type ApiClient,
  type CleanupProposal,
  type Environment,
  type ImportPreview,
  type Listed,
  type LiveCommand,
  type LocalConfig,
  type OpenApiOverview,
  type Project,
  type PullResult,
  type Revisioned,
  type Roles,
  type RunDetail,
  type RunSummary,
  type StartRunRequest,
  type Status,
  type SyncResult,
  type TestCase,
  type TestUser,
  type TicketAnalysis,
  type UserHealth,
  type Workflow,
} from '@tg/shared';
import { ApiClientError, ConflictError } from './api-client.token';

function buildPath(template: string, params: Record<string, string> = {}): string {
  return template.replace(/:([a-zA-Z0-9_]+)/g, (_, key: string) => {
    const val = params[key];
    return val !== undefined ? encodeURIComponent(val) : '';
  });
}

@Injectable({ providedIn: 'root' })
export class HttpApiClient implements ApiClient {
  private readonly http = inject(HttpClient);

  private async request<T>(
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    body?: unknown,
  ): Promise<T> {
    try {
      const obs =
        method === 'GET'
          ? this.http.get<T>(url)
          : method === 'POST'
            ? this.http.post<T>(url, body ?? {})
            : this.http.put<T>(url, body ?? {});
      return await firstValueFrom(obs);
    } catch (err: unknown) {
      if (err instanceof HttpErrorResponse) {
        const payload: unknown = err.error;
        if (err.status === 409 && isApiError(payload) && payload.details && typeof payload.details === 'object') {
          throw new ConflictError(payload.message, payload.details as Revisioned<unknown>);
        }
        if (isApiError(payload)) {
          throw new ApiClientError(payload);
        }
        throw new ApiClientError({
          code: 'INTERNAL',
          message: err.message || 'Không kết nối được tới máy chủ cục bộ',
        });
      }
      throw err;
    }
  }

  status(): Promise<Status> {
    return this.request<Status>(ROUTES.status.method, ROUTES.status.path);
  }

  getProject(): Promise<Revisioned<Project>> {
    return this.request<Revisioned<Project>>(ROUTES.getProject.method, ROUTES.getProject.path);
  }

  saveProject(p: Project, baseRevision: string): Promise<Revisioned<Project>> {
    return this.request<Revisioned<Project>>(ROUTES.saveProject.method, ROUTES.saveProject.path, {
      data: p,
      baseRevision,
    });
  }

  listEnvironments(): Promise<Listed<Environment>> {
    return this.request<Listed<Environment>>(ROUTES.listEnvironments.method, ROUTES.listEnvironments.path);
  }

  saveEnvironment(e: Environment, baseRevision: string | null): Promise<Revisioned<Environment>> {
    return this.request<Revisioned<Environment>>(
      ROUTES.saveEnvironment.method,
      buildPath(ROUTES.saveEnvironment.path, { id: e.id }),
      { data: e, baseRevision },
    );
  }

  listUsers(env: string): Promise<Listed<TestUser>> {
    return this.request<Listed<TestUser>>(
      ROUTES.listUsers.method,
      buildPath(ROUTES.listUsers.path, { env }),
    );
  }

  saveUser(
    env: string,
    u: TestUser,
    password: string | null,
    baseRevision: string | null,
  ): Promise<Revisioned<TestUser>> {
    return this.request<Revisioned<TestUser>>(
      ROUTES.saveUser.method,
      buildPath(ROUTES.saveUser.path, { env, username: u.username }),
      { data: u, password, baseRevision },
    );
  }

  previewUserImport(env: string, file: Blob): Promise<ImportPreview> {
    const form = new FormData();
    form.append('file', file);
    return this.request<ImportPreview>(
      ROUTES.previewUserImport.method,
      buildPath(ROUTES.previewUserImport.path, { env }),
      form,
    );
  }

  commitUserImport(env: string, previewId: string): Promise<{ added: number }> {
    return this.request<{ added: number }>(
      ROUTES.commitUserImport.method,
      buildPath(ROUTES.commitUserImport.path, { env, previewId }),
    );
  }

  checkUser(env: string, username: string): Promise<UserHealth> {
    return this.request<UserHealth>(
      ROUTES.checkUser.method,
      buildPath(ROUTES.checkUser.path, { env, username }),
    );
  }

  getRoles(): Promise<Revisioned<Roles>> {
    return this.request<Revisioned<Roles>>(ROUTES.getRoles.method, ROUTES.getRoles.path);
  }

  saveRoles(r: Roles, baseRevision: string): Promise<Revisioned<Roles>> {
    return this.request<Revisioned<Roles>>(ROUTES.saveRoles.method, ROUTES.saveRoles.path, {
      data: r,
      baseRevision,
    });
  }

  listWorkflows(): Promise<Listed<Workflow>> {
    return this.request<Listed<Workflow>>(ROUTES.listWorkflows.method, ROUTES.listWorkflows.path);
  }

  getWorkflow(id: string): Promise<Revisioned<Workflow>> {
    return this.request<Revisioned<Workflow>>(
      ROUTES.getWorkflow.method,
      buildPath(ROUTES.getWorkflow.path, { id }),
    );
  }

  saveWorkflow(w: Workflow, baseRevision: string | null): Promise<Revisioned<Workflow>> {
    return this.request<Revisioned<Workflow>>(
      ROUTES.saveWorkflow.method,
      buildPath(ROUTES.saveWorkflow.path, { id: w.id }),
      { data: w, baseRevision },
    );
  }

  startLive(workflowId: string, env: string): Promise<{ sessionId: string }> {
    return this.request<{ sessionId: string }>(ROUTES.startLive.method, ROUTES.startLive.path, {
      workflowId,
      env,
    });
  }

  liveCommand(sessionId: string, cmd: LiveCommand): Promise<void> {
    return this.request<void>(
      ROUTES.liveCommand.method,
      buildPath(ROUTES.liveCommand.path, { sessionId }),
      cmd,
    );
  }

  liveEvents(sessionId: string): EventSource {
    return new EventSource(SSE_PATHS.live(sessionId));
  }

  getCleanup(workflowId: string, stepId: string): Promise<CleanupProposal> {
    return this.request<CleanupProposal>(
      ROUTES.getCleanup.method,
      buildPath(ROUTES.getCleanup.path, { workflowId, stepId }),
    );
  }

  applyCleanup(workflowId: string, stepId: string, acceptedChangeIds: string[]): Promise<void> {
    return this.request<void>(
      ROUTES.applyCleanup.method,
      buildPath(ROUTES.applyCleanup.path, { workflowId, stepId }),
      { acceptedChangeIds },
    );
  }

  listOpenApiSources(): Promise<OpenApiOverview> {
    return this.request<OpenApiOverview>(
      ROUTES.listOpenApiSources.method,
      ROUTES.listOpenApiSources.path,
    );
  }

  pullOpenApi(service?: string): Promise<PullResult[]> {
    const query = service ? `?service=${encodeURIComponent(service)}` : '';
    return this.request<PullResult[]>(ROUTES.pullOpenApi.method, `${ROUTES.pullOpenApi.path}${query}`);
  }

  regenerateApiTests(service?: string): Promise<void> {
    const query = service ? `?service=${encodeURIComponent(service)}` : '';
    return this.request<void>(
      ROUTES.regenerateApiTests.method,
      `${ROUTES.regenerateApiTests.path}${query}`,
    );
  }

  analyzeTicket(key: string): Promise<TicketAnalysis> {
    return this.request<TicketAnalysis>(
      ROUTES.analyzeTicket.method,
      buildPath(ROUTES.analyzeTicket.path, { key }),
    );
  }

  commentTicket(key: string, runId: string): Promise<void> {
    return this.request<void>(
      ROUTES.commentTicket.method,
      buildPath(ROUTES.commentTicket.path, { key }),
      { runId },
    );
  }

  startRun(req: StartRunRequest): Promise<{ runId: string }> {
    return this.request<{ runId: string }>(ROUTES.startRun.method, ROUTES.startRun.path, req);
  }

  listRuns(): Promise<RunSummary[]> {
    return this.request<RunSummary[]>(ROUTES.listRuns.method, ROUTES.listRuns.path);
  }

  getRun(id: string): Promise<RunDetail> {
    return this.request<RunDetail>(ROUTES.getRun.method, buildPath(ROUTES.getRun.path, { id }));
  }

  runEvents(id: string): EventSource {
    return new EventSource(SSE_PATHS.run(id));
  }

  cancelRun(id: string): Promise<void> {
    return this.request<void>(ROUTES.cancelRun.method, buildPath(ROUTES.cancelRun.path, { id }));
  }

  listTestCases(): Promise<Listed<TestCase>> {
    return this.request<Listed<TestCase>>(ROUTES.listTestCases.method, ROUTES.listTestCases.path);
  }

  saveTestCase(t: TestCase, baseRevision: string | null): Promise<Revisioned<TestCase>> {
    return this.request<Revisioned<TestCase>>(
      ROUTES.saveTestCase.method,
      buildPath(ROUTES.saveTestCase.path, { key: t.key }),
      { data: t, baseRevision },
    );
  }

  exportTestCasesUrl(format: 'xlsx' | 'md'): string {
    return exportTestCasesPath(format);
  }

  gitSync(): Promise<SyncResult> {
    return this.request<SyncResult>(ROUTES.gitSync.method, ROUTES.gitSync.path);
  }

  getLocalConfig(): Promise<LocalConfig> {
    return this.request<LocalConfig>(ROUTES.getLocalConfig.method, ROUTES.getLocalConfig.path);
  }

  saveLocalConfig(c: LocalConfig): Promise<LocalConfig> {
    return this.request<LocalConfig>(ROUTES.saveLocalConfig.method, ROUTES.saveLocalConfig.path, c);
  }

  setToken(service: 'gitlab' | 'jira', token: string): Promise<void> {
    return this.request<void>(
      ROUTES.setToken.method,
      buildPath(ROUTES.setToken.path, { service }),
      { token },
    );
  }

  setSecretKey(key: string): Promise<void> {
    return this.request<void>(ROUTES.setSecretKey.method, ROUTES.setSecretKey.path, { key });
  }
}
