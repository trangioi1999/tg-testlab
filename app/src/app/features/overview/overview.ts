import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { OpenApiOverview, Project, RunSummary, Status, Workflow } from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { AppStateService } from '../../shell/app-state.service';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

interface TodoItem {
  kind: string;
  pillClass: string;
  title: string;
  detail: string;
  route: string;
}

@Component({
  selector: 'app-overview',
  standalone: true,
  imports: [RouterLink, LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="overview-page">
      <div class="page-head">
        <div>
          <h1>Tổng quan</h1>
          <p class="muted subtitle">
            Dự án {{ project()?.name ?? 'BPA' }} trên {{ envLabel() }}. Những việc cần làm hôm nay và kết quả chạy gần nhất.
          </p>
        </div>
        <div class="head-actions">
          <a class="btn" routerLink="/api-specs">Chạy smoke API</a>
          <a class="btn btn-p" [routerLink]="['/workflows', defaultLiveId(), 'live']">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="12" cy="12" r="5"></circle>
            </svg>
            Ghi workflow mới
          </a>
        </div>
      </div>

      @if (loading()) {
        <app-loading-skeleton label="Đang tải tổng quan" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else {
        @if (runningRun(); as run) {
          <section class="panel live-panel" aria-labelledby="live-h">
            <div class="live-head">
              <div class="title-row">
                <h2 id="live-h">Đang chạy: {{ run.title }}</h2>
                <span class="pill ok">{{ run.env.toUpperCase() }}</span>
              </div>
              <a class="btn btn-sm" [routerLink]="['/runs', run.id]">Xem chi tiết</a>
            </div>
            @if (runningWorkflow(); as wf) {
              <ol class="lane-steps">
                @for (step of wf.steps; track step.id; let i = $index) {
                  <li class="lane-card" [class.active]="i === 1">
                    <div class="lane-card-top">
                      <span class="muted step-num">Bước {{ i + 1 }}</span>
                      <span class="pill" [class.ok]="i <= 1" [class.neu]="i > 1">
                        {{ i === 0 ? 'Đạt' : i === 1 ? 'Đang chạy' : 'Chờ' }}
                      </span>
                    </div>
                    <div class="lane-card-title">{{ step.name }}</div>
                    <div class="lane-card-actor">
                      <span class="actor-avatar" aria-hidden="true">{{ step.actor.slice(0, 2).toUpperCase() }}</span>
                      <span>{{ step.actor }}</span>
                    </div>
                  </li>
                }
              </ol>
            }
          </section>
        }

        <div class="mid-grid">
          <section class="panel sec-panel" aria-labelledby="todo-h">
            <h2 id="todo-h" class="sec-h">Cần xử lý</h2>
            @if (todoItems().length === 0) {
              <p class="muted empty-todo">Không có việc cần xử lý. Mọi kết nối và workflow đều ổn định.</p>
            } @else {
              @for (item of todoItems(); track item.title) {
                <a [routerLink]="item.route" class="todo-row">
                  <span [class]="item.pillClass" class="todo-pill">{{ item.kind }}</span>
                  <span class="todo-body">
                    <span class="todo-title">{{ item.title }}</span>
                    <span class="muted todo-detail">{{ item.detail }}</span>
                  </span>
                </a>
              }
            }
          </section>

          <section class="panel sec-panel" aria-labelledby="ci-h">
            <div class="sec-head">
              <h2 id="ci-h">Smoke API sau deploy</h2>
              <span class="muted sec-hint">Chạy trong GitLab CI</span>
            </div>
            @if (ciRuns().length === 0) {
              <app-empty-state
                title="Chưa có lần chạy CI nào"
                description="Kết quả smoke API từ GitLab CI sẽ hiển thị tại đây."
              />
            } @else {
              <table class="t">
                <thead>
                  <tr>
                    <th scope="col">Nội dung</th>
                    <th scope="col">Môi trường</th>
                    <th scope="col">Kết quả</th>
                  </tr>
                </thead>
                <tbody>
                  @for (run of ciRuns(); track run.id) {
                    <tr>
                      <td class="mono"><a [routerLink]="['/runs', run.id]">{{ run.title }}</a></td>
                      <td>{{ run.env.toUpperCase() }}</td>
                      <td>
                        <span [class]="runPillClass(run)">
                          {{ run.counts.passed }} đạt@if (run.counts.failed > 0) {, {{ run.counts.failed }} lỗi}@if (run.counts.skipped > 0) {, {{ run.counts.skipped }} bỏ qua}
                        </span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </section>
        </div>

        <section class="panel sec-panel" aria-labelledby="runs-h">
          <div class="sec-head">
            <h2 id="runs-h">Lần chạy gần đây trên máy này</h2>
            <a routerLink="/runs" class="all-runs-link">Tất cả lần chạy</a>
          </div>
          @if (recentRuns().length === 0) {
            <p class="muted empty-todo">Chưa có lần chạy nào.</p>
          } @else {
            <div class="table-wrap">
              <table class="t">
                <thead>
                  <tr>
                    <th scope="col">Lần chạy</th>
                    <th scope="col">Loại</th>
                    <th scope="col">Nội dung</th>
                    <th scope="col">Đạt</th>
                    <th scope="col">Lỗi</th>
                    <th scope="col">Người chạy</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of recentRuns(); track r.id) {
                    <tr>
                      <td><a class="mono" [routerLink]="['/runs', r.id]">{{ r.id }}</a></td>
                      <td><span class="pill neu">{{ kindLabel(r.kind) }}</span></td>
                      <td>{{ r.title }}</td>
                      <td class="num">{{ r.counts.passed }}</td>
                      <td class="num" [class.fail-num]="r.counts.failed > 0" [class.muted]="r.counts.failed === 0">
                        {{ r.counts.failed }}
                      </td>
                      <td class="muted">{{ r.by }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>
  `,
  styles: `
    .overview-page {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .page-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .subtitle {
      margin: 4px 0 0;
    }
    .head-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .live-panel {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .live-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .lane-steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }
    .lane-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 14px;
      border-radius: 10px;
      border: 1px solid var(--line);
      background: var(--surface);
    }
    .lane-card.active {
      border-color: var(--accent-bright);
      background: var(--tint);
    }
    .lane-card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .step-num {
      font-size: 12px;
    }
    .lane-card-title {
      font-weight: 600;
    }
    .lane-card-actor {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--ink-2);
    }
    .actor-avatar {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--side);
      font-size: 11px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .mid-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
      gap: 20px;
      align-items: start;
    }
    .sec-panel {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .sec-h {
      margin-bottom: 4px;
    }
    .sec-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .sec-hint {
      font-size: 13px;
    }
    .empty-todo {
      margin: 0;
      font-size: 13.5px;
    }
    .todo-row {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 10px 0;
      border-top: 1px solid var(--line);
      color: var(--ink);
    }
    .todo-pill {
      margin-top: 1px;
    }
    .todo-body {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .todo-title {
      font-weight: 500;
    }
    .todo-detail {
      font-size: 13px;
    }
    .all-runs-link {
      font-size: 13px;
      font-weight: 500;
    }
    .table-wrap {
      overflow-x: auto;
    }
    .fail-num {
      color: var(--bad);
      font-weight: 600;
    }
  `,
})
export class OverviewComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  private readonly appState = inject(AppStateService);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  readonly status = signal<Status | null>(null);
  readonly project = signal<Project | null>(null);
  readonly workflows = signal<Workflow[]>([]);
  readonly openApi = signal<OpenApiOverview | null>(null);
  readonly runs = signal<RunSummary[]>([]);

  readonly envLabel = computed(() => this.appState.environments().find((e) => e.id === this.appState.selectedEnv())?.name ?? (this.appState.selectedEnv().toUpperCase() || '…'));
  readonly defaultLiveId = computed(() => this.workflows()[1]?.id ?? this.workflows()[0]?.id ?? 'new');
  readonly runningRun = computed(() => this.runs().find((r) => r.status === 'running') ?? null);
  readonly runningWorkflow = computed(() => {
    const run = this.runningRun();
    if (!run) return null;
    return this.workflows().find((w) => run.title.toLowerCase().includes(w.name.toLowerCase())) ?? null;
  });

  readonly ciRuns = computed(() => this.runs().filter((r) => r.by === 'CI').slice(0, 4));
  readonly recentRuns = computed(() => this.runs().slice(0, 5));

  readonly todoItems = computed<TodoItem[]>(() => {
    const items: TodoItem[] = [];
    const st = this.status();

    if (st && st.secretKey !== 'ok') {
      items.push({
        kind: 'Chặn chạy',
        pillClass: 'pill warn',
        title:
          st.secretKey === 'missing'
            ? 'Máy này chưa có TESTLAB_KEY'
            : 'TESTLAB_KEY không giải mã được mật khẩu',
        detail: 'Cần nhập khóa bí mật hợp lệ để chạy workflow và smoke test có đăng nhập.',
        route: '/setup',
      });
    }

    if (st && (!st.gitlab.ok || !st.jira.ok)) {
      items.push({
        kind: 'Kết nối lỗi',
        pillClass: 'pill bad',
        title: !st.gitlab.ok ? 'Không kết nối được GitLab' : 'Không kết nối được Jira',
        detail: 'Kiểm tra token trong Cài đặt hoặc kết nối VPN.',
        route: '/settings',
      });
    }

    if (st && !st.ai.available) {
      items.push({
        kind: 'AI',
        pillClass: 'pill neu',
        title: 'Chưa tìm thấy claude CLI trên máy này',
        detail: 'Làm sạch code ghi lại và draft test case cần cài claude CLI.',
        route: '/settings',
      });
    }

    for (const wf of this.workflows().filter((w) => w.status === 'draft')) {
      items.push({
        kind: 'AI đề xuất',
        pillClass: 'pill ai',
        title: `Workflow Draft: ${wf.name}`,
        detail: 'Cần duyệt code làm sạch và chạy đạt 3 lần liên tiếp để chuyển sang Ready.',
        route: `/workflows/${wf.id}/review`,
      });
    }

    for (const svc of this.openApi()?.services ?? []) {
      if (svc.changed > 0) {
        items.push({
          kind: 'Spec thay đổi',
          pillClass: 'pill warn',
          title: `${svc.service} có ${svc.changed} endpoint thay đổi`,
          detail: 'Kéo OpenAPI mới nhất và sinh lại smoke test.',
          route: '/api-specs',
        });
      }
    }

    return items;
  });

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [st, proj, wfs, oa, runs] = await Promise.all([
        this.api.status(),
        this.api.getProject(),
        this.api.listWorkflows(),
        this.api.listOpenApiSources(),
        this.api.listRuns(),
      ]);
      this.status.set(st);
      this.project.set(proj.data);
      this.workflows.set(wfs.items.map((w) => w.data));
      this.openApi.set(oa);
      this.runs.set(runs);
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được dữ liệu tổng quan');
    } finally {
      this.loading.set(false);
    }
  }

  kindLabel(kind: RunSummary['kind']): string {
    return kind === 'workflow' ? 'Workflow' : kind === 'api' ? 'API' : 'Ticket';
  }

  runPillClass(r: RunSummary): string {
    if (r.counts.failed > 0 || r.status === 'failed') return 'pill bad';
    if (r.counts.skipped > 0) return 'pill warn';
    return 'pill ok';
  }
}
