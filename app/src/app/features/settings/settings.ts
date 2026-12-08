import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import type { Environment, LocalConfig, Project, Revisioned, SessionMode, Status } from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { AppStateService } from '../../shell/app-state.service';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="settings-wrap">
      <div>
        <h1>Cài đặt</h1>
        <p class="muted subtitle">
          Phần dùng chung lưu trong <span class="mono">data/</span> và được commit. Token và đường dẫn trên máy chỉ lưu ở máy này.
        </p>
      </div>

      @if (loading()) {
        <app-loading-skeleton label="Đang tải cài đặt" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else {
        @if (saveMessage()) {
          <div class="pill ok" role="status">{{ saveMessage() }}</div>
        }
        @if (saveError()) {
          <app-error-state title="Không lưu được thay đổi" [message]="saveError()!" (retry)="loadData()" />
        }

        <section class="panel sec-panel" aria-labelledby="c-h">
          <h2 id="c-h" class="sec-h">Kết nối của bạn</h2>

          <div class="conn-row">
            <span class="conn-name">GitLab</span>
            <span class="conn-detail">
              <span class="mono">{{ project()?.gitlab?.baseUrl ?? 'https://gitlab.company.vn' }}</span>
              <span class="muted">
                {{ status()?.gitlab?.ok ? 'Đăng nhập là ' + (status()?.gitlab?.user ?? 'minhanh') : 'Chưa kết nối' }}
              </span>
            </span>
            <span class="conn-actions">
              <span class="pill" [class.ok]="status()?.gitlab?.ok" [class.bad]="!status()?.gitlab?.ok">
                {{ status()?.gitlab?.ok ? 'Kết nối được' : 'Lỗi kết nối' }}
              </span>
              <button type="button" class="btn btn-sm" (click)="openTokenEditor('gitlab')">Đổi token</button>
            </span>
          </div>

          <div class="conn-row">
            <span class="conn-name">Jira</span>
            <span class="conn-detail">
              <span class="mono">
                {{ project()?.jira?.baseUrl ?? 'https://jira.company.vn' }} ({{ project()?.jira?.deployment === 'cloud' ? 'Cloud' : 'Server' }})
              </span>
              <span class="muted">
                Personal access token, project {{ (project()?.jira?.projectKeys ?? ['BPA']).join(', ') }}
              </span>
            </span>
            <span class="conn-actions">
              <span class="pill" [class.ok]="status()?.jira?.ok" [class.bad]="!status()?.jira?.ok">
                {{ status()?.jira?.ok ? 'Kết nối được' : 'Lỗi kết nối' }}
              </span>
              <button type="button" class="btn btn-sm" (click)="openTokenEditor('jira')">Đổi token</button>
            </span>
          </div>

          <div class="conn-row">
            <span class="conn-name">AI</span>
            <span class="conn-detail">
              <span class="mono">claude CLI trên máy</span>
              <span class="muted">Dùng cho làm sạch code ghi lại và draft test case</span>
            </span>
            <span class="conn-actions">
              <span class="pill" [class.ok]="status()?.ai?.available" [class.warn]="!status()?.ai?.available">
                {{ status()?.ai?.available ? 'Sẵn sàng' : 'Chưa cài' }}
              </span>
              <button type="button" class="btn btn-sm" (click)="recheckStatus()">Kiểm tra</button>
            </span>
          </div>

          @if (editingTokenService(); as svc) {
            <div class="token-editor">
              <label class="token-label">
                Token mới cho {{ svc === 'gitlab' ? 'GitLab' : 'Jira' }}
                <input
                  class="f"
                  type="password"
                  autocomplete="off"
                  [value]="tokenDraft()"
                  (input)="onTokenDraft($event)"
                />
              </label>
              <div class="token-btns">
                <button type="button" class="btn btn-sm btn-p" [disabled]="!tokenDraft().trim()" (click)="saveToken()">
                  Lưu token
                </button>
                <button type="button" class="btn btn-sm" (click)="cancelTokenEditor()">Hủy</button>
              </div>
            </div>
          }
        </section>

        <section class="panel sec-panel" aria-labelledby="e-h">
          <div class="sec-head">
            <h2 id="e-h">Môi trường</h2>
            <button type="button" class="btn btn-sm" (click)="showAddEnv.set(!showAddEnv())">
              Thêm môi trường
            </button>
          </div>

          @if (environments().length === 0) {
            <app-empty-state
              title="Chưa có môi trường nào"
              description="Thêm môi trường đầu tiên để cấu hình URL ứng dụng và Keycloak."
            />
          } @else {
            <div class="table-wrap">
              <table class="t">
                <thead>
                  <tr>
                    <th scope="col">Tên</th>
                    <th scope="col">App origin</th>
                    <th scope="col">Keycloak issuer</th>
                    <th scope="col">Client</th>
                    <th scope="col">Đăng nhập</th>
                    <th scope="col">Cho phép POST, PUT, DELETE</th>
                  </tr>
                </thead>
                <tbody>
                  @for (envRev of environments(); track envRev.data.id) {
                    <tr>
                      <td class="env-name">{{ envRev.data.name }}</td>
                      <td class="mono">{{ stripProto(envRev.data.appOrigin) }}</td>
                      <td class="mono">{{ stripProto(envRev.data.keycloak.issuer) }}</td>
                      <td class="mono">{{ envRev.data.keycloak.clientId }}</td>
                      <td>{{ envRev.data.keycloak.loginMode === 'direct' ? 'Direct grant' : 'Redirect' }}</td>
                      <td>
                        <label class="mut-toggle">
                          <input
                            type="checkbox"
                            class="mut-checkbox"
                            [checked]="envRev.data.allowMutations"
                            [attr.aria-label]="'Cho phép POST, PUT, DELETE trên ' + envRev.data.name"
                            (change)="toggleMutations(envRev, $event)"
                          />
                          {{ envRev.data.allowMutations ? 'Cho phép' : 'Chỉ GET' }}
                        </label>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        <div class="bottom-grid">
          <section class="panel sec-panel" aria-labelledby="g-h">
            <h2 id="g-h">Đồng bộ Git</h2>
            <label class="pref-row">
              Tự kéo thay đổi của team
              <select class="f pref-select">
                <option>Mỗi 5 phút</option>
                <option>Mỗi 15 phút</option>
                <option>Chỉ khi bấm</option>
              </select>
            </label>
            <label class="pref-row">
              Đẩy lên GitLab sau khi lưu
              <select class="f pref-select">
                <option>Khi bấm Đồng bộ</option>
                <option>Ngay khi lưu</option>
              </select>
            </label>
            <span class="muted hint-text">
              Commit với tên {{ appState.currentUser() }}, lấy từ git config của máy.
            </span>
          </section>

          <section class="panel sec-panel" aria-labelledby="r-h">
            <h2 id="r-h">Chạy test</h2>
            <label class="pref-row">
              Chế độ chuyển user mặc định
              <select
                class="f pref-select"
                [value]="localConfig()?.sessionMode ?? 'same-window'"
                (change)="updateSessionMode($event)"
              >
                <option value="same-window">Một cửa sổ (giống người dùng)</option>
                <option value="isolated">Mỗi user một context</option>
              </select>
            </label>
            <label class="pref-row">
              Số worker song song
              <select
                class="f pref-select"
                [value]="localConfig()?.workers ?? 2"
                (change)="updateWorkers($event)"
              >
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="4">4</option>
              </select>
            </label>
            <label class="pref-row">
              Giữ kết quả chạy
              <select
                class="f pref-select"
                [value]="localConfig()?.keepRunsDays ?? 30"
                (change)="updateKeepDays($event)"
              >
                <option value="7">7 ngày</option>
                <option value="30">30 ngày</option>
                <option value="90">90 ngày</option>
              </select>
            </label>
            <span class="muted hint-text">Lưu trong .testlab/local.yaml trên máy này.</span>
          </section>
        </div>
      }
    </div>
  `,
  styles: `
    .settings-wrap {
      display: flex;
      flex-direction: column;
      gap: 18px;
      max-width: 1080px;
      width: 100%;
    }
    .subtitle {
      margin: 4px 0 0;
    }
    .sec-panel {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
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
    .conn-row {
      display: grid;
      grid-template-columns: 140px minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
      padding: 10px 0;
      border-top: 1px solid var(--line);
    }
    .conn-name {
      font-weight: 600;
    }
    .conn-detail {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      font-size: 12.5px;
    }
    .conn-actions {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .token-editor {
      border-top: 1px solid var(--line);
      padding-top: 12px;
      display: flex;
      gap: 12px;
      align-items: flex-end;
      flex-wrap: wrap;
    }
    .token-label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
      font-weight: 500;
      flex: 1 1 280px;
    }
    .token-btns {
      display: flex;
      gap: 8px;
    }
    .table-wrap {
      overflow-x: auto;
    }
    .env-name {
      font-weight: 600;
    }
    .mut-toggle {
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
    }
    .mut-checkbox {
      width: 16px;
      height: 16px;
      accent-color: var(--accent-bright);
    }
    .bottom-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
      gap: 18px;
    }
    .pref-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      font-size: 13.5px;
    }
    .pref-select {
      height: 32px;
    }
    .hint-text {
      font-size: 13px;
    }
  `,
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  readonly appState = inject(AppStateService);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  readonly saveMessage = signal<string | null>(null);

  readonly status = signal<Status | null>(null);
  readonly project = signal<Project | null>(null);
  readonly environments = signal<Revisioned<Environment>[]>([]);
  readonly localConfig = signal<LocalConfig | null>(null);

  readonly editingTokenService = signal<'gitlab' | 'jira' | null>(null);
  readonly tokenDraft = signal('');
  readonly showAddEnv = signal(false);

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    this.saveError.set(null);
    try {
      const [st, proj, envs, local] = await Promise.all([
        this.api.status(),
        this.api.getProject(),
        this.api.listEnvironments(),
        this.api.getLocalConfig(),
      ]);
      this.status.set(st);
      this.project.set(proj.data);
      this.environments.set(envs.items);
      this.localConfig.set(local);
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được cài đặt');
    } finally {
      this.loading.set(false);
    }
  }

  openTokenEditor(service: 'gitlab' | 'jira'): void {
    this.editingTokenService.set(service);
    this.tokenDraft.set('');
  }

  cancelTokenEditor(): void {
    this.editingTokenService.set(null);
    this.tokenDraft.set('');
  }

  onTokenDraft(event: Event): void {
    this.tokenDraft.set((event.target as HTMLInputElement).value);
  }

  async saveToken(): Promise<void> {
    const svc = this.editingTokenService();
    const val = this.tokenDraft().trim();
    if (!svc || !val) return;
    this.saveError.set(null);
    try {
      await this.api.setToken(svc, val);
      this.tokenDraft.set('');
      this.editingTokenService.set(null);
      await this.recheckStatus();
      this.flashSaved('Đã lưu token vào Keychain');
    } catch (err: unknown) {
      this.saveError.set(err instanceof Error ? err.message : 'Không lưu được token');
    }
  }

  async recheckStatus(): Promise<void> {
    try {
      const st = await this.api.status();
      this.status.set(st);
    } catch (err: unknown) {
      this.saveError.set(err instanceof Error ? err.message : 'Không kiểm tra được kết nối');
    }
  }

  async toggleMutations(envRev: Revisioned<Environment>, event: Event): Promise<void> {
    const checked = (event.target as HTMLInputElement).checked;
    const updatedEnv: Environment = { ...envRev.data, allowMutations: checked };
    this.saveError.set(null);
    try {
      const saved = await this.api.saveEnvironment(updatedEnv, envRev.revision);
      this.environments.update((list) =>
        list.map((item) => (item.data.id === saved.data.id ? saved : item)),
      );
      this.flashSaved(`Đã cập nhật môi trường ${saved.data.name}`);
    } catch (err: unknown) {
      this.saveError.set(err instanceof Error ? err.message : 'Không lưu được môi trường');
    }
  }

  async updateSessionMode(event: Event): Promise<void> {
    const mode = (event.target as HTMLSelectElement).value as SessionMode;
    await this.saveLocalPatch({ sessionMode: mode });
  }

  async updateWorkers(event: Event): Promise<void> {
    const workers = Number((event.target as HTMLSelectElement).value);
    await this.saveLocalPatch({ workers });
  }

  async updateKeepDays(event: Event): Promise<void> {
    const keepRunsDays = Number((event.target as HTMLSelectElement).value);
    await this.saveLocalPatch({ keepRunsDays });
  }

  private async saveLocalPatch(patch: Partial<LocalConfig>): Promise<void> {
    const current = this.localConfig();
    if (!current) return;
    try {
      const saved = await this.api.saveLocalConfig({ ...current, ...patch });
      this.localConfig.set(saved);
      this.flashSaved('Đã lưu cấu hình máy');
    } catch (err: unknown) {
      this.saveError.set(err instanceof Error ? err.message : 'Không lưu được cấu hình');
    }
  }

  private flashSaved(msg: string): void {
    this.saveMessage.set(msg);
  }

  stripProto(url: string): string {
    return url.replace(/^https?:\/\//, '');
  }
}
