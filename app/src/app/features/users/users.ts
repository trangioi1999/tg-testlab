import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import type {
  ImportPreview,
  Revisioned,
  Roles,
  TestUser,
  UserHealth,
  Workflow,
} from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { AppStateService } from '../../shell/app-state.service';
import { EmptyStateComponent, ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

type UsersTab = 'users' | 'roles' | 'import';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="users-page">
      <div class="page-head">
        <div>
          <h1>Test users và roles</h1>
          <p class="muted subtitle">
            User theo từng môi trường, role dùng trong workflow. Mật khẩu nằm trong <span class="mono">secrets.enc.yaml</span>, đã mã hóa.
          </p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn" [disabled]="checkingAll()" (click)="checkAllUsers()">
            {{ checkingAll() ? 'Đang kiểm tra...' : 'Kiểm tra đăng nhập tất cả' }}
          </button>
          <button type="button" class="btn btn-p" (click)="activeTab.set('import')">
            Import CSV hoặc Excel
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Phần" class="tabs-bar">
        <button
          type="button"
          role="tab"
          class="tab"
          [attr.aria-selected]="activeTab() === 'users'"
          (click)="activeTab.set('users')"
        >
          Users trên {{ envLabel() }}
        </button>
        <button
          type="button"
          role="tab"
          class="tab"
          [attr.aria-selected]="activeTab() === 'roles'"
          (click)="activeTab.set('roles')"
        >
          Roles theo môi trường
        </button>
        <button
          type="button"
          role="tab"
          class="tab"
          [attr.aria-selected]="activeTab() === 'import'"
          (click)="activeTab.set('import')"
        >
          Import
        </button>
      </div>

      @if (loading()) {
        <app-loading-skeleton label="Đang tải danh sách test users" />
      } @else if (loadError()) {
        <app-error-state [message]="loadError()!" (retry)="loadData()" />
      } @else {
        @if (actionMessage()) {
          <div class="pill ok" role="status">{{ actionMessage() }}</div>
        }

        @if (activeTab() === 'users') {
          @if (users().length === 0) {
            <app-empty-state
              title="Chưa có test user nào"
              description="Import file CSV/Excel hoặc thêm user để chạy workflow trên môi trường này."
              actionLabel="Import CSV hoặc Excel"
              (action)="activeTab.set('import')"
            />
          } @else {
            <div class="panel table-wrap">
              <table class="t">
                <thead>
                  <tr>
                    <th scope="col">Username</th>
                    <th scope="col">Tên hiển thị</th>
                    <th scope="col">Đang làm role</th>
                    <th scope="col">SA mặc định</th>
                    <th scope="col">Thuộc tính</th>
                    <th scope="col">Mật khẩu</th>
                    <th scope="col">Đăng nhập</th>
                    <th scope="col"><span class="sr-only">Thao tác</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (u of users(); track u.data.username) {
                    <tr>
                      <td class="mono">{{ u.data.username }}</td>
                      <td>{{ u.data.displayName }}</td>
                      <td>{{ rolesForUser(u.data.username) }}</td>
                      <td>{{ u.data.defaultContext ?? 'Mặc định' }}</td>
                      <td class="mono muted attr-cell">{{ formatAttributes(u.data.attributes) }}</td>
                      <td class="mono">••••••</td>
                      <td>
                        <span [class]="healthPillClass(u.data.username)">
                          {{ healthLabel(u.data.username) }}
                        </span>
                      </td>
                      <td class="action-cell">
                        <button
                          type="button"
                          class="btn btn-sm"
                          (click)="checkSingleUser(u.data.username)"
                        >
                          Kiểm tra
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        }

        @if (activeTab() === 'roles') {
          @if (roleNames().length === 0) {
            <app-empty-state
              title="Chưa có role nào"
              description="Cấu hình mapping role sang username theo từng môi trường."
            />
          } @else {
            <div class="panel table-wrap">
              <table class="t">
                <thead>
                  <tr>
                    <th scope="col">Role</th>
                    <th scope="col">Dev</th>
                    <th scope="col">Staging</th>
                    <th scope="col">UAT</th>
                    <th scope="col">Dùng trong</th>
                  </tr>
                </thead>
                <tbody>
                  @for (roleName of roleNames(); track roleName) {
                    <tr>
                      <td class="role-name">{{ roleName }}</td>
                      <td>
                        <select
                          class="f mono role-select"
                          [attr.aria-label]="'User Dev cho ' + roleName"
                          [value]="roleMapping(roleName, 'dev')"
                          (change)="onRoleMappingChange(roleName, 'dev', $event)"
                        >
                          <option value="">Chưa gán</option>
                          @if (roleMapping(roleName, 'dev')) {
                            <option [value]="roleMapping(roleName, 'dev')">
                              {{ roleMapping(roleName, 'dev') }}
                            </option>
                          }
                        </select>
                      </td>
                      <td>
                        <select
                          class="f mono role-select"
                          [attr.aria-label]="'User Staging cho ' + roleName"
                          [value]="roleMapping(roleName, 'staging')"
                          (change)="onRoleMappingChange(roleName, 'staging', $event)"
                        >
                          <option value="">Chưa gán</option>
                          @if (roleMapping(roleName, 'staging')) {
                            <option [value]="roleMapping(roleName, 'staging')">
                              {{ roleMapping(roleName, 'staging') }}
                            </option>
                          }
                        </select>
                      </td>
                      <td>
                        <select
                          class="f mono role-select"
                          [class.cell-unhealthy]="isUnhealthy(roleMapping(roleName, 'uat'))"
                          [attr.data-unhealthy]="isUnhealthy(roleMapping(roleName, 'uat')) ? 'true' : null"
                          [attr.aria-label]="'User UAT cho ' + roleName"
                          [value]="roleMapping(roleName, 'uat')"
                          (change)="onRoleMappingChange(roleName, 'uat', $event)"
                        >
                          <option value="">Chưa gán</option>
                          @for (u of users(); track u.data.username) {
                            <option [value]="u.data.username">{{ u.data.username }}</option>
                          }
                        </select>
                      </td>
                      <td class="muted">{{ workflowUsageCount(roleName) }} workflow</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="muted roles-hint">
              Workflow chỉ gọi role. Đổi môi trường thì TestLab lấy user tương ứng ở cột đó.
            </p>
          }
        }

        @if (activeTab() === 'import') {
          <section class="panel import-panel" aria-labelledby="imp-h">
            <div class="import-head">
              <div>
                <h2 id="imp-h">
                  {{ importFileName() ? 'Xem trước file ' + importFileName() : 'Import danh sách user' }}
                </h2>
                <p class="muted import-sub">
                  Chọn file CSV hoặc Excel (.xlsx) gồm các cột username, displayName, role, password.
                </p>
              </div>
              <label class="btn">
                Chọn file CSV hoặc Excel
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  class="sr-only"
                  aria-label="Chọn file CSV hoặc Excel"
                  (change)="onImportFile($event)"
                />
              </label>
            </div>

            @if (importError()) {
              <app-error-state title="Không đọc được file" [message]="importError()!" (retry)="clearImport()" />
            } @else if (importPreview(); as preview) {
              <div class="preview-meta muted">
                {{ preview.rows.length }} dòng: {{ importOkCount() }} hợp lệ, {{ importDupCount() }} trùng, {{ importErrCount() }} lỗi
              </div>
              <div class="table-wrap">
                <table class="t">
                  <thead>
                    <tr>
                      <th scope="col">Dòng</th>
                      <th scope="col">Username</th>
                      <th scope="col">Role</th>
                      <th scope="col">Môi trường</th>
                      <th scope="col">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of preview.rows; track row.row) {
                      <tr>
                        <td class="num muted">{{ row.row }}</td>
                        <td class="mono">{{ row.username }}</td>
                        <td>{{ row.role }}</td>
                        <td>{{ envLabel() }}</td>
                        <td>
                          <span
                            class="pill"
                            [class.ok]="row.result === 'ok'"
                            [class.warn]="row.result === 'duplicate'"
                            [class.bad]="row.result === 'error'"
                          >
                            {{ row.result === 'ok' ? 'Hợp lệ' : row.message ?? row.result }}
                          </span>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <div class="import-footer">
                <button type="button" class="btn" (click)="clearImport()">Hủy</button>
                <button
                  type="button"
                  class="btn btn-p"
                  [disabled]="importOkCount() === 0 || committingImport()"
                  (click)="commitImport()"
                >
                  Thêm {{ importOkCount() }} user hợp lệ
                </button>
              </div>
            } @else {
              <p class="muted import-empty">Chưa chọn file nào.</p>
            }
          </section>
        }
      }
    </div>
  `,
  styles: `
    .users-page {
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
    .tabs-bar {
      display: flex;
      gap: 4px;
      border-bottom: 1px solid var(--line);
    }
    .table-wrap {
      overflow-x: auto;
    }
    .attr-cell {
      font-size: 12px;
    }
    .action-cell {
      white-space: nowrap;
      text-align: right;
    }
    .role-name {
      font-weight: 600;
    }
    .role-select {
      height: 32px;
      font-size: 12.5px;
    }
    .cell-unhealthy {
      border-color: var(--bad);
      color: var(--bad);
    }
    .roles-hint {
      margin: 0;
      font-size: 13px;
    }
    .import-panel {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .import-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .import-sub {
      margin: 4px 0 0;
      font-size: 13px;
    }
    .preview-meta {
      font-size: 13px;
    }
    .import-footer {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      flex-wrap: wrap;
    }
    .import-empty {
      margin: 0;
      font-size: 13.5px;
    }
  `,
})
export class UsersComponent implements OnInit {
  private readonly api = inject(API_CLIENT);
  private readonly appState = inject(AppStateService);

  readonly activeTab = signal<UsersTab>('users');
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly actionMessage = signal<string | null>(null);

  readonly users = signal<Revisioned<TestUser>[]>([]);
  readonly rolesRev = signal<Revisioned<Roles> | null>(null);
  readonly workflows = signal<Workflow[]>([]);
  readonly healthMap = signal<Record<string, UserHealth>>({});
  readonly checkingAll = signal(false);

  readonly importFileName = signal<string | null>(null);
  readonly importPreview = signal<ImportPreview | null>(null);
  readonly importError = signal<string | null>(null);
  readonly committingImport = signal(false);

  readonly envId = computed(() => this.appState.selectedEnv() || 'uat');
  readonly envLabel = computed(() => {
    const id = this.envId();
    return this.appState.environments().find((e) => e.id === id)?.name ?? id.toUpperCase();
  });
  readonly roleNames = computed(() => Object.keys(this.rolesRev()?.data.roles ?? {}));
  readonly importOkCount = computed(
    () => this.importPreview()?.rows.filter((r) => r.result === 'ok').length ?? 0,
  );
  readonly importDupCount = computed(
    () => this.importPreview()?.rows.filter((r) => r.result === 'duplicate').length ?? 0,
  );
  readonly importErrCount = computed(
    () => this.importPreview()?.rows.filter((r) => r.result === 'error').length ?? 0,
  );

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [usersRes, rolesRes, wfsRes] = await Promise.all([
        this.api.listUsers(this.envId()),
        this.api.getRoles(),
        this.api.listWorkflows(),
      ]);
      this.users.set(usersRes.items);
      this.rolesRev.set(rolesRes);
      this.workflows.set(wfsRes.items.map((w) => w.data));
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được danh sách users');
    } finally {
      this.loading.set(false);
    }
  }

  async checkAllUsers(): Promise<void> {
    if (this.checkingAll()) return;
    this.checkingAll.set(true);
    try {
      const env = this.envId();
      const entries = await Promise.all(
        this.users().map(async (u) => {
          const health = await this.api.checkUser(env, u.data.username);
          return [u.data.username, health] as const;
        }),
      );
      this.healthMap.update((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    } finally {
      this.checkingAll.set(false);
    }
  }

  async checkSingleUser(username: string): Promise<void> {
    const health = await this.api.checkUser(this.envId(), username);
    this.healthMap.update((prev) => ({ ...prev, [username]: health }));
  }

  rolesForUser(username: string): string {
    const roles = this.rolesRev()?.data.roles ?? {};
    const env = this.envId();
    const matched = Object.entries(roles)
      .filter(([, envMap]) => envMap[env] === username)
      .map(([role]) => role);
    return matched.length > 0 ? matched.join(', ') : '—';
  }

  formatAttributes(attrs: Record<string, string>): string {
    const entries = Object.entries(attrs);
    if (entries.length === 0) return '—';
    return entries.map(([k, v]) => `${k}: ${v}`).join(', ');
  }

  healthLabel(username: string): string {
    const h = this.healthMap()[username];
    if (!h || h.status === 'unchecked') return 'Chưa kiểm tra';
    if (h.status === 'ok') return 'OK';
    if (h.message) return h.message;
    if (h.status === 'locked') return 'Tài khoản bị khóa';
    if (h.status === 'no_sa') return 'Thiếu Service Agreement';
    return 'Đăng nhập lỗi';
  }

  healthPillClass(username: string): string {
    const h = this.healthMap()[username];
    if (!h || h.status === 'unchecked') return 'pill neu';
    if (h.status === 'ok') return 'pill ok';
    if (h.status === 'no_sa') return 'pill warn';
    return 'pill bad';
  }

  isUnhealthy(username: string): boolean {
    if (!username) return false;
    const h = this.healthMap()[username];
    return Boolean(h && h.status !== 'ok' && h.status !== 'unchecked');
  }

  roleMapping(roleName: string, env: string): string {
    return this.rolesRev()?.data.roles[roleName]?.[env] ?? '';
  }

  async onRoleMappingChange(roleName: string, env: string, event: Event): Promise<void> {
    const rev = this.rolesRev();
    if (!rev) return;
    const username = (event.target as HTMLSelectElement).value;
    const nextRoles: Roles = {
      roles: {
        ...rev.data.roles,
        [roleName]: {
          ...(rev.data.roles[roleName] ?? {}),
          ...(username ? { [env]: username } : {}),
        },
      },
    };
    if (!username) {
      delete nextRoles.roles[roleName]![env];
    }
    const saved = await this.api.saveRoles(nextRoles, rev.revision);
    this.rolesRev.set(saved);
    this.actionMessage.set(`Đã lưu role ${roleName}`);
  }

  workflowUsageCount(roleName: string): number {
    return this.workflows().filter((w) =>
      Object.values(w.actors).some((a) => a.role === roleName),
    ).length;
  }

  async onImportFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.importFileName.set(file.name);
    this.importError.set(null);
    try {
      const preview = await this.api.previewUserImport(this.envId(), file);
      this.importPreview.set(preview);
    } catch (err: unknown) {
      this.importError.set(err instanceof Error ? err.message : 'Không đọc được file import');
    }
  }

  async commitImport(): Promise<void> {
    const preview = this.importPreview();
    if (!preview) return;
    this.committingImport.set(true);
    try {
      const res = await this.api.commitUserImport(this.envId(), preview.previewId);
      this.actionMessage.set(`Đã thêm ${res.added} user hợp lệ`);
      this.clearImport();
      await this.loadData();
      this.activeTab.set('users');
    } catch (err: unknown) {
      this.importError.set(err instanceof Error ? err.message : 'Không import được users');
    } finally {
      this.committingImport.set(false);
    }
  }

  clearImport(): void {
    this.importPreview.set(null);
    this.importFileName.set(null);
    this.importError.set(null);
  }
}
