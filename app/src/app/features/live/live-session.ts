import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { LiveEvent, Workflow } from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { AppStateService } from '../../shell/app-state.service';
import { ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

interface ActionRow {
  t: number;
  actLabel: string;
  locator: string;
  fragile: boolean;
  detail: string;
}

interface ApiCaptureRow {
  method: string;
  path: string;
  status: number;
}

@Component({
  selector: 'app-live-session',
  standalone: true,
  imports: [RouterLink, LoadingSkeletonComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="live-page">
      @if (loading()) {
        <app-loading-skeleton label="Đang khởi tạo phiên ghi trực tiếp" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="initSession()" />
      } @else if (workflow(); as wf) {
        <nav aria-label="Breadcrumb" class="breadcrumb">
          <a routerLink="/workflows">Workflows</a>
          <span class="muted"> / <a [routerLink]="['/workflows', wf.id]">{{ wf.name }}</a> / Live session</span>
        </nav>

        <div class="live-head">
          <div class="title-row">
            <h1>Ghi lại: {{ wf.name }}</h1>
            <span class="pill" [class.bad]="recording()" [class.neu]="!recording()">
              {{ recording() ? 'Đang ghi' : 'Tạm dừng' }}
            </span>
          </div>
          <div class="head-actions">
            <button type="button" class="btn" (click)="toggleRecording()">
              {{ recording() ? 'Tạm dừng ghi' : 'Tiếp tục ghi' }}
            </button>
            <button type="button" class="btn btn-p" (click)="finishAndReview()">
              Kết thúc và làm sạch bằng AI
            </button>
          </div>
        </div>

        <p class="muted intro-note">
          Chromium đang mở trên máy bạn, ở chế độ một cửa sổ. Bấm vào một bước để TestLab chuyển sang user của bước đó, rồi thao tác trong cửa sổ Chromium.
        </p>

        @if (sseDisconnected()) {
          <div class="sse-error" role="alert">
            <span>Mất kết nối luồng sự kiện từ phiên ghi.</span>
            <button type="button" class="btn btn-sm" (click)="reconnectSse()">Kết nối lại</button>
          </div>
        }

        <div class="live-grid">
          <section class="panel steps-col" aria-labelledby="st-h">
            <h2 id="st-h" class="col-h">Các bước</h2>
            @for (step of wf.steps; track step.id; let i = $index) {
              <button
                type="button"
                class="step-item"
                [class.selected]="currentStepIndex() === i"
                [attr.aria-pressed]="currentStepIndex() === i"
                (click)="selectStep(i)"
              >
                <span class="step-item-top">
                  <span class="step-item-name">{{ i + 1 }}. {{ step.name }}</span>
                  <span
                    class="pill"
                    [class.ok]="i <= currentStepIndex()"
                    [class.neu]="i > currentStepIndex()"
                  >
                    {{ i < currentStepIndex() ? 'Đã ghi' : i === currentStepIndex() ? 'Đang ghi' : 'Chưa ghi' }}
                  </span>
                </span>
                <span class="mono step-item-actor">
                  {{ step.actor }}{{ wf.actors[step.actor]?.context ? ', ' + wf.actors[step.actor]?.context : '' }}
                </span>
              </button>
            }

            <div class="step-controls">
              <button type="button" class="btn ctrl-btn" (click)="switchToCurrentActor()">
                Chuyển sang user của bước này
              </button>
              <button type="button" class="btn ctrl-btn" (click)="nextStep()">
                Bước tiếp theo
              </button>
              <button type="button" class="btn ctrl-btn" (click)="autoRunCurrentStep()">
                Để Playwright tự chạy bước này
              </button>
            </div>
          </section>

          <section class="panel events-col" aria-labelledby="ev-h">
            <div class="events-head">
              <h2 id="ev-h">Thao tác ghi được ở bước {{ currentStepIndex() + 1 }}</h2>
              <span class="muted hint-small">Locator dễ vỡ được tô vàng, AI sẽ đề xuất thay</span>
            </div>

            @if (actions().length === 0) {
              <p class="muted empty-events">Chưa ghi được thao tác nào. Hãy thao tác trên cửa sổ Chromium.</p>
            } @else {
              <ol class="events-list">
                @for (ev of actions(); track $index) {
                  <li class="event-row">
                    <span class="mono muted num ev-time">{{ formatTime(ev.t) }}</span>
                    <span class="ev-act">{{ ev.actLabel }}</span>
                    <span class="ev-loc-col">
                      <code
                        class="mono loc-code"
                        [class.loc-fragile]="ev.fragile"
                        data-action-locator
                      >{{ ev.locator }}</code>
                      @if (ev.detail) {
                        <span class="muted ev-detail">{{ ev.detail }}</span>
                      }
                    </span>
                  </li>
                }
              </ol>
            }
          </section>

          <div class="right-col">
            <section class="panel side-panel" aria-labelledby="who-h">
              <h2 id="who-h">Phiên hiện tại</h2>
              <div class="kv-grid">
                <span class="muted">User</span>
                <span class="mono">{{ activeUsername() || '—' }}</span>
                <span class="muted">SA</span>
                <span>{{ activeContext() || 'Mặc định' }}</span>
                <span class="muted">Màn hình</span>
                <span class="mono">{{ activeRoute() || '—' }}</span>
                <span class="muted">Remote</span>
                <span class="mono">{{ activeRemote() || '—' }}</span>
              </div>
            </section>

            <section class="panel side-panel" aria-labelledby="net-h">
              <h2 id="net-h">API bắt được</h2>
              @if (capturedApis().length === 0) {
                <span class="muted empty-events">Chưa có request API nào.</span>
              } @else {
                @for (req of capturedApis(); track $index) {
                  <div class="api-row">
                    <span class="mono api-method">{{ req.method }}</span>
                    <span class="mono api-path">{{ req.path }}</span>
                    <span class="pill" [class.ok]="req.status < 400" [class.bad]="req.status >= 400">
                      {{ req.status }}
                    </span>
                  </div>
                }
              }
            </section>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .live-page {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .breadcrumb {
      font-size: 13px;
    }
    .live-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .head-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .intro-note {
      margin: -6px 0 0;
      font-size: 13px;
    }
    .sse-error {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-radius: 10px;
      border: 1px solid var(--bad);
      background: var(--bad-soft);
      color: var(--bad);
      font-size: 13.5px;
    }
    .live-grid {
      display: grid;
      grid-template-columns: minmax(0, 300px) minmax(0, 1fr) minmax(0, 320px);
      gap: 16px;
      align-items: start;
    }
    .steps-col {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .col-h {
      padding: 2px 4px 4px;
    }
    .step-item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      width: 100%;
      text-align: left;
      padding: 10px 12px;
      border-radius: 8px;
      font: 13.5px var(--sans);
      color: var(--ink);
      cursor: pointer;
      border: 1px solid var(--line);
      background: var(--surface);
    }
    .step-item.selected {
      border-color: var(--accent-bright);
      background: var(--tint);
    }
    .step-item-top {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      width: 100%;
    }
    .step-item-name {
      font-weight: 600;
    }
    .step-item-actor {
      font-size: 12px;
      color: var(--ink-2);
    }
    .step-controls {
      display: flex;
      flex-direction: column;
      gap: 8px;
      border-top: 1px solid var(--line);
      padding-top: 10px;
      margin-top: 4px;
    }
    .ctrl-btn {
      justify-content: center;
    }
    .events-col {
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .events-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .hint-small {
      font-size: 12.5px;
    }
    .empty-events {
      margin: 0;
      font-size: 13px;
    }
    .events-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
    }
    .event-row {
      display: grid;
      grid-template-columns: 52px 76px minmax(0, 1fr);
      gap: 10px;
      align-items: baseline;
      padding: 9px 0;
      border-top: 1px solid var(--line);
    }
    .ev-time {
      font-size: 12px;
    }
    .ev-act {
      font-size: 13px;
      font-weight: 500;
    }
    .ev-loc-col {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .loc-code {
      font-size: 12px;
      color: var(--ink-2);
      background: var(--side);
      padding: 2px 6px;
      border-radius: 4px;
      overflow-wrap: anywhere;
      align-self: flex-start;
    }
    .loc-code.loc-fragile {
      color: var(--warn);
      background: var(--warn-soft);
    }
    .ev-detail {
      font-size: 12.5px;
    }
    .right-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .side-panel {
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .kv-grid {
      display: grid;
      grid-template-columns: 96px minmax(0, 1fr);
      gap: 6px 10px;
      font-size: 13px;
    }
    .api-row {
      display: flex;
      gap: 8px;
      align-items: baseline;
      padding: 6px 0;
      border-top: 1px solid var(--line);
      font-size: 12.5px;
    }
    .api-method {
      font-weight: 600;
      width: 40px;
      flex: none;
    }
    .api-path {
      flex: 1 1 auto;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class LiveSessionComponent implements OnInit, OnDestroy {
  private readonly api = inject(API_CLIENT);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly appState = inject(AppStateService);

  private eventSource: EventSource | null = null;

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly workflow = signal<Workflow | null>(null);
  readonly sessionId = signal<string | null>(null);

  readonly currentStepIndex = signal(1);
  readonly recording = signal(true);
  readonly sseDisconnected = signal(false);

  readonly actions = signal<ActionRow[]>([]);
  readonly capturedApis = signal<ApiCaptureRow[]>([]);
  readonly activeUsername = signal('');
  readonly activeContext = signal('');
  readonly activeRoute = signal('');
  readonly activeRemote = signal('');

  readonly currentStep = computed(() => {
    const wf = this.workflow();
    if (!wf) return null;
    return wf.steps[this.currentStepIndex()] ?? wf.steps[0] ?? null;
  });

  ngOnInit(): void {
    void this.initSession();
  }

  ngOnDestroy(): void {
    this.closeSse();
  }

  async initSession(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? 'huy-lenh-thanh-toan';
    this.loading.set(true);
    this.loadError.set(null);
    this.closeSse();
    try {
      const wfRev = await this.api.getWorkflow(id);
      this.workflow.set(wfRev.data);
      this.currentStepIndex.set(wfRev.data.steps.length > 1 ? 1 : 0);

      const env = this.appState.selectedEnv() || 'uat';
      const { sessionId } = await this.api.startLive(wfRev.data.id, env);
      this.sessionId.set(sessionId);
      this.connectSse(sessionId);
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không khởi tạo được phiên ghi');
    } finally {
      this.loading.set(false);
    }
  }

  reconnectSse(): void {
    const sid = this.sessionId();
    if (!sid) return;
    this.sseDisconnected.set(false);
    this.connectSse(sid);
  }

  private connectSse(sessionId: string): void {
    this.closeSse();
    const es = this.api.liveEvents(sessionId);
    this.eventSource = es;

    es.onmessage = (msg: MessageEvent) => {
      try {
        const parsed = JSON.parse(String(msg.data)) as LiveEvent;
        this.handleLiveEvent(parsed);
      } catch {
        // ignore malformed SSE payload
      }
    };

    es.onerror = () => {
      this.sseDisconnected.set(true);
    };
  }

  private closeSse(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  private handleLiveEvent(ev: LiveEvent): void {
    if (ev.type === 'switched') {
      this.activeUsername.set(ev.username);
      this.activeContext.set(ev.context ?? '');
    } else if (ev.type === 'action') {
      this.actions.update((list) => [
        ...list,
        {
          t: ev.t,
          actLabel: this.actToLabel(ev.act),
          locator: ev.locator,
          fragile: ev.fragile,
          detail: ev.value ?? ev.label ?? '',
        },
      ]);
    } else if (ev.type === 'api') {
      this.capturedApis.update((list) => [
        ...list,
        { method: ev.method, path: ev.path, status: ev.status },
      ]);
    } else if (ev.type === 'route') {
      this.activeRoute.set(ev.path);
      if (ev.remote) {
        this.activeRemote.set(ev.remote);
      }
    } else if (ev.type === 'error') {
      this.sseDisconnected.set(true);
    }
  }

  async selectStep(index: number): Promise<void> {
    this.currentStepIndex.set(index);
    const sid = this.sessionId();
    if (!sid) return;
    await this.api.liveCommand(sid, { type: 'gotoStep', index });
  }

  async switchToCurrentActor(): Promise<void> {
    const step = this.currentStep();
    const sid = this.sessionId();
    if (!step || !sid) return;
    await this.api.liveCommand(sid, { type: 'switch', actor: step.actor });
  }

  async nextStep(): Promise<void> {
    const wf = this.workflow();
    if (!wf) return;
    const nextIdx = Math.min(wf.steps.length - 1, this.currentStepIndex() + 1);
    await this.selectStep(nextIdx);
  }

  async autoRunCurrentStep(): Promise<void> {
    const sid = this.sessionId();
    if (!sid) return;
    await this.api.liveCommand(sid, { type: 'autoRunStep', index: this.currentStepIndex() });
  }

  async toggleRecording(): Promise<void> {
    const next = !this.recording();
    this.recording.set(next);
    const sid = this.sessionId();
    if (!sid) return;
    await this.api.liveCommand(sid, { type: 'record', on: next });
  }

  async finishAndReview(): Promise<void> {
    const sid = this.sessionId();
    const wf = this.workflow();
    if (sid) {
      await this.api.liveCommand(sid, { type: 'stop' });
    }
    this.closeSse();
    if (wf) {
      await this.router.navigate(['/workflows', wf.id, 'review']);
    }
  }

  formatTime(ms: number): string {
    const totalSec = Math.floor(ms / 1000);
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  private actToLabel(act: 'goto' | 'click' | 'fill' | 'select' | 'check' | 'expect'): string {
    switch (act) {
      case 'goto':
        return 'Mở trang';
      case 'click':
        return 'Bấm';
      case 'fill':
        return 'Gõ';
      case 'select':
        return 'Chọn';
      case 'check':
        return 'Tích chọn';
      case 'expect':
        return 'Thấy';
    }
  }
}
