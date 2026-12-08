import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import type { Revisioned, TestCase } from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

@Component({
  selector: 'app-test-cases',
  standalone: true,
  imports: [LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tc-page">
      <div class="page-head">
        <div>
          <h1>Test cases</h1>
          <p class="muted subtitle">
            Sinh ra từ workflow đã ghi, từ ticket Jira và từ OpenAPI. QA duyệt rồi export cho người đọc.
          </p>
        </div>
        <div class="head-actions">
          <a class="btn" [href]="exportMdUrl" download>Export Markdown</a>
          <a class="btn btn-p" [href]="exportXlsxUrl" download>Export Excel</a>
        </div>
      </div>

      @if (loading()) {
        <app-loading-skeleton label="Đang tải danh sách test cases" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else if (testCases().length === 0) {
        <app-empty-state
          title="Chưa có test case nào"
          description="Sinh test case từ workflow đã ghi hoặc duyệt AI draft từ màn hình Test theo ticket."
        />
      } @else {
        <div class="tc-grid">
          <section class="panel table-wrap" aria-label="Danh sách test case">
            <table class="t">
              <thead>
                <tr>
                  <th scope="col">Mã</th>
                  <th scope="col">Tiêu đề</th>
                  <th scope="col">Nguồn</th>
                  <th scope="col">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                @for (item of testCases(); track item.data.key) {
                  <tr [class.selected-row]="selectedKey() === item.data.key">
                    <td class="mono">
                      <button
                        type="button"
                        class="key-btn"
                        (click)="selectedKey.set(item.data.key)"
                      >
                        {{ item.data.key }}
                      </button>
                    </td>
                    <td>{{ item.data.title }}</td>
                    <td class="muted src-cell">{{ sourceLabel(item.data) }}</td>
                    <td><span [class]="statusPillClass(item.data)">{{ statusLabel(item.data) }}</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </section>

          @if (selectedTestCase(); as rev) {
            <section class="panel detail-panel" aria-labelledby="tc-h">
              <div class="detail-head">
                <div class="pill-row">
                  <span class="mono tc-key">{{ rev.data.key }}</span>
                  <span [class]="statusPillClass(rev.data)">{{ statusLabel(rev.data) }}</span>
                  <span class="pill neu">{{ sourceLabel(rev.data) }}</span>
                </div>
                <h2 id="tc-h">{{ rev.data.title }}</h2>
                @if (rev.data.preconditions.length > 0) {
                  <span class="muted precond">
                    Tiền điều kiện: {{ rev.data.preconditions.join('; ') }}
                  </span>
                }
              </div>

              <ol class="steps-list">
                @for (step of rev.data.steps; track $index; let i = $index) {
                  <li class="step-row">
                    <span class="num step-num">{{ i + 1 }}</span>
                    <span class="step-content">
                      <span><b>{{ step.actor }}:</b> {{ step.action }}</span>
                      <span class="muted">Mong đợi: {{ step.expected }}</span>
                    </span>
                  </li>
                }
              </ol>

              @if (rev.data.origin === 'ai-draft') {
                <div class="ai-note">
                  Test case do AI đề xuất từ Acceptance Criteria.
                  @if (rev.data.reviewStatus === 'draft') {
                    <button
                      type="button"
                      class="btn btn-sm btn-ai"
                      [disabled]="saving()"
                      (click)="markReviewed(rev)"
                    >
                      Duyệt test case này
                    </button>
                  }
                </div>
              }
            </section>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .tc-page {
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
    .tc-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 520px);
      gap: 16px;
      align-items: start;
    }
    .table-wrap {
      overflow-x: auto;
    }
    .selected-row {
      background: var(--tint);
    }
    .key-btn {
      border: none;
      background: none;
      padding: 0;
      font: inherit;
      color: var(--accent);
      cursor: pointer;
    }
    .src-cell {
      font-size: 13px;
    }
    .detail-panel {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .detail-head {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .pill-row {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .tc-key {
      font-weight: 600;
    }
    .precond {
      font-size: 13px;
    }
    .steps-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
    }
    .step-row {
      display: grid;
      grid-template-columns: 28px minmax(0, 1fr);
      gap: 10px;
      padding: 10px 0;
      border-top: 1px solid var(--line);
    }
    .step-num {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: var(--side);
      font-size: 12px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .step-content {
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 13px;
    }
    .ai-note {
      background: var(--ai-soft);
      border: 1px solid var(--ai-line);
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 12.5px;
      color: var(--ai);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
  `,
})
export class TestCasesComponent implements OnInit {
  private readonly api = inject(API_CLIENT);

  readonly exportMdUrl = this.api.exportTestCasesUrl('md');
  readonly exportXlsxUrl = this.api.exportTestCasesUrl('xlsx');

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly testCases = signal<Revisioned<TestCase>[]>([]);
  readonly selectedKey = signal<string | null>(null);
  readonly saving = signal(false);

  readonly selectedTestCase = computed(() => {
    const key = this.selectedKey();
    const list = this.testCases();
    if (list.length === 0) return null;
    return list.find((item) => item.data.key === key) ?? list[0]!;
  });

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const listed = await this.api.listTestCases();
      this.testCases.set(listed.items);
      if (!this.selectedKey() && listed.items.length > 0) {
        this.selectedKey.set(listed.items[0]!.data.key);
      }
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được danh sách test cases');
    } finally {
      this.loading.set(false);
    }
  }

  async markReviewed(rev: Revisioned<TestCase>): Promise<void> {
    this.saving.set(true);
    try {
      const saved = await this.api.saveTestCase(
        { ...rev.data, reviewStatus: 'reviewed' },
        rev.revision,
      );
      this.testCases.update((list) =>
        list.map((item) => (item.data.key === saved.data.key ? saved : item)),
      );
    } finally {
      this.saving.set(false);
    }
  }

  sourceLabel(tc: TestCase): string {
    if ('workflow' in tc.source) return `Workflow ${tc.source.workflow}`;
    if ('jira' in tc.source) return `Jira ${tc.source.jira}`;
    if ('openapi' in tc.source) return `OpenAPI ${tc.source.openapi}`;
    return 'Thủ công';
  }

  statusLabel(tc: TestCase): string {
    if (tc.reviewStatus === 'reviewed') return 'Đã duyệt';
    if (tc.origin === 'ai-draft') return 'AI draft';
    return 'Draft';
  }

  statusPillClass(tc: TestCase): string {
    if (tc.reviewStatus === 'reviewed') return 'pill ok';
    if (tc.origin === 'ai-draft') return 'pill ai';
    return 'pill warn';
  }
}
