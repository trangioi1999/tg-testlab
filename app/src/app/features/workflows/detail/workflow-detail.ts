import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Revisioned, Roles, RunSummary, Workflow } from '@tg/shared';
import { API_CLIENT, ConflictError } from '../../../api/api-client.token';
import { AppStateService } from '../../../shell/app-state.service';
import { ErrorStateComponent, LoadingSkeletonComponent } from '../../../shared/state-views';
import { ActorLaneComponent } from '../lane/actor-lane';

@Component({
  selector: 'app-workflow-detail',
  standalone: true,
  imports: [RouterLink, LoadingSkeletonComponent, ErrorStateComponent, ActorLaneComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="detail-page">
      @if (loading()) {
        <app-loading-skeleton label="Đang tải chi tiết workflow" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else if (workflowRev(); as rev) {
        <nav aria-label="Breadcrumb" class="breadcrumb">
          <a routerLink="/workflows">Workflows</a>
          <span class="muted"> / {{ rev.data.name }}</span>
        </nav>

        <div class="detail-head">
          <div class="title-col">
            <div class="title-row">
              @if (editingName()) {
                <label class="sr-only" for="wf-name-input">Tên workflow</label>
                <input
                  id="wf-name-input"
                  class="f"
                  aria-label="Tên workflow"
                  [value]="draftName()"
                  (input)="onDraftName($event)"
                />
                <button type="button" class="btn btn-sm btn-p" [disabled]="saving()" (click)="saveEditedName()">
                  Lưu
                </button>
                <button type="button" class="btn btn-sm" (click)="editingName.set(false)">Hủy</button>
              } @else {
                <h1>{{ rev.data.name }}</h1>
                <span class="pill" [class.ok]="rev.data.status === 'ready'" [class.warn]="rev.data.status === 'draft'">
                  {{ rev.data.status === 'ready' ? 'Ready' : 'Draft' }}
                </span>
                @for (tag of rev.data.tags; track tag) {
                  <span class="pill neu">{{ tag }}</span>
                }
                <button type="button" class="btn btn-sm" (click)="startEditName()">Sửa tên</button>
              }
            </div>
            <p class="muted file-meta">
              File <span class="mono">data/workflows/{{ rev.data.id }}.yaml</span>
            </p>
          </div>

          <div class="head-actions">
            <a class="btn" routerLink="/test-cases">Sinh test case</a>
            <a class="btn" [routerLink]="['/workflows', rev.data.id, 'live']">Ghi lại hoặc làm tay</a>
            <a class="btn btn-ai" [routerLink]="['/workflows', rev.data.id, 'review']">Duyệt code AI</a>
            <button type="button" class="btn btn-p" [disabled]="startingRun() || !envId()" (click)="runOnEnv()">
              Chạy trên {{ envLabel() }}
            </button>
          </div>
        </div>

        @if (conflict(); as c) {
          <section class="panel conflict-panel" role="alert" aria-labelledby="conflict-h">
            <span class="muted small-label">Xung đột khi lưu</span>
            <h2 id="conflict-h">{{ c.message }}</h2>
            <p class="muted conflict-desc">
              Bản trên GitLab đã thay đổi sau khi bạn mở. Chọn bản muốn giữ lại.
            </p>
            <div class="conflict-compare">
              <div class="conflict-box">
                <span class="muted">Bản của bạn</span>
                <span class="mono">{{ c.local.name }}</span>
                <span class="muted">Trạng thái: {{ c.local.status }}</span>
              </div>
              <div class="conflict-box">
                <span class="muted">Bản mới trên GitLab</span>
                <span class="mono">{{ c.remote.data.name }}</span>
                <span class="muted">Trạng thái: {{ c.remote.data.status }}</span>
              </div>
            </div>
            <div class="conflict-actions">
              <button type="button" class="btn" (click)="keepLocalVersion()">Giữ bản của tôi</button>
              <button type="button" class="btn btn-p" (click)="takeRemoteVersion()">Lấy bản mới</button>
            </div>
          </section>
        }

        <section class="panel sec-panel" aria-labelledby="lane-h">
          <div class="sec-head">
            <h2 id="lane-h">Luồng theo người thực hiện</h2>
            <span class="muted sec-hint">Tới mỗi bước, TestLab tự chuyển sang user của actor đó</span>
          </div>
          <app-actor-lane [workflow]="rev.data" [roleUsers]="roleUsersForEnv()" />
        </section>

        <div class="detail-grid">
          <section class="panel sec-panel" aria-labelledby="steps-h">
            <h2 id="steps-h">Bước, dữ liệu và phần hệ thống chạm tới</h2>
            @for (step of rev.data.steps; track step.id; let i = $index) {
              <div class="step-row">
                <div class="step-row-head">
                  <span class="step-row-title">{{ i + 1 }}. {{ step.name }}</span>
                  <span class="mono muted step-row-run">{{ step.run }}</span>
                </div>
                <div class="step-kv">
                  <span class="muted">Dữ liệu</span>
                  <span class="mono">{{ formatRecord(step.with) }}</span>
                  <span class="muted">Màn hình</span>
                  <span class="mono">{{ step.captured?.routes?.join(', ') || '—' }}</span>
                  <span class="muted">Remote MFE</span>
                  <span class="mono">{{ step.captured?.remotes?.join(', ') || '—' }}</span>
                  <span class="muted">API gọi tới</span>
                  <span class="mono">{{ step.captured?.apis?.join(', ') || '—' }}</span>
                  <span class="muted">Kiểm tra</span>
                  <span>{{ formatRecord(step.expect) }}</span>
                </div>
              </div>
            }
          </section>

          <div class="side-col">
            <section class="panel sec-panel" aria-labelledby="act-h">
              <div class="sec-head">
                <h2 id="act-h">Actors trên {{ envLabel() }}</h2>
                <a routerLink="/users" class="edit-role-link">Sửa role</a>
              </div>
              <table class="t">
                <thead>
                  <tr>
                    <th scope="col">Actor</th>
                    <th scope="col">User</th>
                    <th scope="col">Service Agreement</th>
                    <th scope="col">Đăng nhập</th>
                  </tr>
                </thead>
                <tbody>
                  @for (entry of actorEntries(); track entry.actor) {
                    <tr>
                      <td>{{ entry.actor }}</td>
                      <td class="mono">{{ entry.username }}</td>
                      <td>{{ entry.context }}</td>
                      <td><span class="pill ok">OK</span></td>
                    </tr>
                  }
                </tbody>
              </table>
            </section>

            <section class="panel sec-panel" aria-labelledby="hist-h">
              <h2 id="hist-h">Lịch sử chạy</h2>
              @if (historyRuns().length === 0) {
                <p class="muted empty-hist">Chưa có lần chạy nào cho workflow này.</p>
              } @else {
                <table class="t">
                  <thead>
                    <tr>
                      <th scope="col">Lần chạy</th>
                      <th scope="col">Môi trường</th>
                      <th scope="col">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (run of historyRuns(); track run.id) {
                      <tr>
                        <td><a class="mono" [routerLink]="['/runs', run.id]">{{ run.id }}</a></td>
                        <td>{{ run.env.toUpperCase() }}</td>
                        <td><span [class]="runPillClass(run.status)">{{ runStatusLabel(run.status) }}</span></td>
                      </tr>
                    }
                  </tbody>
                </table>
              }
            </section>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .detail-page {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .breadcrumb {
      font-size: 13px;
    }
    .detail-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .title-col {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .file-meta {
      margin: 0;
      font-size: 13px;
    }
    .head-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .conflict-panel {
      padding: 20px 24px;
      border-color: var(--warn);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .small-label {
      font-size: 12.5px;
    }
    .conflict-desc {
      margin: 0;
      font-size: 13.5px;
    }
    .conflict-compare {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      font-size: 12.5px;
    }
    .conflict-box {
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .conflict-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .sec-panel {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .sec-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .sec-hint {
      font-size: 13px;
    }
    .detail-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
      gap: 20px;
      align-items: start;
    }
    .side-col {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .step-row {
      border-top: 1px solid var(--line);
      padding: 12px 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .step-row-head {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .step-row-title {
      font-weight: 600;
    }
    .step-row-run {
      font-size: 12px;
    }
    .step-kv {
      display: grid;
      grid-template-columns: 110px minmax(0, 1fr);
      gap: 4px 10px;
      font-size: 13px;
    }
    .edit-role-link {
      font-size: 13px;
      font-weight: 500;
    }
    .empty-hist {
      margin: 0;
      font-size: 13px;
    }
  `,
})
export class WorkflowDetailComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly appState = inject(AppStateService);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly workflowRev = signal<Revisioned<Workflow> | null>(null);
  readonly roles = signal<Roles | null>(null);
  readonly runs = signal<RunSummary[]>([]);

  readonly editingName = signal(false);
  readonly draftName = signal('');
  readonly saving = signal(false);
  readonly startingRun = signal(false);
  readonly conflict = signal<{
    message: string;
    local: Workflow;
    remote: Revisioned<Workflow>;
  } | null>(null);

  readonly envId = computed(() => this.appState.selectedEnv());
  readonly envLabel = computed(() => this.appState.environments().find((e) => e.id === this.envId())?.name ?? (this.envId().toUpperCase() || '…'));

  readonly roleUsersForEnv = computed(() => {
    const rolesMap = this.roles()?.roles ?? {};
    const env = this.envId();
    const out: Record<string, string> = {};
    for (const [role, envMap] of Object.entries(rolesMap)) {
      if (envMap[env]) {
        out[role] = envMap[env]!;
      }
    }
    return out;
  });

  readonly actorEntries = computed(() => {
    const wf = this.workflowRev()?.data;
    if (!wf) return [];
    const users = this.roleUsersForEnv();
    return Object.entries(wf.actors).map(([actor, cfg]) => ({
      actor,
      username: users[cfg.role] ?? cfg.role,
      context: cfg.context ?? 'Mặc định của user',
    }));
  });

  readonly historyRuns = computed(() => {
    const wf = this.workflowRev()?.data;
    if (!wf) return [];
    return this.runs().filter((r) => r.title.toLowerCase().includes(wf.name.toLowerCase()));
  });

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? 'duyet-lenh-thanh-toan';
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [wf, roles, runs] = await Promise.all([
        this.api.getWorkflow(id),
        this.api.getRoles(),
        this.api.listRuns(),
      ]);
      this.workflowRev.set(wf);
      this.roles.set(roles.data);
      this.runs.set(runs);
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được workflow');
    } finally {
      this.loading.set(false);
    }
  }

  startEditName(): void {
    const wf = this.workflowRev()?.data;
    if (!wf) return;
    this.draftName.set(wf.name);
    this.editingName.set(true);
  }

  onDraftName(event: Event): void {
    this.draftName.set((event.target as HTMLInputElement).value);
  }

  async saveEditedName(): Promise<void> {
    const rev = this.workflowRev();
    if (!rev || !this.draftName().trim()) return;
    const nextWf: Workflow = { ...rev.data, name: this.draftName().trim() };
    await this.saveWorkflowWithConflictHandling(nextWf, rev.revision);
  }

  private async saveWorkflowWithConflictHandling(nextWf: Workflow, baseRevision: string): Promise<void> {
    this.saving.set(true);
    try {
      const saved = await this.api.saveWorkflow(nextWf, baseRevision);
      this.workflowRev.set(saved);
      this.editingName.set(false);
      this.conflict.set(null);
    } catch (err: unknown) {
      if (err instanceof ConflictError) {
        this.conflict.set({
          message: err.message,
          local: nextWf,
          remote: err.details as Revisioned<Workflow>,
        });
      } else {
        this.loadError.set(err instanceof Error ? err.message : 'Không lưu được workflow');
      }
    } finally {
      this.saving.set(false);
    }
  }

  async keepLocalVersion(): Promise<void> {
    const c = this.conflict();
    if (!c) return;
    await this.saveWorkflowWithConflictHandling(c.local, c.remote.revision);
  }

  takeRemoteVersion(): void {
    const c = this.conflict();
    if (!c) return;
    this.workflowRev.set(c.remote);
    this.editingName.set(false);
    this.conflict.set(null);
  }

  async runOnEnv(): Promise<void> {
    const wf = this.workflowRev()?.data;
    if (!wf) return;
    this.startingRun.set(true);
    try {
      const { runId } = await this.api.startRun({
        kind: 'workflow',
        env: this.envId(),
        workflowIds: [wf.id],
      });
      await this.router.navigate(['/runs', runId]);
    } finally {
      this.startingRun.set(false);
    }
  }

  formatRecord(rec?: Record<string, unknown>): string {
    if (!rec || Object.keys(rec).length === 0) return '—';
    return Object.entries(rec)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(', ');
  }

  runStatusLabel(status: RunSummary['status']): string {
    switch (status) {
      case 'passed':
        return 'Đạt';
      case 'failed':
        return 'Lỗi';
      case 'running':
        return 'Đang chạy';
      case 'queued':
        return 'Đang chờ';
      case 'cancelled':
        return 'Đã hủy';
    }
  }

  runPillClass(status: RunSummary['status']): string {
    if (status === 'passed' || status === 'running') return 'pill ok';
    if (status === 'failed') return 'pill bad';
    return 'pill neu';
  }
}
