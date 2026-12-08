import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { CleanupProposal, Workflow } from '@tg/shared';
import { API_CLIENT, ApiClientError } from '../../api/api-client.token';
import {
  AiUnavailableComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  LoadingSkeletonComponent,
} from '../../shared/state-views';

@Component({
  selector: 'app-ai-review',
  standalone: true,
  imports: [
    RouterLink,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    AiUnavailableComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="review-page">
      <nav aria-label="Breadcrumb" class="breadcrumb">
        <a routerLink="/workflows">Workflows</a>
        <span class="muted">
          / <a [routerLink]="['/workflows', workflowId()]">{{ workflow()?.name ?? workflowId() }}</a>
          / Duyệt code AI
        </span>
      </nav>

      <div class="review-head">
        <div>
          <div class="title-row">
            <h1>Duyệt code AI làm sạch</h1>
            <span class="pill ai">AI đề xuất</span>
          </div>
          <p class="muted subtitle">
            Claude đọc bản ghi, source MFE và OpenAPI. Không có gì được áp dụng cho tới khi bạn bấm Duyệt.
          </p>
        </div>
        @if (proposal()) {
          <div class="head-actions">
            <button type="button" class="btn" (click)="discardAll()">Bỏ toàn bộ</button>
            <button
              type="button"
              class="btn btn-p"
              [disabled]="applying() || acceptedIds().length === 0"
              (click)="approveSelected()"
            >
              Duyệt {{ acceptedIds().length }} thay đổi và lưu bước
            </button>
          </div>
        }
      </div>

      @if (workflow(); as wf) {
        <div role="tablist" aria-label="Bước" class="tabs-bar">
          @for (step of wf.steps; track step.id; let i = $index) {
            <button
              type="button"
              role="tab"
              class="tab"
              [attr.aria-selected]="selectedStepId() === step.id"
              (click)="selectStep(step.id)"
            >
              {{ i + 1 }}. {{ step.name }}
            </button>
          }
        </div>
      }

      @if (loading()) {
        <app-loading-skeleton label="Đang phân tích đề xuất làm sạch code" />
      } @else if (aiUnavailable()) {
        <app-ai-unavailable (recheck)="loadCleanup()" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadCleanup()" />
      } @else if (proposal(); as prop) {
        @if (appliedMessage()) {
          <div class="pill ok" role="status">{{ appliedMessage() }}</div>
        }

        @if (prop.changes.length === 0) {
          <app-empty-state
            title="Không có đề xuất thay đổi nào"
            description="Code ghi lại cho bước này đã gọn và dùng locator ổn định."
          />
        } @else {
          <div class="review-grid">
            <section aria-label="Các thay đổi" class="changes-col">
              @for (change of prop.changes; track change.id) {
                <article class="panel change-card">
                  <div class="change-head">
                    <div class="change-title-col">
                      <h3>{{ change.title }}</h3>
                      <span class="muted change-why">{{ change.why }}</span>
                    </div>
                    <label class="accept-label">
                      <input
                        type="checkbox"
                        class="accept-checkbox"
                        [checked]="isAccepted(change.id)"
                        (change)="toggleChange(change.id)"
                      />
                      Nhận thay đổi này
                    </label>
                  </div>
                  <pre class="mono diff-pre">@for (line of change.diff; track $index) {<span
                    class="diff-line"
                    [class.diff-add]="line.kind === '+'"
                    [class.diff-del]="line.kind === '-'"
                  >{{ line.kind === '+' ? '+ ' : line.kind === '-' ? '- ' : '  ' }}{{ line.text }}</span>}</pre>
                </article>
              }
            </section>

            <aside class="aside-col">
              <section class="panel aside-panel" aria-labelledby="sum-h">
                <h2 id="sum-h">Tóm tắt của AI</h2>
                <ul class="summary-list">
                  @for (item of prop.summary; track $index) {
                    <li>{{ item }}</li>
                  }
                </ul>
              </section>

              <section class="panel aside-panel" aria-labelledby="tid-h">
                <h2 id="tid-h">Nên thêm data-testid</h2>
                <p class="muted aside-desc">Gửi cho team FE, hoặc tạo ticket Jira.</p>
                @for (sug of prop.testIdSuggestions; track sug.file) {
                  <div class="testid-row">
                    <span class="mono testid-file">{{ sug.file }}</span>
                    <span class="testid-what">{{ sug.what }}</span>
                  </div>
                }
              </section>

              <section class="panel aside-panel" aria-labelledby="next-h">
                <h2 id="next-h">Sau khi duyệt</h2>
                <p class="aside-desc">
                  Code được chuyển vào <span class="mono">tests/steps/</span>, rồi TestLab chạy workflow 3 lần liên tiếp. Cả 3 đạt thì workflow được đánh dấu Ready.
                </p>
              </section>
            </aside>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .review-page {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .breadcrumb {
      font-size: 13px;
    }
    .review-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .subtitle {
      margin: 4px 0 0;
    }
    .head-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .tabs-bar {
      display: flex;
      gap: 4px;
      border-bottom: 1px solid var(--line);
      flex-wrap: wrap;
    }
    .review-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 340px);
      gap: 16px;
      align-items: start;
    }
    .changes-col {
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }
    .change-card {
      overflow: hidden;
    }
    .change-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
      flex-wrap: wrap;
    }
    .change-title-col {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .change-why {
      font-size: 12.5px;
    }
    .accept-label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    .accept-checkbox {
      width: 16px;
      height: 16px;
      accent-color: var(--accent-bright);
    }
    .diff-pre {
      margin: 0;
      background: var(--code-bg);
      color: var(--code-ink);
      font-size: 12.5px;
      line-height: 1.7;
      padding: 10px 0;
      overflow-x: auto;
    }
    .diff-line {
      display: block;
      padding: 0 16px;
    }
    .diff-add {
      background: var(--code-add);
    }
    .diff-del {
      background: var(--code-del);
    }
    .aside-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .aside-panel {
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .summary-list {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
      color: var(--ink-2);
    }
    .aside-desc {
      margin: 0;
      font-size: 13px;
      color: var(--ink-2);
    }
    .testid-row {
      border-top: 1px solid var(--line);
      padding-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .testid-file {
      font-size: 12px;
    }
    .testid-what {
      font-size: 13px;
    }
  `,
})
export class AiReviewComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly workflowId = signal('huy-lenh-thanh-toan');
  readonly workflow = signal<Workflow | null>(null);
  readonly selectedStepId = signal('yeu-cau-huy');

  readonly loading = signal(true);
  readonly aiUnavailable = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly proposal = signal<CleanupProposal | null>(null);
  readonly rejectedIds = signal<Record<string, boolean>>({});
  readonly applying = signal(false);
  readonly appliedMessage = signal<string | null>(null);

  readonly acceptedIds = computed(() => {
    const prop = this.proposal();
    if (!prop) return [];
    const rej = this.rejectedIds();
    return prop.changes.filter((c) => !rej[c.id]).map((c) => c.id);
  });

  ngOnInit(): void {
    void this.initPage();
  }

  private async initPage(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? 'huy-lenh-thanh-toan';
    this.workflowId.set(id);
    try {
      const wfRev = await this.api.getWorkflow(id);
      this.workflow.set(wfRev.data);
      const defaultStep = wfRev.data.steps[1] ?? wfRev.data.steps[0];
      if (defaultStep) {
        this.selectedStepId.set(defaultStep.id);
      }
    } catch {
      // keep default workflowId/stepId if workflow fetch fails
    }
    await this.loadCleanup();
  }

  async selectStep(stepId: string): Promise<void> {
    this.selectedStepId.set(stepId);
    this.rejectedIds.set({});
    await this.loadCleanup();
  }

  async loadCleanup(): Promise<void> {
    this.loading.set(true);
    this.aiUnavailable.set(false);
    this.loadError.set(null);
    this.appliedMessage.set(null);
    try {
      const prop = await this.api.getCleanup(this.workflowId(), this.selectedStepId());
      this.proposal.set(prop);
      this.rejectedIds.set({});
    } catch (err: unknown) {
      this.proposal.set(null);
      if (err instanceof ApiClientError && err.code === 'AI_UNAVAILABLE') {
        this.aiUnavailable.set(true);
      } else {
        this.loadError.set(err instanceof Error ? err.message : 'Không tải được đề xuất AI');
      }
    } finally {
      this.loading.set(false);
    }
  }

  isAccepted(changeId: string): boolean {
    return !this.rejectedIds()[changeId];
  }

  toggleChange(changeId: string): void {
    this.rejectedIds.update((prev) => ({ ...prev, [changeId]: !prev[changeId] }));
  }

  async approveSelected(): Promise<void> {
    const ids = this.acceptedIds();
    if (ids.length === 0) return;
    this.applying.set(true);
    try {
      await this.api.applyCleanup(this.workflowId(), this.selectedStepId(), ids);
      this.appliedMessage.set(`Đã áp dụng ${ids.length} thay đổi và lưu bước`);
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không áp dụng được thay đổi');
    } finally {
      this.applying.set(false);
    }
  }

  async discardAll(): Promise<void> {
    await this.router.navigate(['/workflows', this.workflowId()]);
  }
}
