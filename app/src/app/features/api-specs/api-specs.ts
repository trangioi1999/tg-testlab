import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Endpoint, OpenApiOverview, PullResult } from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { AppStateService } from '../../shell/app-state.service';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

@Component({
  selector: 'app-api-specs',
  standalone: true,
  imports: [LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="api-page">
      <div class="page-head">
        <div>
          <h1>API specs</h1>
          <p class="muted subtitle">
            File OpenAPI kéo từ GitLab, nhánh <span class="mono">develop</span>. Smoke test được sinh lại mỗi lần kéo.
          </p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn" [disabled]="pulling()" (click)="pullFromGitLab()">
            {{ pulling() ? 'Đang kéo...' : 'Kéo từ GitLab' }}
          </button>
          <button type="button" class="btn" [disabled]="regenerating()" (click)="regenerateTests()">
            {{ regenerating() ? 'Đang sinh...' : 'Sinh lại test' }}
          </button>
          <button type="button" class="btn btn-p" [disabled]="startingRun()" (click)="runSmoke()">
            Chạy smoke trên {{ envLabel() }}
          </button>
        </div>
      </div>

      @if (loading()) {
        <app-loading-skeleton label="Đang tải danh sách API specs" />
      } @else if (loadError()) {
        <app-error-state title="Không kết nối được GitLab" [message]="loadError()!" (retry)="loadData()" />
      } @else if (services().length === 0) {
        <app-empty-state
          title="Chưa có API spec nào"
          description="Khai báo repo backend có file OpenAPI trong data/project.yaml rồi kéo từ GitLab."
          actionLabel="Kéo từ GitLab"
          (action)="pullFromGitLab()"
        />
      } @else {
        @if (statusMessage()) {
          <div class="pill ok" role="status">{{ statusMessage() }}</div>
        }

        <div class="api-grid">
          <nav class="panel svc-nav" aria-label="Service">
            @for (svc of services(); track svc.service) {
              <button
                type="button"
                class="svc-btn"
                [class.selected]="selectedService() === svc.service"
                [attr.aria-pressed]="selectedService() === svc.service"
                (click)="selectedService.set(svc.service)"
              >
                <span class="mono svc-name">{{ svc.service }}</span>
                <span class="svc-meta">{{ svc.files }} file, {{ svc.endpoints }} endpoint</span>
                @if (svc.changed > 0) {
                  <span class="pill warn svc-changed">{{ svc.changed }} thay đổi</span>
                }
              </button>
            }
          </nav>

          <div class="main-col">
            @if (activePullResult(); as pull) {
              @if (pull.changes.length > 0) {
                <section class="warn-banner" data-testid="breaking-banner" aria-labelledby="diff-h">
                  <div class="warn-head">
                    <h2 id="diff-h" class="warn-title">
                      {{ pull.changes.length }} endpoint thay đổi so với lần kéo trước
                    </h2>
                    <span class="mono warn-commit">commit {{ pull.commit }}</span>
                  </div>
                  <ul class="diff-list">
                    @for (ch of pull.changes; track $index) {
                      <li>
                        @if (ch.breaking) {
                          <b>Breaking:</b>
                        } @else if (ch.kind === 'added') {
                          <span>Thêm mới:</span>
                        } @else if (ch.kind === 'removed') {
                          <span>Đã xóa:</span>
                        } @else {
                          <span>Thay đổi:</span>
                        }
                        <span class="mono"> {{ ch.method }} {{ ch.path }}</span>
                        @if (ch.note) {
                          <span> — {{ ch.note }}</span>
                        }
                      </li>
                    }
                  </ul>
                </section>
              }
            } @else if (selectedServiceMeta()?.changed) {
              <section class="warn-banner" data-testid="breaking-banner" aria-labelledby="diff-h">
                <div class="warn-head">
                  <h2 id="diff-h" class="warn-title">
                    {{ selectedServiceMeta()!.changed }} endpoint thay đổi so với lần kéo trước
                  </h2>
                  @if (selectedServiceMeta()?.pulledCommit) {
                    <span class="mono warn-commit">commit {{ selectedServiceMeta()!.pulledCommit }}</span>
                  }
                </div>
                <p class="warn-desc">Bấm "Kéo từ GitLab" để xem chi tiết diff và breaking changes.</p>
              </section>
            }

            <section class="panel ep-panel" aria-labelledby="ep-h">
              <div class="ep-head">
                <h2 id="ep-h">Endpoint của {{ selectedService() }}</h2>
                <span class="muted ep-meta">{{ activeEndpoints().length }} endpoint</span>
              </div>

              @if (activeEndpoints().length === 0) {
                <div class="ep-empty muted">Chưa có endpoint nào được kéo cho service này.</div>
              } @else {
                <div class="table-wrap">
                  <table class="t">
                    <thead>
                      <tr>
                        <th scope="col">Method</th>
                        <th scope="col">Path</th>
                        <th scope="col">Tag</th>
                        <th scope="col">Smoke test</th>
                        <th scope="col">Lần chạy cuối</th>
                        <th scope="col">Dùng trong workflow</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (ep of activeEndpoints(); track ep.method + ep.path) {
                        <tr>
                          <td>
                            <span class="mono method-badge" [class]="methodClass(ep.method)">
                              {{ ep.method }}
                            </span>
                          </td>
                          <td class="mono">{{ ep.path }}</td>
                          <td class="muted">{{ ep.tag }}</td>
                          <td><span [class]="testPillClass(ep.test)">{{ testLabel(ep.test) }}</span></td>
                          <td><span [class]="resultPillClass(ep)">{{ resultLabel(ep) }}</span></td>
                          <td class="muted">{{ ep.workflows.length > 0 ? ep.workflows.join(', ') : 'Chưa có' }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .api-page {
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
    .head-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .api-grid {
      display: grid;
      grid-template-columns: minmax(0, 260px) minmax(0, 1fr);
      gap: 16px;
      align-items: start;
    }
    .svc-nav {
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .svc-btn {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      text-align: left;
      padding: 10px 12px;
      border-radius: 8px;
      cursor: pointer;
      color: var(--ink);
      font-family: var(--sans);
      border: 1px solid transparent;
      background: transparent;
    }
    .svc-btn.selected {
      border-color: var(--accent-bright);
      background: var(--tint);
    }
    .svc-name {
      font-size: 13px;
      font-weight: 500;
    }
    .svc-meta {
      font-size: 12px;
      color: var(--muted);
    }
    .svc-changed {
      margin-top: 2px;
    }
    .main-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .warn-banner {
      border: 1px solid var(--warn);
      background: var(--warn-soft);
      border-radius: 12px;
      padding: 14px 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .warn-head {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      align-items: center;
    }
    .warn-title {
      color: var(--warn);
    }
    .warn-commit {
      font-size: 12px;
      color: var(--ink-2);
    }
    .warn-desc {
      margin: 0;
      font-size: 13px;
      color: var(--ink-2);
    }
    .diff-list {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      color: var(--ink-2);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .ep-panel {
      overflow: hidden;
    }
    .ep-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 14px 18px;
      flex-wrap: wrap;
    }
    .ep-meta {
      font-size: 13px;
    }
    .ep-empty {
      padding: 0 18px 18px;
      font-size: 13.5px;
    }
    .table-wrap {
      overflow-x: auto;
    }
    .method-badge {
      font-weight: 600;
    }
    .method-get {
      color: var(--ok);
    }
    .method-post {
      color: var(--accent);
    }
    .method-put,
    .method-patch {
      color: var(--warn);
    }
    .method-delete {
      color: var(--bad);
    }
  `,
})
export class ApiSpecsComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  private readonly appState = inject(AppStateService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly overview = signal<OpenApiOverview | null>(null);
  readonly selectedService = signal<string>('');
  readonly pullResults = signal<Record<string, PullResult>>({});
  readonly pulling = signal(false);
  readonly regenerating = signal(false);
  readonly startingRun = signal(false);
  readonly statusMessage = signal<string | null>(null);

  readonly envId = computed(() => this.appState.selectedEnv() || 'uat');
  readonly envLabel = computed(() => this.envId().toUpperCase());
  readonly services = computed(() => this.overview()?.services ?? []);
  readonly selectedServiceMeta = computed(() =>
    this.services().find((s) => s.service === this.selectedService()),
  );
  readonly activeEndpoints = computed(
    () => this.overview()?.endpoints[this.selectedService()] ?? [],
  );
  readonly activePullResult = computed(() => this.pullResults()[this.selectedService()] ?? null);

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const ov = await this.api.listOpenApiSources();
      this.overview.set(ov);
      if (!this.selectedService() && ov.services.length > 0) {
        this.selectedService.set(ov.services[0]!.service);
      }
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được API specs');
    } finally {
      this.loading.set(false);
    }
  }

  async pullFromGitLab(): Promise<void> {
    this.pulling.set(true);
    this.loadError.set(null);
    try {
      const results = await this.api.pullOpenApi(this.selectedService() || undefined);
      const map: Record<string, PullResult> = { ...this.pullResults() };
      for (const r of results) {
        map[r.service] = r;
      }
      this.pullResults.set(map);
      this.statusMessage.set('Đã kéo OpenAPI mới nhất từ GitLab');
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không kéo được OpenAPI từ GitLab');
    } finally {
      this.pulling.set(false);
    }
  }

  async regenerateTests(): Promise<void> {
    this.regenerating.set(true);
    try {
      await this.api.regenerateApiTests(this.selectedService() || undefined);
      this.statusMessage.set('Đã sinh lại smoke test');
    } finally {
      this.regenerating.set(false);
    }
  }

  async runSmoke(): Promise<void> {
    this.startingRun.set(true);
    try {
      const svc = this.selectedService();
      const { runId } = await this.api.startRun({
        kind: 'api',
        env: this.envId(),
        services: svc ? [svc] : undefined,
      });
      await this.router.navigate(['/runs', runId]);
    } finally {
      this.startingRun.set(false);
    }
  }

  methodClass(method: Endpoint['method']): string {
    switch (method) {
      case 'GET':
        return 'method-get';
      case 'POST':
        return 'method-post';
      case 'PUT':
        return 'method-put';
      case 'PATCH':
        return 'method-patch';
      case 'DELETE':
        return 'method-delete';
    }
  }

  testLabel(t: Endpoint['test']): string {
    switch (t) {
      case 'yes':
        return 'Có';
      case 'regenerate':
        return 'Sinh lại';
      case 'new':
        return 'Mới';
      case 'needs-data':
        return 'Cần dữ liệu';
    }
  }

  testPillClass(t: Endpoint['test']): string {
    if (t === 'yes') return 'pill ok';
    if (t === 'regenerate' || t === 'new') return 'pill warn';
    return 'pill neu';
  }

  resultLabel(ep: Endpoint): string {
    const res = ep.lastResult;
    if (!res) return 'Chưa chạy';
    if (res.note) return res.note;
    switch (res.status) {
      case 'passed':
        return 'Đạt';
      case 'failed':
        return 'Lỗi';
      case 'skipped':
        return 'Bỏ qua';
      case 'not-run':
        return 'Chưa chạy';
    }
  }

  resultPillClass(ep: Endpoint): string {
    const status = ep.lastResult?.status;
    if (status === 'passed') return 'pill ok';
    if (status === 'failed') return 'pill bad';
    return 'pill neu';
  }
}
