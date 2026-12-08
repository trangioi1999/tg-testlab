import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Environment, LocalConfig, Project, Status } from '@tg/shared';
import { API_CLIENT } from '../../api/api-client.token';
import { ErrorStateComponent, LoadingSkeletonComponent } from '../../shared/state-views';

interface StepMeta {
  index: number;
  label: string;
  hint: string;
}

const STEPS: StepMeta[] = [
  { index: 0, label: 'GitLab và Jira', hint: 'Token cá nhân' },
  { index: 1, label: 'Repo trên máy', hint: 'Source FE cho AI và impact' },
  { index: 2, label: 'Môi trường', hint: 'Dev, Staging, UAT' },
  { index: 3, label: 'Khóa bí mật', hint: 'Giải mã mật khẩu test user' },
];

@Component({
  selector: 'app-setup',
  standalone: true,
  imports: [RouterLink, LoadingSkeletonComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="setup-page">
      <div class="setup-container">
        <div class="setup-brand">
          <span class="brand-mark">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"></path>
            </svg>
          </span>
          <span class="brand-title">TG TestLab</span>
        </div>

        <div>
          <h1 class="setup-heading">Thiết lập TestLab trên máy này</h1>
          <p class="muted setup-sub">
            Repo đã có cấu hình chung của team. Bạn chỉ cần token của mình, đường dẫn repo trên máy và khóa giải mã mật khẩu.
          </p>
        </div>

        @if (loading()) {
          <app-loading-skeleton label="Đang tải cấu hình khởi tạo" />
        } @else if (loadError()) {
          <app-error-state [message]="loadError()!" (retry)="loadData()" />
        } @else {
          <div class="setup-grid">
            <ol class="stepper">
              @for (s of steps; track s.index) {
                <li>
                  <button
                    type="button"
                    class="step-btn"
                    [class.current]="currentStep() === s.index"
                    [attr.aria-current]="currentStep() === s.index ? 'step' : null"
                    (click)="selectStep(s.index)"
                  >
                    <span
                      class="num step-badge"
                      [class.done]="s.index < currentStep() || passedSteps()[s.index]"
                      [class.current]="currentStep() === s.index && !passedSteps()[s.index]"
                    >
                      {{ s.index < currentStep() || passedSteps()[s.index] ? '✓' : s.index + 1 }}
                    </span>
                    <span class="step-text">
                      <span class="step-label">{{ s.label }}</span>
                      <span class="step-hint">{{ s.hint }}</span>
                    </span>
                  </button>
                </li>
              }
            </ol>

            <section class="panel step-panel">
              @if (currentStep() === 0) {
                <h2 class="step-h">GitLab và Jira</h2>
                <p class="muted step-desc">
                  URL lấy từ <span class="mono">data/project.yaml</span>. Token chỉ lưu trong Keychain của máy này.
                </p>
                <div class="field-grid">
                  <label class="field">
                    GitLab URL
                    <input class="f" [value]="project()?.gitlab?.baseUrl ?? ''" readonly />
                  </label>
                  <label class="field">
                    GitLab token (scope api, read_repository)
                    <input
                      class="f"
                      type="password"
                      autocomplete="off"
                      [placeholder]="status()?.gitlab?.hasToken ? 'Đã lưu trong Keychain (nhập để đổi)' : 'Nhập token mới'"
                      [value]="gitlabToken()"
                      (input)="onInput(gitlabToken, $event)"
                    />
                  </label>
                  <label class="field">
                    Jira URL
                    <input class="f" [value]="project()?.jira?.baseUrl ?? ''" readonly />
                  </label>
                  <label class="field">
                    Jira personal access token
                    <input
                      class="f"
                      type="password"
                      autocomplete="off"
                      [placeholder]="status()?.jira?.hasToken ? 'Đã lưu trong Keychain (nhập để đổi)' : 'Nhập token mới'"
                      [value]="jiraToken()"
                      (input)="onInput(jiraToken, $event)"
                    />
                  </label>
                </div>
                <div class="status-list">
                  <div class="status-row">
                    <span class="pill" [class.ok]="status()?.gitlab?.ok" [class.neu]="!status()?.gitlab?.ok">
                      {{ status()?.gitlab?.ok ? 'Kết nối được' : 'Chưa kiểm tra' }}
                    </span>
                    <span class="status-text">
                      @if (status()?.gitlab?.ok) {
                        GitLab: đăng nhập là {{ status()?.gitlab?.user ?? 'minhanh' }}, thấy {{ project()?.backend?.length ?? 0 }} project trong nhóm
                      } @else {
                        GitLab: chưa nhập token hoặc chưa kiểm tra
                      }
                    </span>
                  </div>
                  <div class="status-row">
                    <span class="pill" [class.ok]="status()?.jira?.ok" [class.neu]="!status()?.jira?.ok">
                      {{ status()?.jira?.ok ? 'Kết nối được' : 'Chưa kiểm tra' }}
                    </span>
                    <span class="status-text">
                      @if (status()?.jira?.ok) {
                        Jira: đăng nhập là {{ status()?.jira?.user ?? 'minhanh' }}
                      } @else {
                        Jira: chưa nhập token
                      }
                    </span>
                  </div>
                </div>
              }

              @if (currentStep() === 1) {
                <h2 class="step-h">Repo trên máy</h2>
                <p class="muted step-desc">
                  Dùng để đọc source MFE khi AI làm sạch test, và để tìm phần bị ảnh hưởng bằng nx affected. Lưu trong <span class="mono">.testlab/local.yaml</span>.
                </p>
                <label class="field">
                  Repo FE ({{ project()?.frontend?.repo ?? 'bpa/bpa-web' }})
                  <input
                    class="f mono"
                    [value]="frontendPath()"
                    (input)="onInput(frontendPath, $event)"
                  />
                </label>
                @if (passedSteps()[1]) {
                  <div class="status-row">
                    <span class="pill ok">Khớp origin</span>
                    <span class="status-text">Đã lưu đường dẫn repo FE trên máy.</span>
                  </div>
                }
                <label class="field">
                  Repo BE (không bắt buộc, OpenAPI được kéo thẳng từ GitLab)
                  <input class="f mono" placeholder="Để trống" [value]="backendPath()" (input)="onInput(backendPath, $event)" />
                </label>
              }

              @if (currentStep() === 2) {
                <h2 class="step-h">Môi trường</h2>
                <p class="muted step-desc">
                  Team đã khai báo {{ environments().length }} môi trường. Kiểm tra máy bạn truy cập được.
                </p>
                <table class="t">
                  <thead>
                    <tr>
                      <th scope="col">Môi trường</th>
                      <th scope="col">App</th>
                      <th scope="col">Keycloak</th>
                      <th scope="col">Đăng nhập</th>
                      <th scope="col">Truy cập</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (e of environments(); track e.id) {
                      <tr>
                        <td>{{ e.name }}</td>
                        <td class="mono">{{ stripProto(e.appOrigin) }}</td>
                        <td class="mono">{{ stripProto(e.keycloak.issuer) }}</td>
                        <td>{{ e.keycloak.loginMode === 'direct' ? 'Direct grant' : 'Redirect' }}</td>
                        <td>
                          <span class="pill" [class.ok]="passedSteps()[2]" [class.neu]="!passedSteps()[2]">
                            {{ passedSteps()[2] ? 'OK' : 'Chưa kiểm tra' }}
                          </span>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              }

              @if (currentStep() === 3) {
                <h2 class="step-h">Khóa giải mã mật khẩu</h2>
                <p class="muted step-desc">
                  Mật khẩu test user trong repo đã được mã hóa. Xin khóa <span class="mono">TESTLAB_KEY</span> từ trưởng nhóm, không gửi qua Git hay chat công khai.
                </p>
                <label class="field">
                  TESTLAB_KEY
                  <input
                    class="f mono"
                    type="password"
                    autocomplete="off"
                    [placeholder]="status()?.secretKey === 'ok' ? 'Đã cấu hình khóa (nhập để đổi)' : 'Dán TESTLAB_KEY vào đây'"
                    [value]="secretKeyInput()"
                    (input)="onInput(secretKeyInput, $event)"
                  />
                </label>
                <div class="status-row">
                  <span
                    class="pill"
                    [class.ok]="status()?.secretKey === 'ok'"
                    [class.warn]="status()?.secretKey === 'missing'"
                    [class.bad]="status()?.secretKey === 'invalid'"
                  >
                    {{
                      status()?.secretKey === 'ok'
                        ? 'Giải mã được'
                        : status()?.secretKey === 'invalid'
                          ? 'Khóa không đúng'
                          : 'Chưa có khóa'
                    }}
                  </span>
                  <span class="status-text">
                    @if (status()?.secretKey === 'ok') {
                      Đã sẵn sàng giải mã mật khẩu của {{ environments().length }} môi trường
                    } @else {
                      Cần nhập khóa để giải mã mật khẩu test user
                    }
                  </span>
                </div>
              }

              @if (checkError()) {
                <div class="inline-err" role="alert">{{ checkError() }}</div>
              }

              <div class="step-footer">
                <button type="button" class="btn" [disabled]="currentStep() === 0" (click)="prevStep()">
                  Quay lại
                </button>
                <div class="footer-right">
                  <button type="button" class="btn" [disabled]="checking()" (click)="checkCurrentStep()">
                    {{ checking() ? 'Đang kiểm tra...' : 'Kiểm tra kết nối' }}
                  </button>
                  @if (currentStep() < 3) {
                    <button
                      type="button"
                      class="btn btn-p"
                      [disabled]="!canProceed()"
                      (click)="nextStep()"
                    >
                      Tiếp tục
                    </button>
                  } @else {
                    <a
                      class="btn btn-p"
                      routerLink="/"
                      [class.disabled-link]="!canProceed()"
                      [attr.aria-disabled]="!canProceed() ? 'true' : null"
                    >
                      Vào TestLab
                    </a>
                  }
                </div>
              </div>
            </section>
          </div>
        }
      </div>
    </main>
  `,
  styles: `
    .setup-page {
      min-height: 100vh;
      background: var(--bg);
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 40px 24px;
      box-sizing: border-box;
    }
    .setup-container {
      width: 100%;
      max-width: 1040px;
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .setup-brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand-mark {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: var(--accent);
      color: var(--on-accent);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .brand-title {
      font-weight: 700;
      font-size: 16px;
    }
    .setup-heading {
      font-size: 26px;
    }
    .setup-sub {
      margin: 6px 0 0;
    }
    .setup-grid {
      display: grid;
      grid-template-columns: minmax(0, 260px) minmax(0, 1fr);
      gap: 24px;
      align-items: start;
    }
    .stepper {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .step-btn {
      display: flex;
      gap: 12px;
      align-items: center;
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      cursor: pointer;
      font: 13.5px var(--sans);
      color: var(--ink);
      border: 1px solid transparent;
      background: transparent;
      text-align: left;
    }
    .step-btn.current {
      border-color: var(--line);
      background: var(--surface);
    }
    .step-badge {
      flex: 0 0 26px;
      height: 26px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 600;
      background: var(--side);
      color: var(--muted);
    }
    .step-badge.done {
      background: var(--accent);
      color: var(--on-accent);
    }
    .step-badge.current {
      background: var(--tint);
      color: var(--accent);
      box-shadow: inset 0 0 0 1px var(--accent-bright);
    }
    .step-text {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .step-label {
      font-weight: 600;
    }
    .step-hint {
      font-size: 12px;
      color: var(--muted);
    }
    .step-panel {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .step-h {
      font-size: 17px;
    }
    .step-desc {
      margin: -8px 0 0;
      font-size: 13px;
    }
    .field-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
      font-weight: 500;
    }
    .status-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .status-row {
      display: flex;
      gap: 10px;
      align-items: center;
    }
    .status-text {
      font-size: 13px;
    }
    .inline-err {
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--bad);
      background: var(--bad-soft);
      color: var(--bad);
      font-size: 13px;
    }
    .step-footer {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      border-top: 1px solid var(--line);
      padding-top: 16px;
      flex-wrap: wrap;
    }
    .footer-right {
      display: flex;
      gap: 8px;
    }
    .disabled-link {
      pointer-events: none;
      opacity: 0.5;
    }
  `,
})
export class SetupComponent implements OnInit {
  private readonly api = inject(API_CLIENT);

  readonly steps = STEPS;
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly currentStep = signal(0);
  readonly checking = signal(false);
  readonly checkError = signal<string | null>(null);

  readonly status = signal<Status | null>(null);
  readonly project = signal<Project | null>(null);
  readonly environments = signal<Environment[]>([]);
  readonly localConfig = signal<LocalConfig | null>(null);

  readonly gitlabToken = signal('');
  readonly jiraToken = signal('');
  readonly frontendPath = signal('');
  readonly backendPath = signal('');
  readonly secretKeyInput = signal('');

  readonly passedSteps = signal<Record<number, boolean>>({
    0: false,
    1: false,
    2: false,
    3: false,
  });

  readonly canProceed = computed(() => Boolean(this.passedSteps()[this.currentStep()]));

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [st, proj, envs, local] = await Promise.all([
        this.api.status(),
        this.api.getProject(),
        this.api.listEnvironments(),
        this.api.getLocalConfig(),
      ]);
      this.status.set(st);
      this.project.set(proj.data);
      this.environments.set(envs.items.map((i) => i.data));
      this.localConfig.set(local);
      this.frontendPath.set(local.frontendPath ?? '');
    } catch (err: unknown) {
      this.loadError.set(err instanceof Error ? err.message : 'Không tải được cấu hình khởi tạo');
    } finally {
      this.loading.set(false);
    }
  }

  onInput(target: ReturnType<typeof signal<string>>, event: Event): void {
    const input = event.target as HTMLInputElement;
    target.set(input.value);
  }

  selectStep(index: number): void {
    this.checkError.set(null);
    this.currentStep.set(index);
  }

  prevStep(): void {
    this.checkError.set(null);
    this.currentStep.update((s) => Math.max(0, s - 1));
  }

  nextStep(): void {
    if (!this.canProceed()) return;
    this.checkError.set(null);
    this.currentStep.update((s) => Math.min(3, s + 1));
  }

  async checkCurrentStep(): Promise<void> {
    this.checking.set(true);
    this.checkError.set(null);
    const step = this.currentStep();
    try {
      if (step === 0) {
        const gl = this.gitlabToken().trim();
        const jr = this.jiraToken().trim();
        if (gl) {
          await this.api.setToken('gitlab', gl);
          this.gitlabToken.set('');
        }
        if (jr) {
          await this.api.setToken('jira', jr);
          this.jiraToken.set('');
        }
        const st = await this.api.status();
        this.status.set(st);
        if (st.gitlab.ok) {
          this.markPassed(0, true);
        } else {
          this.markPassed(0, false);
          this.checkError.set('Chưa kết nối được GitLab. Kiểm tra token và VPN rồi thử lại.');
        }
      } else if (step === 1) {
        const current = this.localConfig();
        if (current) {
          const updated = await this.api.saveLocalConfig({
            ...current,
            frontendPath: this.frontendPath().trim() || undefined,
          });
          this.localConfig.set(updated);
        }
        this.markPassed(1, true);
      } else if (step === 2) {
        const envs = await this.api.listEnvironments();
        this.environments.set(envs.items.map((i) => i.data));
        this.markPassed(2, envs.items.length > 0);
      } else if (step === 3) {
        const key = this.secretKeyInput().trim();
        if (key) {
          await this.api.setSecretKey(key);
          this.secretKeyInput.set('');
        }
        const st = await this.api.status();
        this.status.set(st);
        if (st.secretKey === 'ok') {
          this.markPassed(3, true);
        } else {
          this.markPassed(3, false);
          this.checkError.set('TESTLAB_KEY chưa hợp lệ. Xin lại khóa từ trưởng nhóm.');
        }
      }
    } catch (err: unknown) {
      this.checkError.set(err instanceof Error ? err.message : 'Kiểm tra thất bại');
    } finally {
      this.checking.set(false);
    }
  }

  stripProto(url: string): string {
    return url.replace(/^https?:\/\//, '');
  }

  private markPassed(step: number, ok: boolean): void {
    this.passedSteps.update((prev) => ({ ...prev, [step]: ok }));
  }
}
