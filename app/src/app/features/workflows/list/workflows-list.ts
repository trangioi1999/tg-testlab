import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Revisioned, RunSummary, Workflow } from '@tg/shared';
import { API_CLIENT } from '../../../api/api-client.token';
import { AppStateService } from '../../../shell/app-state.service';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../../shared/state-views';

type StatusFilter = 'all' | 'ready' | 'draft';

@Component({
  selector: 'app-workflows-list',
  standalone: true,
  imports: [RouterLink, LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wf-page">
      <div class="page-head">
        <div>
          <h1>Workflows</h1>
          <p class="muted subtitle">
            Quy trình nghiệp vụ nhiều user. Mỗi workflow là một file trong <span class="mono">data/workflows/</span>.
          </p>
        </div>
        <a class="btn btn-p" [routerLink]="['/workflows', defaultLiveId(), 'live']">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="5"></circle>
          </svg>
          Ghi workflow mới
        </a>
      </div>

      @if (loading()) {
        <app-loading-skeleton label="Đang tải danh sách workflows" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else if (workflows().length === 0) {
        <app-empty-state
          title="Chưa có workflow nào"
          description="Ghi lại một quy trình bạn đang test tay, ví dụ Maker tạo lệnh rồi Checker duyệt. TestLab tự chuyển user ở từng bước."
          actionLabel="Ghi workflow đầu tiên"
          actionRoute="/workflows/new/live"
        />
      } @else {
        @if (invalidFiles().length > 0) {
          <div class="warn-banner" role="alert">
            Có {{ invalidFiles().length }} file YAML lỗi schema không đọc được:
            @for (inv of invalidFiles(); track inv.file) {
              <span class="mono">{{ inv.file }}</span> ({{ inv.error }})
            }
          </div>
        }

        <div class="toolbar">
          <label class="search-wrap">
            <span class="sr-only">Tìm workflow</span>
            <input
              class="f search-input"
              type="search"
              placeholder="Tìm theo tên, tag, user"
              [value]="query()"
              (input)="onSearch($event)"
            />
          </label>
          <div role="group" aria-label="Lọc trạng thái" class="filter-group">
            <button
              type="button"
              class="chip"
              [class.active]="filter() === 'all'"
              [attr.aria-pressed]="filter() === 'all'"
              (click)="filter.set('all')"
            >
              Tất cả {{ workflows().length }}
            </button>
            <button
              type="button"
              class="chip"
              [class.active]="filter() === 'ready'"
              [attr.aria-pressed]="filter() === 'ready'"
              (click)="filter.set('ready')"
            >
              Ready {{ readyCount() }}
            </button>
            <button
              type="button"
              class="chip"
              [class.active]="filter() === 'draft'"
              [attr.aria-pressed]="filter() === 'draft'"
              (click)="filter.set('draft')"
            >
              Draft {{ draftCount() }}
            </button>
          </div>
        </div>

        <div class="panel table-wrap">
          <table class="t">
            <thead>
              <tr>
                <th scope="col">Workflow</th>
                <th scope="col">Actors</th>
                <th scope="col">Bước</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Lần chạy cuối</th>
                <th scope="col"><span class="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody>
              @for (item of filtered(); track item.data.id) {
                <tr>
                  <td class="wf-name-cell">
                    <a [routerLink]="['/workflows', item.data.id]" class="wf-link">
                      {{ item.data.name }}
                    </a>
                    <div class="mono muted wf-file">{{ item.data.id }}.yaml</div>
                  </td>
                  <td class="actors-cell">{{ actorList(item.data) }}</td>
                  <td class="num">{{ item.data.steps.length }}</td>
                  <td>
                    <span class="pill" [class.ok]="item.data.status === 'ready'" [class.warn]="item.data.status === 'draft'">
                      {{ item.data.status === 'ready' ? 'Ready' : 'Draft' }}
                    </span>
                  </td>
                  <td>
                    @if (lastRunFor(item.data); as run) {
                      <span [class]="runPillClass(run.status)">{{ runStatusLabel(run.status) }}</span>
                    } @else {
                      <span class="pill neu">Chưa chạy</span>
                    }
                  </td>
                  <td class="action-cell">
                    <button
                      type="button"
                      class="btn btn-sm"
                      [disabled]="runningId() === item.data.id"
                      (click)="runWorkflow(item.data.id)"
                    >
                      Chạy
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <p class="muted footnote">
          Chỉ workflow ở trạng thái Ready mới được chạy trong regression và test theo ticket. Ready cần 3 lần chạy liên tiếp đều đạt.
        </p>
      }
    </div>
  `,
  styles: `
    .wf-page {
      display: flex;
      flex-direction: column;
      gap: 18px;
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
    .warn-banner {
      padding: 12px 16px;
      border-radius: 10px;
      border: 1px solid var(--warn);
      background: var(--warn-soft);
      color: var(--warn);
      font-size: 13px;
    }
    .toolbar {
      display: flex;
      gap: 10px;
      align-items: center;
      flex-wrap: wrap;
    }
    .search-wrap {
      position: relative;
      flex: 1 1 280px;
      max-width: 360px;
    }
    .search-input {
      width: 100%;
    }
    .filter-group {
      display: flex;
      gap: 6px;
    }
    .chip {
      height: 32px;
      padding: 0 12px;
      border-radius: 8px;
      font: 500 13px var(--sans);
      cursor: pointer;
      border: 1px solid var(--line-2);
      background: var(--surface);
      color: var(--ink-2);
    }
    .chip.active {
      border-color: var(--accent);
      background: var(--tint);
      color: var(--accent);
    }
    .table-wrap {
      overflow-x: auto;
    }
    .wf-name-cell {
      min-width: 240px;
    }
    .wf-link {
      font-weight: 600;
      color: var(--ink);
    }
    .wf-link:hover {
      color: var(--accent);
    }
    .wf-file {
      font-size: 12px;
    }
    .actors-cell {
      color: var(--ink-2);
    }
    .action-cell {
      text-align: right;
      white-space: nowrap;
    }
    .footnote {
      margin: 0;
      font-size: 13px;
    }
  `,
})
export class WorkflowsListComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  private readonly appState = inject(AppStateService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly workflows = signal<Revisioned<Workflow>[]>([]);
  readonly invalidFiles = signal<{ file: string; error: string }[]>([]);
  readonly runs = signal<RunSummary[]>([]);
  readonly filter = signal<StatusFilter>('all');
  readonly query = signal('');
  readonly runningId = signal<string | null>(null);

  readonly readyCount = computed(() => this.workflows().filter((w) => w.data.status === 'ready').length);
  readonly draftCount = computed(() => this.workflows().filter((w) => w.data.status === 'draft').length);
  readonly defaultLiveId = computed(() => this.workflows()[1]?.data.id ?? this.workflows()[0]?.data.id ?? 'new');

  readonly filtered = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLowerCase();
    return this.workflows().filter((item) => {
      if (f !== 'all' && item.data.status !== f) return false;
      if (!q) return true;
      const haystack = [
        item.data.name,
        item.data.id,
        ...item.data.tags,
        ...Object.keys(item.data.actors),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  });

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [listed, runs] = await Promise.all([this.api.listWorkflows(), this.api.listRuns()]);
      this.workflows.set(listed.items);
      this.invalidFiles.set(listed.invalid);
      this.runs.set(runs);
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được danh sách workflow');
    } finally {
      this.loading.set(false);
    }
  }

  onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  actorList(wf: Workflow): string {
    return Object.keys(wf.actors).join(', ');
  }

  lastRunFor(wf: Workflow): RunSummary | undefined {
    return this.runs().find((r) => r.title.toLowerCase().includes(wf.name.toLowerCase()));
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

  async runWorkflow(id: string): Promise<void> {
    this.runningId.set(id);
    try {
      const { runId } = await this.api.startRun({
        kind: 'workflow',
        env: this.appState.selectedEnv() || 'uat',
        workflowIds: [id],
      });
      await this.router.navigate(['/runs', runId]);
    } finally {
      this.runningId.set(null);
    }
  }
}
