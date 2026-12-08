import {
  exportTestCasesPath,
  FIXTURES,
  type ApiClient,
  type CleanupProposal,
  type Environment,
  type ImportPreview,
  type Listed,
  type LiveCommand,
  type LiveEvent,
  type LocalConfig,
  type OpenApiOverview,
  type Project,
  type PullResult,
  type Revisioned,
  type Roles,
  type RunDetail,
  type RunEvent,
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

function clone<T>(v: T): T {
  return structuredClone(v);
}

/**
 * Lightweight EventSource implementation for fixture mode and unit tests.
 */
export class FakeEventSource extends EventTarget {
  readonly CONNECTING = 0 as const;
  readonly OPEN = 1 as const;
  readonly CLOSED = 2 as const;
  readonly withCredentials = false;
  readyState = 0;
  onerror: ((this: EventSource, ev: Event) => unknown) | null = null;
  onmessage: ((this: EventSource, ev: MessageEvent) => unknown) | null = null;
  onopen: ((this: EventSource, ev: Event) => unknown) | null = null;

  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    readonly url: string,
    events: unknown[],
    intervalMs: number,
  ) {
    super();
    this.readyState = this.OPEN;
    const openTimer = setTimeout(() => {
      if (this.readyState === this.CLOSED) return;
      const openEvt = new Event('open');
      this.onopen?.call(this as unknown as EventSource, openEvt);
      this.dispatchEvent(openEvt);
    }, 0);
    this.timers.push(openTimer);

    events.forEach((evt, i) => {
      const delay = intervalMs === 0 ? 0 : (i + 1) * intervalMs;
      const t = setTimeout(() => {
        if (this.readyState === this.CLOSED) return;
        this.emitMessage(evt);
      }, delay);
      this.timers.push(t);
    });
  }

  emitMessage(data: unknown): void {
    if (this.readyState === this.CLOSED) return;
    const msg = new MessageEvent('message', { data: JSON.stringify(data) });
    this.onmessage?.call(this as unknown as EventSource, msg);
    this.dispatchEvent(msg);
  }

  emitError(): void {
    if (this.readyState === this.CLOSED) return;
    const err = new Event('error');
    this.onerror?.call(this as unknown as EventSource, err);
    this.dispatchEvent(err);
  }

  close(): void {
    this.readyState = this.CLOSED;
    for (const t of this.timers) {
      clearTimeout(t);
    }
    this.timers = [];
  }
}

export class FixtureApiClient implements ApiClient {
  private revCounter = 1000;
  private statusState: Status = clone(FIXTURES.status);
  private localConfigState: LocalConfig = clone(FIXTURES.localConfig);
  private projectState: Revisioned<Project> = clone(FIXTURES.project);
  private environmentsState: Revisioned<Environment>[] = clone([...FIXTURES.environments]);
  private usersState: Record<string, Revisioned<TestUser>[]> = clone(FIXTURES.users);
  private userHealthState: Record<string, UserHealth> = clone(FIXTURES.userHealth);
  private rolesState: Revisioned<Roles> = clone(FIXTURES.roles);
  private workflowsState: Revisioned<Workflow>[] = clone([...FIXTURES.workflows]);
  private runsState: RunSummary[] = clone([...FIXTURES.runs]);
  private runDetailsState: Record<string, RunDetail> = clone(FIXTURES.runDetails);
  private openApiState: OpenApiOverview = clone(FIXTURES.openApi);
  private ticketState: TicketAnalysis = clone(FIXTURES.ticket);
  private cleanupState: CleanupProposal = clone(FIXTURES.cleanup);
  private importPreviewState: ImportPreview = clone(FIXTURES.importPreview);
  private testCasesState: Revisioned<TestCase>[] = clone([...FIXTURES.testCases]);
  private liveCommandsLog: { sessionId: string; cmd: LiveCommand }[] = [];

  constructor(private readonly latencyMs = 300) {}

  private async delay<T>(value: T): Promise<T> {
    if (this.latencyMs > 0) {
      await new Promise((r) => setTimeout(r, this.latencyMs));
    }
    return clone(value);
  }

  private nextRev(): string {
    this.revCounter += 1;
    return `fixture${String(this.revCounter).padStart(34, '0')}`;
  }

  getRecordedLiveCommands(): { sessionId: string; cmd: LiveCommand }[] {
    return [...this.liveCommandsLog];
  }

  async status(): Promise<Status> {
    return this.delay(this.statusState);
  }

  async getProject(): Promise<Revisioned<Project>> {
    return this.delay(this.projectState);
  }

  async saveProject(p: Project, baseRevision: string): Promise<Revisioned<Project>> {
    if (baseRevision !== this.projectState.revision) {
      throw new ConflictError('Dự án đã bị thay đổi bởi người khác', clone(this.projectState));
    }
    this.projectState = { data: clone(p), revision: this.nextRev() };
    return this.delay(this.projectState);
  }

  async listEnvironments(): Promise<Listed<Environment>> {
    return this.delay({ items: this.environmentsState, invalid: [] });
  }

  async saveEnvironment(e: Environment, baseRevision: string | null): Promise<Revisioned<Environment>> {
    const idx = this.environmentsState.findIndex((item) => item.data.id === e.id);
    if (idx >= 0) {
      const current = this.environmentsState[idx]!;
      if (baseRevision !== current.revision) {
        throw new ConflictError('Môi trường đã bị sửa bởi người khác', clone(current));
      }
      const updated: Revisioned<Environment> = { data: clone(e), revision: this.nextRev() };
      this.environmentsState[idx] = updated;
      return this.delay(updated);
    }
    const created: Revisioned<Environment> = { data: clone(e), revision: this.nextRev() };
    this.environmentsState.push(created);
    return this.delay(created);
  }

  async listUsers(env: string): Promise<Listed<TestUser>> {
    const items = this.usersState[env] ?? this.usersState['uat'] ?? [];
    return this.delay({ items, invalid: [] });
  }

  async saveUser(
    env: string,
    u: TestUser,
    _password: string | null,
    baseRevision: string | null,
  ): Promise<Revisioned<TestUser>> {
    if (!this.usersState[env]) {
      this.usersState[env] = [];
    }
    const list = this.usersState[env]!;
    const idx = list.findIndex((item) => item.data.username === u.username);
    if (idx >= 0) {
      const current = list[idx]!;
      if (baseRevision !== current.revision) {
        throw new ConflictError('User đã bị sửa bởi người khác', clone(current));
      }
      const updated: Revisioned<TestUser> = { data: clone(u), revision: this.nextRev() };
      list[idx] = updated;
      return this.delay(updated);
    }
    const created: Revisioned<TestUser> = { data: clone(u), revision: this.nextRev() };
    list.push(created);
    return this.delay(created);
  }

  async previewUserImport(_env: string, _file: Blob): Promise<ImportPreview> {
    return this.delay(this.importPreviewState);
  }

  async commitUserImport(env: string, _previewId: string): Promise<{ added: number }> {
    const okRows = this.importPreviewState.rows.filter((r) => r.result === 'ok');
    if (!this.usersState[env]) {
      this.usersState[env] = [];
    }
    for (const row of okRows) {
      if (!this.usersState[env]!.some((u) => u.data.username === row.username)) {
        this.usersState[env]!.push({
          data: {
            username: row.username,
            displayName: row.username,
            attributes: {},
            passwordRef: `${env}/${row.username}`,
          },
          revision: this.nextRev(),
        });
      }
    }
    return this.delay({ added: okRows.length });
  }

  async checkUser(_env: string, username: string): Promise<UserHealth> {
    const existing = this.userHealthState[username] ?? {
      status: 'ok' as const,
      checkedAt: new Date().toISOString(),
    };
    const checked: UserHealth = {
      ...existing,
      checkedAt: new Date().toISOString(),
    };
    this.userHealthState[username] = checked;
    return this.delay(checked);
  }

  async getRoles(): Promise<Revisioned<Roles>> {
    return this.delay(this.rolesState);
  }

  async saveRoles(r: Roles, baseRevision: string): Promise<Revisioned<Roles>> {
    if (baseRevision !== this.rolesState.revision) {
      throw new ConflictError('Bảng roles đã bị sửa bởi người khác', clone(this.rolesState));
    }
    this.rolesState = { data: clone(r), revision: this.nextRev() };
    return this.delay(this.rolesState);
  }

  async listWorkflows(): Promise<Listed<Workflow>> {
    return this.delay({ items: this.workflowsState, invalid: [] });
  }

  async getWorkflow(id: string): Promise<Revisioned<Workflow>> {
    const found = this.workflowsState.find((w) => w.data.id === id);
    if (!found) {
      throw new ApiClientError({ code: 'NOT_FOUND', message: `Không tìm thấy workflow ${id}` });
    }
    return this.delay(found);
  }

  async saveWorkflow(w: Workflow, baseRevision: string | null): Promise<Revisioned<Workflow>> {
    const idx = this.workflowsState.findIndex((item) => item.data.id === w.id);
    if (idx >= 0) {
      const current = this.workflowsState[idx]!;
      if (baseRevision !== current.revision) {
        throw new ConflictError('Hoàng Nam vừa sửa workflow này', clone(current));
      }
      const updated: Revisioned<Workflow> = { data: clone(w), revision: this.nextRev() };
      this.workflowsState[idx] = updated;
      return this.delay(updated);
    }
    const created: Revisioned<Workflow> = { data: clone(w), revision: this.nextRev() };
    this.workflowsState.push(created);
    return this.delay(created);
  }

  async startLive(workflowId: string, _env: string): Promise<{ sessionId: string }> {
    return this.delay({ sessionId: `live-${workflowId}` });
  }

  async liveCommand(sessionId: string, cmd: LiveCommand): Promise<void> {
    this.liveCommandsLog.push({ sessionId, cmd });
    await this.delay(undefined);
  }

  liveEvents(sessionId: string): EventSource {
    const events: LiveEvent[] = clone([...FIXTURES.liveScript]);
    return new FakeEventSource(
      `/api/live/${sessionId}/events`,
      events,
      this.latencyMs > 0 ? 450 : 0,
    ) as unknown as EventSource;
  }

  async getCleanup(_workflowId: string, _stepId: string): Promise<CleanupProposal> {
    return this.delay(this.cleanupState);
  }

  async applyCleanup(_workflowId: string, _stepId: string, _acceptedChangeIds: string[]): Promise<void> {
    await this.delay(undefined);
  }

  async listOpenApiSources(): Promise<OpenApiOverview> {
    return this.delay(this.openApiState);
  }

  async pullOpenApi(service?: string): Promise<PullResult[]> {
    const target = service ?? 'payment-service';
    return this.delay([
      {
        service: target,
        commit: 'a41c9e2',
        changes: [
          {
            kind: 'changed',
            breaking: true,
            method: 'PUT',
            path: '/payment-orders/{id}/approve',
            note: 'Trường approvalNote chuyển thành bắt buộc',
          },
          {
            kind: 'added',
            breaking: false,
            method: 'POST',
            path: '/payment-orders/{id}/cancel-request',
            note: 'Endpoint mới',
          },
        ],
      },
    ]);
  }

  async regenerateApiTests(_service?: string): Promise<void> {
    await this.delay(undefined);
  }

  async analyzeTicket(key: string): Promise<TicketAnalysis> {
    if (key.toUpperCase() === this.ticketState.ticket.key.toUpperCase()) {
      return this.delay(this.ticketState);
    }
    return this.delay({
      ...this.ticketState,
      ticket: { ...this.ticketState.ticket, key: key.toUpperCase() },
    });
  }

  async commentTicket(_key: string, _runId: string): Promise<void> {
    await this.delay(undefined);
  }

  async startRun(req: StartRunRequest): Promise<{ runId: string }> {
    const nextNum = 1043 + this.runsState.length - FIXTURES.runs.length;
    const runId = `RUN-${nextNum}`;
    const summary: RunSummary = {
      id: runId,
      kind: req.kind,
      title: req.ticket
        ? `${req.ticket}: chạy theo ticket`
        : req.workflowIds?.length
          ? req.workflowIds.join(', ')
          : `Smoke ${req.services?.join(', ') || 'API'}`,
      env: req.env,
      status: 'running',
      counts: { passed: 0, failed: 0, skipped: 0 },
      startedAt: new Date().toISOString(),
      by: FIXTURES.currentUser,
      sessionMode: req.sessionMode ?? 'same-window',
    };
    this.runsState.unshift(summary);
    this.runDetailsState[runId] = { summary, tree: [] };
    return this.delay({ runId });
  }

  async listRuns(): Promise<RunSummary[]> {
    return this.delay(this.runsState);
  }

  async getRun(id: string): Promise<RunDetail> {
    const found = this.runDetailsState[id];
    if (!found) {
      throw new ApiClientError({ code: 'NOT_FOUND', message: `Không tìm thấy lần chạy ${id}` });
    }
    return this.delay(found);
  }

  runEvents(id: string): EventSource {
    const detail = this.runDetailsState[id];
    const events: RunEvent[] = detail && detail.summary.status === 'running'
      ? [
          { type: 'status', status: 'running' },
          {
            type: 'node',
            node: {
              id: 'wf-live-step-1',
              label: 'Tạo lệnh thanh toán',
              kind: 'step',
              status: 'passed',
              durationMs: 12000,
              artifacts: {},
              children: [],
            },
          },
          {
            type: 'ended',
            summary: {
              ...detail.summary,
              status: 'passed',
              counts: { passed: 3, failed: 0, skipped: 0 },
              finishedAt: new Date().toISOString(),
            },
          },
        ]
      : [];
    return new FakeEventSource(
      `/api/runs/${id}/events`,
      events,
      this.latencyMs > 0 ? 800 : 0,
    ) as unknown as EventSource;
  }

  async cancelRun(id: string): Promise<void> {
    const run = this.runsState.find((r) => r.id === id);
    if (run) {
      run.status = 'cancelled';
      run.finishedAt = new Date().toISOString();
    }
    if (this.runDetailsState[id]) {
      this.runDetailsState[id]!.summary.status = 'cancelled';
    }
    await this.delay(undefined);
  }

  async listTestCases(): Promise<Listed<TestCase>> {
    return this.delay({ items: this.testCasesState, invalid: [] });
  }

  async saveTestCase(t: TestCase, baseRevision: string | null): Promise<Revisioned<TestCase>> {
    const idx = this.testCasesState.findIndex((item) => item.data.key === t.key);
    if (idx >= 0) {
      const current = this.testCasesState[idx]!;
      if (baseRevision !== current.revision) {
        throw new ConflictError('Test case đã bị sửa bởi người khác', clone(current));
      }
      const updated: Revisioned<TestCase> = { data: clone(t), revision: this.nextRev() };
      this.testCasesState[idx] = updated;
      return this.delay(updated);
    }
    const created: Revisioned<TestCase> = { data: clone(t), revision: this.nextRev() };
    this.testCasesState.push(created);
    return this.delay(created);
  }

  exportTestCasesUrl(format: 'xlsx' | 'md'): string {
    return exportTestCasesPath(format);
  }

  async gitSync(): Promise<SyncResult> {
    const pushed = this.statusState.git.pending;
    this.statusState.git.pending = 0;
    this.statusState.git.behind = 0;
    return this.delay({ pulled: 0, pushed, conflicts: [] });
  }

  async getLocalConfig(): Promise<LocalConfig> {
    return this.delay(this.localConfigState);
  }

  async saveLocalConfig(c: LocalConfig): Promise<LocalConfig> {
    this.localConfigState = clone(c);
    return this.delay(this.localConfigState);
  }

  async setToken(service: 'gitlab' | 'jira', _token: string): Promise<void> {
    if (service === 'gitlab') {
      this.statusState.gitlab = { ok: true, user: 'minhanh', hasToken: true };
    } else {
      this.statusState.jira = { ok: true, user: 'minhanh', hasToken: true };
    }
    await this.delay(undefined);
  }

  async setSecretKey(_key: string): Promise<void> {
    this.statusState.secretKey = 'ok';
    await this.delay(undefined);
  }
}
