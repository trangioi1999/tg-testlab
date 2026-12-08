import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  runArtifactPath,
  type RunDetail,
  type RunEvent,
  type RunNode,
} from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

interface FlatNode {
  node: RunNode;
  depth: number;
}

type DetailTab = 'err' | 'media' | 'trace' | 'api';

function flattenTree(nodes: RunNode[], depth = 0): FlatNode[] {
  const out: FlatNode[] = [];
  for (const n of nodes) {
    out.push({ node: n, depth });
    if (n.children && n.children.length > 0) {
      out.push(...flattenTree(n.children, depth + 1));
    }
  }
  return out;
}

function upsertNode(tree: RunNode[], incoming: RunNode): RunNode[] {
  let replaced = false;
  const walk = (list: RunNode[]): RunNode[] =>
    list.map((item) => {
      if (item.id === incoming.id) {
        replaced = true;
        return incoming;
      }
      if (item.children.length > 0) {
        return { ...item, children: walk(item.children) };
      }
      return item;
    });

  const next = walk(tree);
  return replaced ? next : [...next, incoming];
}

@Component({
  selector: 'app-run-detail',
  standalone: true,
  imports: [RouterLink, LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="run-detail-page">
      @if (loading()) {
        <app-loading-skeleton label="Đang tải chi tiết lần chạy" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else if (detail(); as d) {
        <nav aria-label="Breadcrumb" class="breadcrumb">
          <a routerLink="/runs">Lần chạy</a>
          <span class="muted"> / {{ d.summary.id }}</span>
        </nav>

        <div class="detail-head">
          <div class="title-col">
            <div class="title-row">
              <h1>{{ d.summary.id }}: {{ d.summary.title }}</h1>
              <span [class]="summaryPillClass(d)">{{ summaryCountsLabel(d) }}</span>
            </div>
            <p class="muted meta-line">
              {{ d.summary.env.toUpperCase() }},
              {{ d.summary.sessionMode === 'same-window' ? 'chế độ một cửa sổ' : 'chế độ một context cho mỗi user' }},
              {{ d.summary.by }} chạy
            </p>
          </div>
          <div class="head-actions">
            @if (d.summary.status === 'running') {
              <button type="button" class="btn" (click)="cancelRun()">Dừng lần chạy</button>
            }
            <a class="btn" routerLink="/runs">Danh sách lần chạy</a>
          </div>
        </div>

        <div class="detail-grid">
          <section class="panel tree-panel" aria-labelledby="tree-h">
            <h2 id="tree-h" class="tree-h">Test và bước</h2>
            @if (flatNodes().length === 0) {
              <p class="muted empty-tree">Đang chờ kết quả từng bước...</p>
            } @else {
              @for (item of flatNodes(); track item.node.id) {
                <button
                  type="button"
                  class="tree-row"
                  [class.selected]="selectedNodeId() === item.node.id"
                  [class.root-row]="item.depth === 0"
                  [class.switch-row]="item.node.kind === 'switch'"
                  [style.paddingLeft.px]="8 + item.depth * 18"
                  [attr.data-node-id]="item.node.id"
                  [attr.data-depth]="item.depth"
                  [attr.aria-pressed]="selectedNodeId() === item.node.id"
                  (click)="selectedNodeId.set(item.node.id)"
                >
                  <span [class]="nodePillClass(item.node)" class="node-pill">
                    {{ nodeStatusText(item.node) }}
                  </span>
                  <span class="node-label">{{ item.node.label }}</span>
                  <span class="num muted node-dur">{{ formatMs(item.node.durationMs) }}</span>
                </button>
              }
            }
          </section>

          <section class="panel inspector-panel" aria-labelledby="det-h">
            @if (selectedNode(); as node) {
              <div class="inspector-head">
                <div class="title-row">
                  <span [class]="nodePillClass(node)">{{ nodeStatusText(node) }}</span>
                  <h2 id="det-h">{{ node.label }}</h2>
                </div>
                <span class="muted meta-line">
                  Loại: {{ node.kind }} · Thời lượng: {{ formatMs(node.durationMs) }}
                </span>
              </div>

              <div role="tablist" aria-label="Chi tiết" class="tabs-bar">
                <button
                  type="button"
                  role="tab"
                  class="tab"
                  [attr.aria-selected]="activeTab() === 'err'"
                  (click)="activeTab.set('err')"
                >
                  Lỗi
                </button>
                <button
                  type="button"
                  role="tab"
                  class="tab"
                  [attr.aria-selected]="activeTab() === 'media'"
                  (click)="activeTab.set('media')"
                >
                  Ảnh và video
                </button>
                <button
                  type="button"
                  role="tab"
                  class="tab"
                  [attr.aria-selected]="activeTab() === 'trace'"
                  (click)="activeTab.set('trace')"
                >
                  Trace
                </button>
                <button
                  type="button"
                  role="tab"
                  class="tab"
                  [attr.aria-selected]="activeTab() === 'api'"
                  (click)="activeTab.set('api')"
                >
                  API trong bước
                </button>
              </div>

              <div class="tab-body">
                @if (activeTab() === 'err') {
                  @if (node.error; as err) {
                    <pre class="mono err-pre">{{ err.message }}
@if (err.expected) {Mong đợi: {{ err.expected }}
}@if (err.received) {Nhận được: {{ err.received }}}</pre>
                    @if (err.request) {
                      <div class="kv-grid">
                        <span class="muted">Request</span>
                        <span class="mono">{{ err.request }}</span>
                      </div>
                    }
                  } @else {
                    <p class="muted empty-tab">Bước này không có lỗi.</p>
                  }
                }

                @if (activeTab() === 'media') {
                  <div class="media-grid">
                    <div class="media-box">
                      @if (node.artifacts.screenshot) {
                        <span class="mono">{{ node.artifacts.screenshot }}</span>
                        <a [href]="artifactUrl(d.summary.id, node.artifacts.screenshot)" target="_blank" rel="noopener">
                          Mở ảnh chụp
                        </a>
                      } @else {
                        <span class="muted">Không có ảnh chụp cho bước này</span>
                      }
                    </div>
                    <div class="media-box">
                      @if (node.artifacts.video) {
                        <span class="mono">{{ node.artifacts.video }}</span>
                        <a [href]="artifactUrl(d.summary.id, node.artifacts.video)" target="_blank" rel="noopener">
                          Mở video
                        </a>
                      } @else {
                        <span class="muted">Không có video riêng cho bước này</span>
                      }
                    </div>
                  </div>
                }

                @if (activeTab() === 'trace') {
                  <p class="trace-desc">
                    Trace ghi lại DOM, network và console trước và sau mỗi thao tác. Mở bằng Playwright Trace Viewer trên máy này.
                  </p>
                  @if (node.artifacts.trace) {
                    <a
                      class="btn btn-sm trace-link"
                      [href]="artifactUrl(d.summary.id, node.artifacts.trace)"
                      target="_blank"
                      rel="noopener"
                    >
                      Tải trace ({{ node.artifacts.trace }})
                    </a>
                  } @else {
                    <span class="muted empty-tab">Trace nằm ở node workflow gốc.</span>
                  }
                }

                @if (activeTab() === 'api') {
                  <table class="t">
                    <thead>
                      <tr>
                        <th scope="col">Request</th>
                        <th scope="col">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      @if (node.error?.request) {
                        <tr>
                          <td class="mono">{{ node.error!.request }}</td>
                          <td><span class="pill bad">Lỗi</span></td>
                        </tr>
                      } @else {
                        <tr>
                          <td class="muted" colspan="2">Không có request lỗi được ghi nhận trong bước này.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                }
              </div>
            } @else {
              <div class="empty-inspector">
                <app-empty-state
                  title="Chọn một bước để xem chi tiết"
                  description="Bấm vào một dòng trong cây bên trái để xem lỗi, ảnh chụp, video và trace."
                />
              </div>
            }
          </section>
        </div>
      }
    </div>
  `,
  styles: `
    .run-detail-page {
      display: flex;
      flex-direction: column;
      gap: 16px;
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
    .meta-line {
      margin: 0;
      font-size: 13px;
    }
    .head-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .detail-grid {
      display: grid;
      grid-template-columns: minmax(0, 360px) minmax(0, 1fr);
      gap: 16px;
      align-items: start;
    }
    .tree-panel {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .tree-h {
      padding: 4px 6px 8px;
    }
    .empty-tree {
      margin: 0;
      padding: 8px 6px;
      font-size: 13px;
    }
    .tree-row {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 7px 8px;
      border: none;
      border-radius: 6px;
      font: 400 13px var(--sans);
      color: var(--ink);
      cursor: pointer;
      background: transparent;
      box-sizing: border-box;
    }
    .tree-row.root-row {
      font-weight: 600;
    }
    .tree-row.switch-row {
      color: var(--muted);
    }
    .tree-row.selected {
      background: var(--tint);
    }
    .node-pill {
      height: 20px;
      font-size: 11.5px;
    }
    .node-label {
      flex: 1 1 auto;
      min-width: 0;
      text-align: left;
    }
    .node-dur {
      font-size: 12px;
    }
    .inspector-panel {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .inspector-head {
      padding: 16px 18px 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .tabs-bar {
      display: flex;
      gap: 4px;
      border-bottom: 1px solid var(--line);
      padding: 8px 14px 0;
      flex-wrap: wrap;
    }
    .tab-body {
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .err-pre {
      margin: 0;
      background: var(--bad-soft);
      color: var(--bad);
      border-radius: 8px;
      padding: 12px 14px;
      font-size: 12.5px;
      white-space: pre-wrap;
    }
    .kv-grid {
      display: grid;
      grid-template-columns: 110px minmax(0, 1fr);
      gap: 6px 12px;
      font-size: 13px;
    }
    .empty-tab {
      margin: 0;
      font-size: 13px;
    }
    .media-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .media-box {
      min-height: 120px;
      border: 1px dashed var(--line-2);
      border-radius: 8px;
      background: var(--side);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      text-align: center;
      padding: 12px;
      font-size: 12.5px;
    }
    .trace-desc {
      margin: 0;
      font-size: 13px;
      color: var(--ink-2);
    }
    .trace-link {
      align-self: flex-start;
    }
    .empty-inspector {
      padding: 16px;
    }
  `,
})
export class RunDetailComponent implements OnInit, OnDestroy {
  private readonly api = inject(API_CLIENT);
  private readonly route = inject(ActivatedRoute);

  private eventSource: EventSource | null = null;

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly detail = signal<RunDetail | null>(null);
  readonly selectedNodeId = signal<string | null>(null);
  readonly activeTab = signal<DetailTab>('err');

  readonly flatNodes = computed(() => flattenTree(this.detail()?.tree ?? []));
  readonly selectedNode = computed(() => {
    const id = this.selectedNodeId();
    const list = this.flatNodes();
    if (list.length === 0) return null;
    return list.find((f) => f.node.id === id)?.node ?? list[0]!.node;
  });

  ngOnInit(): void {
    void this.loadData();
  }

  ngOnDestroy(): void {
    this.closeSse();
  }

  async loadData(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? 'RUN-1041';
    this.loading.set(true);
    this.loadError.set(null);
    this.closeSse();
    try {
      const data = await this.api.getRun(id);
      this.detail.set(data);
      const flat = flattenTree(data.tree);
      const firstFailed = flat.find((f) => f.node.status === 'failed');
      this.selectedNodeId.set(firstFailed?.node.id ?? flat[0]?.node.id ?? null);

      if (data.summary.status === 'running' || data.summary.status === 'queued') {
        this.connectRunEvents(data.summary.id);
      }
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được chi tiết lần chạy');
    } finally {
      this.loading.set(false);
    }
  }

  private connectRunEvents(runId: string): void {
    this.closeSse();
    const es = this.api.runEvents(runId);
    this.eventSource = es;
    es.onmessage = (msg: MessageEvent) => {
      try {
        const ev = JSON.parse(String(msg.data)) as RunEvent;
        this.handleRunEvent(ev);
      } catch {
        // ignore malformed event
      }
    };
  }

  private closeSse(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  private handleRunEvent(ev: RunEvent): void {
    const current = this.detail();
    if (!current) return;
    if (ev.type === 'node') {
      const nextTree = upsertNode(current.tree, ev.node);
      this.detail.set({ ...current, tree: nextTree });
      if (!this.selectedNodeId()) {
        this.selectedNodeId.set(ev.node.id);
      }
    } else if (ev.type === 'status') {
      this.detail.set({
        ...current,
        summary: { ...current.summary, status: ev.status },
      });
    } else if (ev.type === 'ended') {
      this.detail.set({ ...current, summary: ev.summary });
      this.closeSse();
    }
  }

  async cancelRun(): Promise<void> {
    const d = this.detail();
    if (!d) return;
    await this.api.cancelRun(d.summary.id);
    this.detail.set({
      ...d,
      summary: { ...d.summary, status: 'cancelled' },
    });
    this.closeSse();
  }

  artifactUrl(runId: string, file: string): string {
    return runArtifactPath(runId, file);
  }

  summaryCountsLabel(d: RunDetail): string {
    const { passed, failed, skipped } = d.summary.counts;
    if (d.summary.status === 'running') return 'Đang chạy';
    if (failed > 0) return `${passed} đạt, ${failed} lỗi`;
    if (skipped > 0) return `${passed} đạt, ${skipped} bỏ qua`;
    return `${passed} đạt`;
  }

  summaryPillClass(d: RunDetail): string {
    if (d.summary.status === 'failed' || d.summary.counts.failed > 0) return 'pill bad';
    if (d.summary.status === 'cancelled') return 'pill neu';
    return 'pill ok';
  }

  nodeStatusText(node: RunNode): string {
    if (node.kind === 'switch') return 'User';
    if (node.status === 'passed') return 'Đạt';
    if (node.status === 'failed') return 'Lỗi';
    if (node.status === 'running') return 'Đang chạy';
    return 'Bỏ qua';
  }

  nodePillClass(node: RunNode): string {
    if (node.kind === 'switch') return 'pill neu';
    if (node.status === 'passed' || node.status === 'running') return 'pill ok';
    if (node.status === 'failed') return 'pill bad';
    return 'pill neu';
  }

  formatMs(ms: number): string {
    const secs = Math.floor(ms / 1000);
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return mins > 0 ? `${mins}m ${rem}s` : `${secs}s`;
  }
}
