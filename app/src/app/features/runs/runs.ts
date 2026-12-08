import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { RunSummary } from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

type KindFilter = 'all' | 'workflow' | 'api' | 'ticket';
type ResultFilter = 'all' | 'failed' | 'passed';
type SourceFilter = 'all' | 'local' | 'ci';

@Component({
  selector: 'app-runs',
  standalone: true,
  imports: [RouterLink, LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="runs-page">
      <div class="page-head">
        <div>
          <h1>Lần chạy</h1>
          <p class="muted subtitle">
            Lần chạy trên máy này được lưu 30 ngày trong <span class="mono">.testlab/runs/</span>. Lần chạy trong CI xem trên GitLab.
          </p>
        </div>
        <a class="btn" routerLink="/settings">Dọn kết quả cũ</a>
      </div>

      @if (loading()) {
        <app-loading-skeleton label="Đang tải danh sách lần chạy" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else if (runs().length === 0) {
        <app-empty-state
          title="Chưa có lần chạy nào"
          description="Chạy một workflow hoặc smoke API để xem kết quả, ảnh chụp và trace tại đây."
          actionLabel="Mở Workflows"
          actionRoute="/workflows"
        />
      } @else {
        <div class="toolbar">
          <div role="group" aria-label="Loại" class="chip-group">
            @for (k of kindOptions; track k.id) {
              <button
                type="button"
                class="chip"
                [class.active]="kindFilter() === k.id"
                [attr.aria-pressed]="kindFilter() === k.id"
                (click)="kindFilter.set(k.id)"
              >
                {{ k.label }}
              </button>
            }
          </div>

          <label class="select-label">
            Kết quả
            <select class="f filter-select" [value]="resultFilter()" (change)="onResultFilter($event)">
              <option value="all">Tất cả</option>
              <option value="failed">Có lỗi</option>
              <option value="passed">Đạt hết</option>
            </select>
          </label>

          <label class="select-label">
            Nguồn
            <select class="f filter-select" [value]="sourceFilter()" (change)="onSourceFilter($event)">
              <option value="all">Máy này và CI</option>
              <option value="local">Chỉ máy này</option>
              <option value="ci">Chỉ CI</option>
            </select>
          </label>
        </div>

        <div class="panel table-wrap">
          <table class="t">
            <thead>
              <tr>
                <th scope="col">Lần chạy</th>
                <th scope="col">Loại</th>
                <th scope="col">Nội dung</th>
                <th scope="col">Môi trường</th>
                <th scope="col">Kết quả</th>
                <th scope="col">Đạt</th>
                <th scope="col">Lỗi</th>
                <th scope="col">Bỏ qua</th>
                <th scope="col">Thời lượng</th>
                <th scope="col">Người chạy</th>
              </tr>
            </thead>
            <tbody>
              @for (r of filteredRuns(); track r.id) {
                <tr>
                  <td><a class="mono" [routerLink]="['/runs', r.id]">{{ r.id }}</a></td>
                  <td><span class="pill neu">{{ kindLabel(r.kind) }}</span></td>
                  <td class="title-cell">{{ r.title }}</td>
                  <td>{{ r.env.toUpperCase() }}</td>
                  <td><span [class]="statusPillClass(r)">{{ statusLabel(r) }}</span></td>
                  <td class="num">{{ r.counts.passed }}</td>
                  <td class="num" [class.fail-num]="r.counts.failed > 0" [class.muted]="r.counts.failed === 0">
                    {{ r.counts.failed }}
                  </td>
                  <td class="num muted">{{ r.counts.skipped }}</td>
                  <td class="num muted">{{ formatDuration(r) }}</td>
                  <td class="muted">{{ r.by }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
  styles: `
    .runs-page {
      display: flex;
      flex-direction: column;
      gap: 16px;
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
    .toolbar {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      align-items: center;
    }
    .chip-group {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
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
    .select-label {
      display: flex;
      gap: 8px;
      align-items: center;
      font-size: 13px;
      color: var(--muted);
    }
    .filter-select {
      height: 32px;
    }
    .table-wrap {
      overflow-x: auto;
    }
    .title-cell {
      min-width: 220px;
    }
    .fail-num {
      color: var(--bad);
      font-weight: 600;
    }
  `,
})
export class RunsComponent implements OnInit {
  private readonly api = inject(API_CLIENT);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly runs = signal<RunSummary[]>([]);
  readonly kindFilter = signal<KindFilter>('all');
  readonly resultFilter = signal<ResultFilter>('all');
  readonly sourceFilter = signal<SourceFilter>('all');

  readonly kindOptions: { id: KindFilter; label: string }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'workflow', label: 'Workflow' },
    { id: 'api', label: 'API' },
    { id: 'ticket', label: 'Ticket' },
  ];

  readonly filteredRuns = computed(() => {
    const k = this.kindFilter();
    const res = this.resultFilter();
    const src = this.sourceFilter();
    return this.runs().filter((r) => {
      if (k !== 'all' && r.kind !== k) return false;
      if (res === 'failed' && r.status !== 'failed') return false;
      if (res === 'passed' && r.status !== 'passed') return false;
      if (src === 'ci' && r.by !== 'CI') return false;
      if (src === 'local' && r.by === 'CI') return false;
      return true;
    });
  });

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.runs.set(await this.api.listRuns());
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được danh sách lần chạy');
    } finally {
      this.loading.set(false);
    }
  }

  onResultFilter(event: Event): void {
    this.resultFilter.set((event.target as HTMLSelectElement).value as ResultFilter);
  }

  onSourceFilter(event: Event): void {
    this.sourceFilter.set((event.target as HTMLSelectElement).value as SourceFilter);
  }

  kindLabel(kind: RunSummary['kind']): string {
    return kind === 'workflow' ? 'Workflow' : kind === 'api' ? 'API' : 'Ticket';
  }

  statusLabel(r: RunSummary): string {
    if (r.status === 'running') return 'Đang chạy';
    if (r.status === 'queued') return 'Đang chờ';
    if (r.status === 'failed') return 'Có lỗi';
    if (r.status === 'cancelled') return 'Đã hủy';
    return r.counts.skipped > 0 ? 'Đạt, có bỏ qua' : 'Đạt';
  }

  statusPillClass(r: RunSummary): string {
    if (r.status === 'failed') return 'pill bad';
    if (r.status === 'cancelled' || r.status === 'queued') return 'pill neu';
    if (r.status === 'passed' && r.counts.skipped > 0) return 'pill warn';
    return 'pill ok';
  }

  formatDuration(r: RunSummary): string {
    if (!r.finishedAt) return 'Đang chạy';
    const ms = Math.max(0, new Date(r.finishedAt).getTime() - new Date(r.startedAt).getTime());
    const totalSec = Math.floor(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return mins > 0 ? `${mins} phút ${String(secs).padStart(2, '0')} giây` : `${secs} giây`;
  }
}
