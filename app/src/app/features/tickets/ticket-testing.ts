import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { TicketAnalysis } from '@tg/shared';
import { API_CLIENT, ConflictError } from '../../api/api-client.token';
import { AppStateService } from '../../shell/app-state.service';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

@Component({
  selector: 'app-ticket-testing',
  standalone: true,
  imports: [LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ticket-page">
      <div>
        <h1>Test theo ticket Jira</h1>
        <p class="muted subtitle">
          Từ ticket tìm MR trên GitLab, xem code đổi ảnh hưởng tới đâu, rồi chạy đúng phần đó.
        </p>
      </div>

      <form class="search-form" (submit)="onAnalyzeSubmit($event)">
        <label for="tk-input" class="sr-only">Mã ticket</label>
        <input
          id="tk-input"
          class="f mono ticket-input"
          [value]="ticketKey()"
          (input)="onKeyInput($event)"
          placeholder="BPA-1284"
        />
        <button type="submit" class="btn btn-p" [disabled]="loading()">
          {{ loading() ? 'Đang phân tích...' : 'Phân tích' }}
        </button>
      </form>

      @if (loading()) {
        <app-loading-skeleton label="Đang phân tích ticket Jira" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="analyze()" />
      } @else if (!analysis()) {
        <app-empty-state
          title="Nhập mã ticket để bắt đầu"
          description="TestLab sẽ đọc mô tả Jira, tìm MR liên quan trên GitLab và đề xuất các workflow và smoke API cần chạy."
        />
      } @else if (analysis(); as data) {
        <div class="top-grid">
          <section class="panel card-panel" aria-labelledby="tk-h">
            <div class="pill-row">
              <span class="mono tk-key">{{ data.ticket.key }}</span>
              <span class="pill warn">{{ data.ticket.status }}</span>
            </div>
            <h2 id="tk-h">{{ data.ticket.summary }}</h2>
            <div class="ac-list">
              <span class="muted">Acceptance criteria</span>
              @for (ac of data.ticket.acceptance; track $index; let i = $index) {
                <span>{{ i + 1 }}. {{ ac }}</span>
              }
            </div>
          </section>

          <section class="panel card-panel" aria-labelledby="mr-h">
            <h2 id="mr-h">MR liên quan</h2>
            @if (data.mrs.length === 0) {
              <p class="muted empty-text">Không tìm thấy MR nào gắn với ticket này.</p>
            } @else {
              @for (mr of data.mrs; track mr.iid) {
                <div class="mr-item">
                  <div class="pill-row">
                    <span class="mono tk-key">!{{ mr.iid }}</span>
                    <span
                      class="pill"
                      [class.ok]="mr.state === 'merged'"
                      [class.warn]="mr.state === 'opened'"
                      [class.neu]="mr.state === 'closed'"
                    >
                      {{ mr.state === 'merged' ? 'Đã merge' : mr.state === 'opened' ? 'Đang mở' : 'Đã đóng' }}
                    </span>
                    <span class="mono muted mr-repo">{{ mr.repo }}</span>
                  </div>
                  <span class="mr-title">{{ mr.title }}</span>
                  <span class="mono muted mr-files">{{ mr.files.join(', ') }}</span>
                </div>
              }
            }
          </section>
        </div>

        <section class="panel card-panel" aria-labelledby="imp-h">
          <div class="sec-head">
            <h2 id="imp-h">Phân tích ảnh hưởng</h2>
            <span class="muted sec-hint">Theo nx affected và diff OpenAPI</span>
          </div>
          <div class="impact-grid">
            <div class="impact-col">
              <span class="muted">FE bị ảnh hưởng</span>
              @for (r of data.affected.remotes; track r) {
                <span class="mono">{{ r }}</span>
              } @empty {
                <span class="muted">Không có</span>
              }
            </div>
            <div class="impact-col">
              <span class="muted">API thay đổi</span>
              @for (a of data.affected.apis; track a) {
                <span class="mono">{{ a }}</span>
              } @empty {
                <span class="muted">Không có</span>
              }
            </div>
            <div class="impact-col">
              <span class="muted">Chưa có test bao phủ</span>
              @for (u of data.affected.uncovered; track u) {
                <span>{{ u }}</span>
              } @empty {
                <span class="muted">Đã bao phủ</span>
              }
            </div>
          </div>
        </section>

        <div class="bottom-grid">
          <section class="panel card-panel" aria-labelledby="sug-h">
            <div class="sec-head">
              <h2 id="sug-h">Đề xuất chạy</h2>
              <button
                type="button"
                class="btn btn-p"
                [disabled]="selectedCount() === 0 || startingRun()"
                (click)="runSelected()"
              >
                Chạy {{ selectedCount() }} mục trên {{ envLabel() }}
              </button>
            </div>

            @if (data.suggestions.length === 0) {
              <p class="muted empty-text">Không có đề xuất chạy tự động nào.</p>
            } @else {
              @for (sug of data.suggestions; track sug.id; let i = $index) {
                <label class="sug-row">
                  <input
                    type="checkbox"
                    class="sug-check"
                    [checked]="isSuggestionSelected(i)"
                    (change)="toggleSuggestion(i)"
                  />
                  <span class="sug-body">
                    <span class="pill-row">
                      <span class="pill neu">{{ sug.kind === 'workflow' ? 'Workflow' : 'API' }}</span>
                      <span class="sug-name">{{ sug.name }}</span>
                    </span>
                    <span class="muted sug-why">{{ sug.why }}</span>
                  </span>
                </label>
              }
            }
          </section>

          <div class="aside-col">
            @if (data.aiDrafts.length > 0 && !draftsDismissed()) {
              <section class="ai-panel" data-testid="ai-drafts-panel" aria-labelledby="ai-h">
                <div class="sec-head">
                  <h2 id="ai-h" class="ai-title">Draft test case từ AC</h2>
                  <span class="pill ai">AI đề xuất</span>
                </div>
                <ol class="ai-list">
                  @for (draft of data.aiDrafts; track draft.key) {
                    <li>{{ draft.title }}</li>
                  }
                </ol>
                @if (draftsSaved()) {
                  <span class="pill ok" role="status">Đã thêm {{ data.aiDrafts.length }} test case</span>
                } @else {
                  <div class="ai-actions">
                    <button
                      type="button"
                      class="btn btn-sm"
                      [disabled]="savingDrafts()"
                      (click)="approveAiDrafts()"
                    >
                      Duyệt và thêm vào Test cases
                    </button>
                    <button type="button" class="btn btn-sm" (click)="draftsDismissed.set(true)">
                      Bỏ
                    </button>
                  </div>
                }
              </section>
            }

            <section class="panel card-panel" aria-labelledby="jc-h">
              <h2 id="jc-h">Comment sẽ gửi lên Jira</h2>
              <div class="comment-preview">
                <span>TG TestLab, chạy bởi {{ appState.currentUser() }} trên {{ envLabel() }}.</span>
                <span>Ticket: {{ data.ticket.key }} — {{ data.ticket.summary }}.</span>
              </div>
              <button
                type="button"
                class="btn btn-sm comment-btn"
                [disabled]="!lastRunId() || commenting()"
                (click)="sendJiraComment()"
              >
                {{ lastRunId() ? 'Gửi comment lên Jira' : 'Gửi sau khi chạy xong' }}
              </button>
            </section>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .ticket-page {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .subtitle {
      margin: 4px 0 0;
    }
    .search-form {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }
    .ticket-input {
      width: 220px;
    }
    .top-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
      gap: 16px;
    }
    .card-panel {
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pill-row {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .tk-key {
      font-weight: 600;
    }
    .ac-list {
      font-size: 13px;
      color: var(--ink-2);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .mr-item {
      border-top: 1px solid var(--line);
      padding-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .mr-repo,
    .mr-files {
      font-size: 12px;
    }
    .mr-title {
      font-size: 13px;
    }
    .sec-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .sec-hint {
      font-size: 13px;
    }
    .impact-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
      gap: 12px;
      font-size: 13px;
    }
    .impact-col {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .bottom-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 400px);
      gap: 16px;
      align-items: start;
    }
    .sug-row {
      display: grid;
      grid-template-columns: 22px minmax(0, 1fr);
      gap: 10px;
      padding: 10px 0;
      border-top: 1px solid var(--line);
      cursor: pointer;
    }
    .sug-check {
      width: 16px;
      height: 16px;
      margin-top: 2px;
      accent-color: var(--accent-bright);
    }
    .sug-body {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .sug-name {
      font-weight: 500;
    }
    .sug-why {
      font-size: 12.5px;
    }
    .aside-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .ai-panel {
      background: var(--ai-soft);
      border: 1px solid var(--ai-line);
      border-radius: 12px;
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .ai-title {
      color: var(--ai);
    }
    .ai-list {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      color: var(--ink-2);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ai-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .comment-preview {
      background: var(--side);
      border-radius: 8px;
      padding: 12px;
      font-size: 12.5px;
      color: var(--ink-2);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .comment-btn {
      align-self: flex-start;
    }
    .empty-text {
      margin: 0;
      font-size: 13px;
    }
  `,
})
export class TicketTestingComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  readonly appState = inject(AppStateService);
  private readonly router = inject(Router);

  /** From ?key= (links from Jira or a run), else empty until the user types one. */
  readonly ticketKey = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('key') ?? '');
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly analysis = signal<TicketAnalysis | null>(null);
  readonly selectedMap = signal<Record<number, boolean>>({});
  readonly startingRun = signal(false);
  readonly lastRunId = signal<string | null>(null);
  readonly commenting = signal(false);

  readonly draftsDismissed = signal(false);
  readonly draftsSaved = signal(false);
  readonly savingDrafts = signal(false);

  readonly envId = computed(() => this.appState.selectedEnv());
  readonly envLabel = computed(() => this.appState.environments().find((e) => e.id === this.envId())?.name ?? (this.envId().toUpperCase() || '…'));

  readonly selectedCount = computed(() => {
    const data = this.analysis();
    if (!data) return 0;
    const map = this.selectedMap();
    return data.suggestions.filter((_, i) => Boolean(map[i])).length;
  });

  ngOnInit(): void {
    void this.appState.load();
    void this.analyze();
  }

  onKeyInput(event: Event): void {
    this.ticketKey.set((event.target as HTMLInputElement).value);
  }

  onAnalyzeSubmit(event: Event): void {
    event.preventDefault();
    void this.analyze();
  }

  async analyze(): Promise<void> {
    const key = this.ticketKey().trim();
    if (!key) return;
    this.loading.set(true);
    this.loadError.set(null);
    this.draftsDismissed.set(false);
    this.draftsSaved.set(false);
    try {
      const res = await this.api.analyzeTicket(key);
      this.analysis.set(res);
      const initialSel: Record<number, boolean> = {};
      res.suggestions.forEach((s, i) => {
        initialSel[i] = s.selected;
      });
      this.selectedMap.set(initialSel);
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không phân tích được ticket');
    } finally {
      this.loading.set(false);
    }
  }

  isSuggestionSelected(index: number): boolean {
    return Boolean(this.selectedMap()[index]);
  }

  toggleSuggestion(index: number): void {
    this.selectedMap.update((prev) => ({ ...prev, [index]: !prev[index] }));
  }

  async runSelected(): Promise<void> {
    const data = this.analysis();
    if (!data) return;
    const chosen = data.suggestions.filter((_, i) => this.isSuggestionSelected(i));
    const workflowIds = chosen.filter((c) => c.kind === 'workflow').map((c) => c.id);
    const services = chosen.filter((c) => c.kind === 'api').map((c) => c.id);
    this.startingRun.set(true);
    try {
      const { runId } = await this.api.startRun({
        kind: 'ticket',
        env: await this.appState.env(),
        ticket: data.ticket.key,
        workflowIds: workflowIds.length ? workflowIds : undefined,
        services: services.length ? services : undefined,
      });
      this.lastRunId.set(runId);
      await this.router.navigate(['/runs', runId]);
    } finally {
      this.startingRun.set(false);
    }
  }

  async approveAiDrafts(): Promise<void> {
    const data = this.analysis();
    if (!data || data.aiDrafts.length === 0) return;
    this.savingDrafts.set(true);
    try {
      const existing = await this.api.listTestCases();
      const revByKey = new Map(existing.items.map((item) => [item.data.key, item.revision]));
      for (const draft of data.aiDrafts) {
        const reviewed = { ...draft, reviewStatus: 'reviewed' as const };
        const baseRev = revByKey.get(draft.key) ?? null;
        try {
          await this.api.saveTestCase(reviewed, baseRev);
        } catch (err: unknown) {
          if (err instanceof ConflictError) {
            await this.api.saveTestCase(reviewed, err.details.revision);
          } else {
            throw err;
          }
        }
      }
      this.draftsSaved.set(true);
    } finally {
      this.savingDrafts.set(false);
    }
  }

  async sendJiraComment(): Promise<void> {
    const data = this.analysis();
    const runId = this.lastRunId();
    if (!data || !runId) return;
    this.commenting.set(true);
    try {
      await this.api.commentTicket(data.ticket.key, runId);
    } finally {
      this.commenting.set(false);
    }
  }
}
