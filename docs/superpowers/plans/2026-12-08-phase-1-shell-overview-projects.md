# TG TestLab Phase 1: Shell, Design System, Overview, Projects – Implementation Plan

> **ĐÃ THAY THẾ:** spec mới là [`../specs/2026-12-08-tg-testlab-poc-design.md`](../specs/2026-12-08-tg-testlab-poc-design.md). Plan này không còn dùng.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng Nx workspace, Design System `@tg/ui`, Application Shell (Sidebar, Topbar, routing đủ 23 màn hình), tầng data mock theo repository interface, và hai module hoàn chỉnh là **Overview** và **Projects**. Tất cả chạy thật trên mock data, có đủ Loading, Empty, Error và Success.

**Architecture:** Angular standalone + signals trong Nx monorepo. Feature lib chỉ phụ thuộc repository interface (DI token). Phase này chỉ có `provideMockDataAccess()`, với store in-memory seed từ fixtures đã parse qua Zod, lưu vào localStorage. KPI luôn được derive bằng hàm thuần.

**Tech Stack:** Nx (latest), Angular (latest stable), Tailwind CSS v4, @angular/cdk, lucide-angular, ngx-echarts + echarts, zod, @faker-js/faker, Vitest + @testing-library/angular, Playwright Test + @axe-core/playwright, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-08-tg-testlab-ui-ux-design.md`. Executor phải đọc spec, đặc biệt các mục 5 (kiến trúc), 6 (design system), 7 (shell), 8.1–8.2 (Overview, Projects), 9–10 (contracts, mock data).

## Global Constraints

- TypeScript `strict: true`. ESLint `@typescript-eslint/no-explicit-any: "error"`. Chỉ dùng `unknown` tại biên dữ liệu và phải parse bằng Zod ngay.
- Component: standalone, `ChangeDetectionStrategy.OnPush`, `input()`/`output()`, control flow `@if/@for`, selector prefix `tg-`.
- Module boundaries (spec §5.1): `type:ui` chỉ phụ thuộc `type:util`. `type:feature` không import feature khác. Cấu hình trong `eslint.config.mjs` bằng `@nx/enforce-module-boundaries`.
- Sidebar: nhóm và nhãn **đúng nguyên văn và đúng thứ tự** spec §3: WORKSPACE (Overview, Projects, Source Explorer, API Explorer), AI INTELLIGENCE (AI Workspace, Test Scenario Generator, Test Case Manager), TEST DATA (Data Studio, Data Generator, Data Validation, Data Repository, Data Lifecycle), AUTOMATION (Browser Testing, API Testing, Test Execution, Reports), SETTINGS (AI Providers, Integrations, Configuration).
- Màu dùng token CSS ở spec §6.2. **Purple (`--tg-ai`) chỉ dùng cho nội dung và hành động AI. Gradient chỉ dùng cho logo và nút Ask AI.**
- Số liệu thống kê không bao giờ được hardcode trong fixture hay component. Luôn là hàm thuần trên danh sách thực thể.
- Success rate = `passed / (passed + failed)` của run có `finishedAt` trong 30 ngày, bỏ qua `cancelled` và `running`. Mẫu số bằng 0 thì trả `null` và hiển thị `—`.
- Mock latency mặc định 300–700ms. Trong unit test là 0.
- Copy UI bằng tiếng Anh (spec A3).
- Commit nhỏ sau mỗi task, message dạng conventional commits.

## Review Focus

1. **Tên rất dài và danh sách lớn** (project name 80 ký tự, 200 dòng): phải truncate kèm tooltip, không vỡ layout, bảng phân trang. Test ở Task 6 (data-table) và Task 13 (projects list).
2. **Active project cũ trong localStorage** (id không còn tồn tại hoặc đã archived): store phải trả `null` và hiện empty state "Select a project", không crash. Test ở Task 10.
3. **Một widget Overview lỗi**: chỉ widget đó hiện error-state có Retry, các widget khác vẫn hiển thị. Test ở Task 12.
4. **Wizard bị double-submit hoặc rời trang khi có thay đổi chưa lưu**: chỉ được tạo đúng 1 project, và phải hỏi xác nhận trước khi rời. Test ở Task 14.
5. **Deep link sai** (`/projects/does-not-exist`, `/foo`): phải hiện not-found state có link quay lại, không phải trang trắng. Test ở Task 10 (`**`) và Task 15.

---

## File Structure

```
package.json, nx.json, tsconfig.base.json, eslint.config.mjs, .github/workflows/ci.yml
apps/web/src/
  main.ts, styles.css (import tokens + tailwind)
  app/app.config.ts            # provideRouter, provideMockDataAccess, provideEcharts
  app/app.routes.ts            # shell layout + lazy feature routes + placeholders + **
apps/web-e2e/src/              # shell.spec.ts, overview.spec.ts, projects.spec.ts, a11y.spec.ts
libs/util/src/lib/
  async-state.ts, app-error.ts, async-resource.ts, format.ts, slug.ts
libs/ui/src/lib/
  styles/tokens.css, styles/base.css
  primitives/{button,icon-button,badge,status-pill,card,skeleton,tooltip,kbd,tech-badge,ai-badge}/
  feedback/{async-view,empty-state,error-state,toast,confirm-dialog}/
  layout/{page-header,tabs,filter-bar,section}/
  data/{data-table,key-value-list,stat,chart}/
  forms/{form-field,text-input,textarea,select,combobox,switch,segmented-control,tag-input,stepper}/
  overlay/{dialog,drawer}/
libs/contracts/src/lib/
  ids.ts, project.ts, environment.ts, source.ts, technology.ts, test-case.ts, test-run.ts, system-status.ts
libs/data-access/src/lib/
  repositories/{project,test-run,test-case,system-status}.repository.ts   # abstract classes
  mock/{mock-db.ts,mock-controls.ts,seed/*.ts,mock-*.repository.ts,provide-mock-data-access.ts}
libs/shell/src/lib/
  nav/nav-config.ts, sidebar/, topbar/, layout/, command-palette/, ai-panel/,
  state/{active-project.store.ts,active-environment.store.ts,sidebar.state.ts},
  pages/{planned-page,not-found-page,design-system-page}/
libs/feature-overview/src/lib/{domain,state,ui,pages}/
libs/feature-projects/src/lib/{domain,state,ui,pages}/
```

---

### Task 1: Workspace scaffold & tooling

**Files:**
- Create: toàn bộ workspace Nx ở gốc repo, `apps/web`, `apps/web-e2e`, 7 libs rỗng (`util`, `ui`, `contracts`, `data-access`, `shell`, `feature-overview`, `feature-projects`), `.github/workflows/ci.yml`
- Modify: `eslint.config.mjs` (no-explicit-any, module boundaries), `tsconfig.base.json` (strict)

**Interfaces:**
- Produces: import paths `@tg/util`, `@tg/ui`, `@tg/contracts`, `@tg/data-access`, `@tg/shell`, `@tg/feature-overview`, `@tg/feature-projects`. Tags: `type:util|ui|contracts|data-access|shell|feature`.

- [ ] **Step 1: Tạo workspace trong scratch rồi chép vào repo** (repo đã có `.git` và `docs/`)

```bash
cd "$SCRATCH" && npx create-nx-workspace@latest tg-testlab --preset=angular-monorepo \
  --appName=web --style=css --bundler=esbuild --ssr=false --e2eTestRunner=playwright \
  --unitTestRunner=vitest --nxCloud=skip --packageManager=pnpm --no-interactive
rsync -a --exclude .git "$SCRATCH/tg-testlab/" /home/user/tg-testlab/
```
Nếu flag nào không còn tồn tại thì xem `npx create-nx-workspace@latest --help` và chọn tương đương.

- [ ] **Step 2: Sinh libs.** Angular libs (`ui`, `data-access`, `shell`, `feature-*`) dùng `nx g @nx/angular:library libs/<name> --importPath=@tg/<name> --tags=type:<tag> --unitTestRunner=vitest --prefix=tg`. Libs TS thuần (`util`, `contracts`) dùng `nx g @nx/js:library libs/<name> --importPath=@tg/<name> --tags=type:<tag> --unitTestRunner=vitest --bundler=none`.

- [ ] **Step 3: Cài deps**: `pnpm add @angular/cdk lucide-angular echarts ngx-echarts zod @faker-js/faker` và `pnpm add -D tailwindcss @tailwindcss/postcss @testing-library/angular @testing-library/user-event @axe-core/playwright`.

- [ ] **Step 4: Lint rules.** `@typescript-eslint/no-explicit-any: "error"`. `depConstraints`: `type:ui` → `[type:util]`; `type:contracts` → `[type:util]`; `type:data-access` → `[type:contracts, type:util]`; `type:shell` → `[type:ui, type:data-access, type:contracts, type:util]`; `type:feature` → `[type:ui, type:data-access, type:contracts, type:util, type:shell]`; `type:app` → tất cả.

- [ ] **Step 5: Kiểm tra lint chặn đúng.** Tạm thêm `import '@tg/data-access';` vào một file trong `libs/ui`, chạy `pnpm nx lint ui`. Expected: FAIL với lỗi `enforce-module-boundaries`. Sau đó gỡ dòng import.

- [ ] **Step 6: CI** `.github/workflows/ci.yml`: trên push/PR chạy `pnpm install --frozen-lockfile`, `pnpm nx run-many -t lint test build`, `pnpm exec playwright install --with-deps chromium`, `pnpm nx e2e web-e2e`.

- [ ] **Step 7: Verify.** `pnpm nx run-many -t lint test build` → PASS. `pnpm nx serve web` chạy được ở :4200.

- [ ] **Step 8: Commit** `chore: scaffold nx workspace with angular app and libs`

---

### Task 2: Design tokens, base styles, Tailwind theme

**Files:**
- Create: `libs/ui/src/lib/styles/tokens.css`, `libs/ui/src/lib/styles/base.css`
- Modify: `apps/web/src/styles.css`, `apps/web/src/index.html` (font Inter + JetBrains Mono, tự host qua `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`)
- Test: `libs/ui/src/lib/styles/tokens.spec.ts`

**Interfaces:**
- Produces: toàn bộ biến `--tg-*` ở spec §6.2. Tailwind v4 `@theme` map sang utility: `bg-surface`, `bg-sidebar`, `text-secondary`, `text-muted`, `border-default`, `bg-primary`, `bg-primary-soft`, `text-ai`, `bg-ai-soft`, `bg-success-soft`/`text-success`, (tương tự warning/danger/neutral), `rounded-sm|md|lg`, `shadow-sm|md|lg`, `font-sans` (Inter), `font-mono` (JetBrains Mono).

- [ ] **Step 1: Viết test** để đảm bảo tokens không bị mất khi sửa file:

```ts
import css from './tokens.css?raw';
const required = ['--tg-sidebar-bg: #0B1220','--tg-bg: #F5F7FB','--tg-primary: #4F6BFF','--tg-ai: #7C5CFF',
  '--tg-success: #16A34A','--tg-warning: #D97706','--tg-danger: #DC2626','--tg-radius-md: 10px'];
it.each(required)('defines %s', (decl) => expect(css).toContain(decl));
it('only declares the AI gradient once', () => expect(css.match(/linear-gradient/g)?.length).toBe(1));
```

- [ ] **Step 2: Chạy** `pnpm nx test ui`. Expected: FAIL (chưa có file).
- [ ] **Step 3: Viết `tokens.css`** đúng giá trị spec §6.2 và `base.css` (body `font-size: 14px`, `background: var(--tg-bg)`, `color: var(--tg-text)`, focus ring 2px primary offset 2px trên `:focus-visible`, `prefers-reduced-motion` tắt animation). Trong `styles.css`: `@import "tailwindcss"; @import` tokens và base; khối `@theme` map như phần Interfaces.
- [ ] **Step 4: Chạy test** → PASS. Chạy `pnpm nx build web` → PASS.
- [ ] **Step 5: Commit** `feat(ui): add design tokens and base styles`

---

### Task 3: `@tg/util`: AsyncState, AppError, async resource, formatters

**Files:**
- Create: `libs/util/src/lib/{async-state,app-error,async-resource,format,slug}.ts` và các `*.spec.ts` tương ứng

**Interfaces:**
- Produces:
```ts
export type AsyncState<T> = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: AppError };
export type AppErrorCode = 'NOT_FOUND' | 'NETWORK' | 'VALIDATION' | 'CONFLICT' | 'UNKNOWN';
export interface AppError { code: AppErrorCode; message: string; retryable: boolean }
export class DomainError extends Error { constructor(readonly appError: AppError) }
export function notFound(entity: string, id: string): DomainError;          // retryable false
export function conflict(message: string): DomainError;                     // retryable false
export function toAppError(e: unknown): AppError;                           // DomainError → appError; ZodError → VALIDATION; khác → UNKNOWN retryable true
export interface AsyncResource<T> { state: Signal<AsyncState<T>>; data: Signal<T | null>; reload(): Promise<void>; set(data: T): void }
export function createAsyncResource<T>(loader: () => Promise<T>): AsyncResource<T>; // KHÔNG tự load; caller gọi reload()
export function formatPercent(v: number | null, digits?: number): string;   // null → '—'; 0.914 → '91.4%'
export function formatDelta(pts: number | null): string;                    // 2.1 → '+2.1 pts'; -0.5 → '−0.5 pts'; null → '—'
export function formatDuration(ms: number): string;                         // 192000 → '3m 12s'; 4100 → '4.1s'; 3_720_000 → '1h 2m'
export function relativeTime(iso: string, now: Date): string;               // '<1 min ago' | '12 min ago' | '3 h ago' | '2 d ago' | ngày 'Nov 2'
export function slugify(input: string): string;                             // 'Checkout Web!' → 'checkout-web'; bỏ dấu tiếng Việt: 'Thanh Toán' → 'thanh-toan'
```

- [ ] **Step 1: Viết test**, các assertion chính:

```ts
it('reload goes loading → ready', async () => {
  const r = createAsyncResource(async () => [1]);
  const p = r.reload(); expect(r.state().status).toBe('loading'); await p;
  expect(r.state()).toEqual({ status: 'ready', data: [1] });
});
it('reload maps thrown DomainError to error state', async () => {
  const r = createAsyncResource(async () => { throw notFound('Project', 'x'); });
  await r.reload();
  expect(r.state()).toEqual({ status: 'error', error: { code: 'NOT_FOUND', message: 'Project "x" not found', retryable: false } });
});
it('ignores a stale response when reload is called twice', async () => { /* lần gọi đầu resolve sau lần gọi thứ 2 → state giữ kết quả lần 2 */ });
it('formats', () => {
  expect(formatPercent(null)).toBe('—'); expect(formatPercent(0.914)).toBe('91.4%');
  expect(formatDuration(192000)).toBe('3m 12s'); expect(slugify('Thanh Toán Web')).toBe('thanh-toan-web');
  expect(relativeTime('2026-12-08T09:48:00Z', new Date('2026-12-08T10:00:00Z'))).toBe('12 min ago');
});
```
- [ ] **Step 2: Chạy** `pnpm nx test util` → FAIL.
- [ ] **Step 3: Implement.** `createAsyncResource` dùng `signal()`, có request counter để bỏ qua kết quả cũ. `slugify` dùng `normalize('NFD')`, bỏ dấu kết hợp, `đ` → `d`.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(util): add async state, errors and formatters`

---

### Task 4: UI primitives

**Files:**
- Create: `libs/ui/src/lib/primitives/{button,icon-button,badge,status-pill,card,skeleton,tooltip,kbd,tech-badge,ai-badge}/*.ts` và spec của từng cái

**Interfaces:**
- Produces:
  - `tg-button`: `variant = input<'primary'|'secondary'|'ghost'|'danger'|'ai'>('secondary')`, `size = input<'sm'|'md'>('md')`, `loading = input(false)`, `disabled = input(false)`, `type = input<'button'|'submit'>('button')`. Dùng làm attribute selector `button[tgButton]` để giữ nút native. Khi loading thì `aria-busy="true"`, hiện spinner và chặn click.
  - `tg-icon-button`: `button[tgIconButton]`, `label = input.required<string>()` gán vào `aria-label` và tooltip.
  - `tg-badge`: `tone = input<'neutral'|'primary'|'success'|'warning'|'danger'|'ai'>('neutral')`.
  - `tg-status-pill`: `status = input.required<RunStatus | ComponentHealth>()` với `RunStatus = 'passed'|'failed'|'running'|'queued'|'cancelled'|'flaky'` và `ComponentHealth = 'operational'|'degraded'|'down'`. Luôn render icon **và** chữ. `running` có pulse (tắt khi reduced motion). *(Định nghĩa union này ngay trong `@tg/ui` để ui không phụ thuộc contracts. Contracts dùng cùng giá trị chuỗi.)*
  - `tg-card`: `padding = input<'none'|'md'>('md')`, slot `[card-header]`, `[card-actions]`.
  - `tg-skeleton`: `width`, `height`, `shape = input<'line'|'block'|'circle'>('line')`.
  - `tgTooltip` directive (CDK Overlay): `tgTooltip = input<string>()`, `tgTooltipOnlyWhenTruncated = input(false)`.
  - `tg-kbd`, `tg-tech-badge` (`name`, `version?`), `tg-ai-badge` (purple, icon sparkles, nhãn mặc định `AI`).

- [ ] **Step 1: Viết test** (Testing Library):

```ts
it('button in loading state is busy and does not emit click', async () => {
  const onClick = vi.fn();
  await render(`<button tgButton [loading]="true" (click)="onClick()">Save</button>`, { imports: [ButtonDirective], componentProperties: { onClick } });
  const btn = screen.getByRole('button', { name: /save/i });
  expect(btn).toHaveAttribute('aria-busy', 'true'); await userEvent.click(btn); expect(onClick).not.toHaveBeenCalled();
});
it.each([['passed','Passed'],['failed','Failed'],['degraded','Degraded']])('status pill %s shows text', async (s, text) => {
  await render(StatusPillComponent, { inputs: { status: s } }); expect(screen.getByText(text)).toBeInTheDocument();
});
it('icon button exposes its label', async () => { /* getByRole('button', { name: 'Collapse sidebar' }) */ });
it('tooltip only-when-truncated does not open for short text', async () => { /* scrollWidth <= clientWidth → không có role=tooltip sau hover */ });
```
- [ ] **Step 2: Chạy** `pnpm nx test ui` → FAIL.
- [ ] **Step 3: Implement** theo spec §6.3 (bảng màu trạng thái), chỉ dùng utility hoặc token, không hex trong component.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(ui): add primitives`

---

### Task 5: Feedback components: async-view, empty, error, toast, confirm

**Files:**
- Create: `libs/ui/src/lib/feedback/{async-view,empty-state,error-state,toast,confirm-dialog}/*` và spec

**Interfaces:**
- Consumes: `AsyncState`, `AppError` từ `@tg/util`.
- Produces:
  - `tg-async-view<T>`: `state = input.required<AsyncState<T>>()`, `isEmpty = input<(data: T) => boolean>(() => false)`, `retry = output<void>()`. Content templates: `ng-template[tgLoading]`, `ng-template[tgEmpty]`, `ng-template[tgReady] let-data`. Mặc định loading là 3 dòng skeleton, error là `tg-error-state`. Có `role="status"` và `aria-live="polite"` khi đổi trạng thái.
  - `tg-empty-state`: `icon`, `title`, `description?`, slot `[actions]`.
  - `tg-error-state`: `error = input.required<AppError>()`, `retry = output<void>()`. Nút Retry chỉ hiện khi `error.retryable`.
  - `ToastService` (providedIn root): `success(message: string)`, `error(message: string)`, `info(message: string)`. Tự đóng sau 4s, tối đa 3 toast cùng lúc, có `role="status"`. Component `tg-toast-host` đặt ở shell.
  - `ConfirmService`: `confirm(opts: { title: string; message: string; confirmLabel: string; tone?: 'danger'|'primary'; requireTyping?: string }): Promise<boolean>`.

- [ ] **Step 1: Viết test**:

```ts
it('renders empty template when ready and isEmpty', ...);       // state ready [] + isEmpty arr=>!arr.length → thấy text của tgEmpty
it('renders error with retry only when retryable', ...);        // retryable false → không có button 'Retry'
it('emits retry', ...);
it('toast queue keeps at most 3', ...);                         // gọi 4 lần → 3 element
it('confirm with requireTyping enables confirm only after exact text', ...);
```
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(ui): add async view and feedback components`

---

### Task 6: Layout & data display: page-header, tabs, filter-bar, data-table, key-value-list, stat, chart

**Files:**
- Create: `libs/ui/src/lib/layout/{page-header,tabs,filter-bar,section}/*`, `libs/ui/src/lib/data/{data-table,key-value-list,stat,chart}/*` và spec

**Interfaces:**
- Produces:
  - `tg-page-header`: `title`, `description?`, `breadcrumbs = input<{ label: string; link?: string }[]>([])`, slot `[actions]`, slot `[meta]`.
  - `tg-tabs`: `tabs = input.required<{ id: string; label: string; link: string; badge?: number }[]>()`. Render `routerLink` + `routerLinkActive`, `role="tablist"`.
  - `tg-filter-bar`: slot nội dung + `searchValue = model('')` (debounce 200ms) + `clearable = output<void>()` hiện "Clear filters" khi `active = input(false)`.
  - `tg-data-table<T>`:
    ```ts
    interface ColumnDef<T> { id: string; header: string; cell: (row: T) => string; sortValue?: (row: T) => string | number; width?: string; mono?: boolean; truncate?: boolean }
    rows = input.required<T[]>(); columns = input.required<ColumnDef<T>[]>(); trackBy = input.required<(row: T) => string>();
    pageSize = input(20); rowClick = output<T>();
    ```
    Cột tuỳ biến dùng `ng-template[tgCell]="columnId" let-row`. Sort khi click header (asc → desc → none), có `aria-sort`. Phân trang hiển thị "1–20 of 200". Cell `truncate` dùng `tgTooltipOnlyWhenTruncated`. Hàng focus được và Enter phát `rowClick`.
  - `tg-key-value-list`: `items = input.required<{ label: string; value: string; mono?: boolean }[]>()`.
  - `tg-stat`: `label`, `value: string`, `hint?`, `delta?: { text: string; direction: 'up'|'down'|'flat'; positive: boolean }`. Đây không phải card mà là khối nằm trong card.
  - `tg-chart`: `options = input.required<EChartsCoreOption>()`, `height = input('240px')`. Theme lấy màu từ token qua `getComputedStyle`.

- [ ] **Step 1: Viết test** (gồm Review Focus #1):

```ts
it('sorts by column and sets aria-sort', ...);
it('paginates 200 rows into pages of 20 and shows range', async () => { /* thấy '1–20 of 200'; click Next → '21–40 of 200' */ });
it('truncates long cell text and exposes full text via title/tooltip', async () => {
  const long = 'A'.repeat(80); /* cell có class truncate; hover → tooltip chứa full text */
});
it('Enter on focused row emits rowClick', ...);
it('stat renders positive delta with up icon and success tone', ...);
```
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(ui): add layout and data display components`

---

### Task 7: Forms & overlays: form-field, inputs, select, combobox, switch, segmented, tag-input, stepper, dialog, drawer

**Files:**
- Create: `libs/ui/src/lib/forms/*`, `libs/ui/src/lib/overlay/{dialog,drawer}/*` và spec

**Interfaces:**
- Produces:
  - Mọi control implement `ControlValueAccessor` để dùng được với Reactive Forms.
  - `tg-form-field`: `label`, `hint?`, `error = input<string | null>(null)`, `required = input(false)`. Tự gắn `aria-describedby` và `aria-invalid` cho control con.
  - `tg-text-input` (`type`, `placeholder`, `mono`), `tg-textarea`, `tg-switch`.
  - `tg-select<T>`: `options = input.required<{ value: T; label: string }[]>()`.
  - `tg-combobox<T>`: `options`, `searchable = input(true)`, `emptyText`. Có `role="combobox"`, điều hướng bằng phím ↑↓ Enter Esc.
  - `tg-segmented-control<T>`, `tg-tag-input` (Enter hoặc dấu phẩy để thêm, Backspace để xoá tag cuối, không cho trùng).
  - `tg-stepper`: `steps = input.required<{ id: string; label: string; state: 'todo'|'current'|'done'|'error' }[]>()`, `stepSelect = output<string>()`. Chỉ cho click step `done`.
  - `DialogService.open<C, R>(component: Type<C>, config?: { data?: unknown; width?: string }): DialogRef<R>`, dựa trên CDK Dialog. `DrawerService.open` tương tự, `width: 480 | 720`, mở từ bên phải. Có focus trap, Esc để đóng.

- [ ] **Step 1: Viết test**: form-field hiển thị error và set aria-invalid; combobox lọc theo text gõ và chọn bằng Enter; tag-input bỏ qua tag trùng; stepper không cho chọn step `todo`; dialog trả focus về phần tử kích hoạt sau khi đóng.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(ui): add form controls and overlays`

---

### Task 8: `@tg/contracts`: Zod schemas

**Files:**
- Create: `libs/contracts/src/lib/{ids,source,technology,environment,project,test-case,test-run,system-status}.ts` và `contracts.spec.ts`

**Interfaces:**
- Produces (spec §9). Mỗi schema export `XSchema` và `type X = z.infer<typeof XSchema>`:
```ts
ProjectIdSchema = z.string().min(1).brand<'ProjectId'>()      // tương tự EnvironmentId, TestRunId, TestCaseId
SourceConnectionInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('git'), url: z.string().url(), branch: z.string().min(1), authRef: z.string().optional() }),
  z.object({ kind: z.literal('local'), path: z.string().regex(/^(\/|[A-Za-z]:\\)/, 'Must be an absolute path') }),
  z.object({ kind: z.literal('openapi'), specUrl: z.string().url() }),
])
SourceConnectionSchema = SourceConnectionInputSchema.and(z.object({ status: z.enum(['connected','error','never']), lastSyncedAt: z.string().datetime().nullable() }))
DetectedTechnologySchema = { kind: enum['framework','build','architecture','backend','api-spec','language'], name, version?: string, confidence: number 0..1, evidence: string, source: enum['static','manual'] }
EnvironmentInputSchema = { name: 1..40 chars, baseUrl: url, apiBaseUrl?: url, variables: {key: /^[A-Z_][A-Z0-9_]*$/, value, secret: boolean}[] (key không trùng), isolation: enum['shared','isolated-schema','ephemeral'], isDefault: boolean }
EnvironmentSchema = EnvironmentInputSchema + { id: EnvironmentId }
ProjectTestConfigSchema = { defaultBrowser: enum['chromium','firefox','webkit'], timeoutMs: 1000..600000, retries: 0..5, workers: 1..16 }
ProjectBasicsSchema = { name: 2..80 chars trim, slug: /^[a-z0-9]+(-[a-z0-9]+)*$/ max 48, description: max 500, tags: string[] max 10 }
ProjectDraftSchema = ProjectBasicsSchema + { source: SourceConnectionInput, techStack: DetectedTechnology[], environments: EnvironmentInput[] (min 1, đúng 1 isDefault) }
ProjectSchema = ProjectBasics + { id, status: enum['active','archived'], source: SourceConnection, techStack, environments: Environment[], config: ProjectTestConfig, createdAt, updatedAt }
ProjectUpdateSchema = ProjectBasicsSchema.partial() + { config?: ProjectTestConfig, techStack?, source?: SourceConnectionInput }
TestCaseSummarySchema = { id, key: /^TC-\d{4,}$/, projectId, title, type: enum['functional','api','e2e','boundary','negative','business-rule'], priority: enum['P0','P1','P2','P3'], origin: enum['manual','ai'], reviewStatus: enum['draft','reviewed'], automation: enum['manual','automated'], updatedAt }
TestRunSchema = { id, key: /^RUN-\d{4,}$/, projectId, environmentId, suite, trigger: enum['manual','schedule','ci'], status: enum['queued','running','passed','failed','cancelled'], startedAt, finishedAt: nullable, counts: { passed, failed, skipped, flaky } (int ≥0), datasetRefs: {datasetId: string, version: int ≥1}[] }
SystemComponentStatusSchema = { component: enum['claude','kiro-cli','playwright-runner','playwright-mcp','data-engine'], label, status: enum['operational','degraded','down'], detail, checkedAt }
ConnectionTestResultSchema = { ok: boolean, message: string, latencyMs: number }
DetectionEventSchema = discriminatedUnion('type', [ {type:'step', id, label, status: enum['running','done','skipped']}, {type:'result', technologies: DetectedTechnology[]} ])
```

- [ ] **Step 1: Viết test**:

```ts
it('rejects relative local path', () => expect(SourceConnectionInputSchema.safeParse({ kind: 'local', path: 'src/app' }).success).toBe(false));
it('rejects draft with zero or two default environments', ...);
it('rejects duplicate variable keys', ...);
it('accepts an 80-char name and rejects 81', ...);
it('rejects run counts that are negative', ...);
```
- [ ] **Step 2: Chạy** `pnpm nx test contracts` → FAIL. **Step 3: Implement** (dùng `.superRefine` cho ràng buộc default env và key trùng). **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(contracts): add domain schemas`

---

### Task 9: `@tg/data-access`: repositories, mock db, seed, controls

**Files:**
- Create: `libs/data-access/src/lib/repositories/*.repository.ts`, `libs/data-access/src/lib/mock/{mock-controls,mock-db,provide-mock-data-access}.ts`, `mock/seed/{projects,test-cases,test-runs,system-status,index}.ts`, `mock/mock-{project,test-run,test-case,system-status}.repository.ts` và spec

**Interfaces:**
- Consumes: schemas từ Task 8, `DomainError`/`notFound`/`conflict` từ Task 3.
- Produces:
```ts
export abstract class ProjectRepository {
  abstract list(): Promise<Project[]>;                                   // gồm cả archived; UI tự lọc
  abstract get(id: ProjectId): Promise<Project>;                          // throws notFound
  abstract isSlugAvailable(slug: string, excludeId?: ProjectId): Promise<boolean>;
  abstract create(draft: ProjectDraft): Promise<Project>;                 // parse ProjectDraftSchema; slug trùng → conflict
  abstract update(id: ProjectId, patch: ProjectUpdate): Promise<Project>;
  abstract archive(id: ProjectId): Promise<Project>;
  abstract upsertEnvironment(id: ProjectId, env: EnvironmentInput & { id?: EnvironmentId }): Promise<Project>; // isDefault=true → bỏ default ở env khác
  abstract removeEnvironment(id: ProjectId, envId: EnvironmentId): Promise<Project>; // env default hoặc có run 'running'/'queued' → conflict
  abstract testConnection(source: SourceConnectionInput): Promise<ConnectionTestResult>;
  abstract detectTechnology(source: SourceConnectionInput): AsyncIterable<DetectionEvent>;
}
export abstract class TestRunRepository { abstract list(q?: { projectId?: ProjectId; since?: string; limit?: number }): Promise<TestRun[]> } // sort startedAt desc
export abstract class TestCaseRepository { abstract list(q?: { projectId?: ProjectId }): Promise<TestCaseSummary[]> }
export abstract class SystemStatusRepository { abstract list(): Promise<SystemComponentStatus[]> }

export type MockOperation = `${'projects'|'runs'|'testCases'|'systemStatus'}.${string}`;   // vd 'projects.list'
export class MockControls { latency: { min: number; max: number }; failOperations: Set<MockOperation>;
  static fromUrl(search: string): MockControls;           // ?mockError=projects.list,runs.list &mockLatency=0
  gate(op: MockOperation): Promise<void> }               // chờ latency; nếu op bị đánh dấu thì throw DomainError NETWORK retryable
export interface SeedData { projects: Project[]; testCases: TestCaseSummary[]; runs: TestRun[]; systemStatus: SystemComponentStatus[] }
export function generateSeed(now: Date, seed?: number): SeedData;      // seed mặc định 20261208; parse mọi phần tử qua Zod
export class MockDb { data: SeedData; constructor(storage: Storage | null, now: Date); persist(): void; reset(): void } // key 'tg-testlab:mock-db:v1'
export function provideMockDataAccess(opts?: { now?: Date; controls?: MockControls; storage?: Storage | null }): EnvironmentProviders;
```
- **Nội dung seed** (spec §10): 5 project đúng tên và tech. Mỗi project có 2–3 environment (`dev`, `staging`, `uat`; Order Service chỉ có `dev`). Mỗi project có 40–120 test case do faker sinh (con số 412 trong mockup của spec chỉ là minh hoạ, không phải mục tiêu), khoảng 75% `automated`, khoảng 8% `origin: 'ai'` và `reviewStatus: 'draft'`. Run trải đều 90 ngày, mỗi project 1–4 run mỗi ngày. Xác suất fail mỗi run: Checkout 4%, Customer Portal 8%, Admin Console 10%, Payment API 15% (có flaky), Order Service 6%. Có 2 run `running` và 1 run `queued` hiện tại. Có thêm 1 project edge "Legacy Insurance Claims Processing Portal – Phase 2 Migration From Monolith To Micro" (80 ký tự) đặt `status: 'archived'`. System status: Kiro CLI `degraded`, còn lại `operational`. Mọi thời gian tính tương đối theo `now`.
- `detectTechnology` (mock) phát các step: `Reading package.json`, `Reading nx.json`/`angular.json`, `Scanning federation config`, `Looking for OpenAPI specs`, `Checking backend manifests (pom.xml, *.csproj)`. Kết quả suy ra từ URL hoặc path: chứa `checkout` → Angular / Nx / Native Federation; chứa `spring` hoặc `payment` → Spring Boot + OpenAPI; mặc định là TypeScript với confidence 0.4. Step cách nhau 400ms (0 trong test).
- `testConnection` (mock): URL hoặc path chứa `invalid` → `{ ok: false, message: 'Repository not reachable (401)' }`, còn lại ok.

- [ ] **Step 1: Viết test**:

```ts
const now = new Date('2026-12-08T10:00:00Z');
it('seed is deterministic and schema-valid', () => {
  expect(generateSeed(now)).toEqual(generateSeed(now));
  expect(generateSeed(now).projects.map(p => p.name)).toEqual(expect.arrayContaining(['Checkout Web','Customer Portal','Admin Console','Payment API','Order Service']));
});
it('create rejects duplicate slug with CONFLICT', ...);
it('get unknown id throws NOT_FOUND', ...);
it('removeEnvironment of env with running run throws CONFLICT', ...);
it('gate throws retryable NETWORK error for flagged operation', async () => {
  const c = MockControls.fromUrl('?mockError=projects.list&mockLatency=0');
  await expect(c.gate('projects.list')).rejects.toMatchObject({ appError: { code: 'NETWORK', retryable: true } });
});
it('persists created project to storage and reset restores seed', ...);
it('falls back to fresh seed when stored JSON fails schema parse', ...);
it('detectTechnology yields steps then a result', ...);
```
- [ ] **Step 2: Chạy** `pnpm nx test data-access` → FAIL. **Step 3: Implement** (faker với `faker.seed(seed)`, id dạng `prj_…` hoặc `env_…`). **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(data-access): add repository interfaces and mock implementation`

---

### Task 10: Application Shell: nav config, sidebar, topbar, layout, stores, routes

**Files:**
- Create: `libs/shell/src/lib/nav/nav-config.ts`, `sidebar/`, `topbar/`, `layout/shell-layout.component.ts`, `state/{active-project.store,active-environment.store,sidebar.state}.ts`, `pages/{planned-page,not-found-page,design-system-page}/`, các spec
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.ts`

**Interfaces:**
- Consumes: `@tg/ui` (Tasks 4–7), `ProjectRepository` (Task 9).
- Produces:
```ts
export interface NavItem { id: string; label: string; path: string; icon: string; phase: number }
export interface NavGroup { id: string; label: string; items: readonly NavItem[] }
export const NAV_GROUPS: readonly NavGroup[];             // label và path theo spec §5.6, phase theo spec §12
export class SidebarState { collapsed: Signal<boolean>; toggle(): void }      // key 'tg-testlab:sidebar-collapsed'
export class ActiveProjectStore {
  projects: AsyncResource<Project[]>;                     // chỉ status 'active'
  activeProjectId: Signal<ProjectId | null>;
  activeProject: Signal<Project | null>;                 // null nếu id không có trong danh sách active
  select(id: ProjectId | null): void;                    // ghi localStorage 'tg-testlab:active-project' + query ?project=<slug>
  refresh(): Promise<void>;
}
export class ActiveEnvironmentStore { activeEnvironment: Signal<Environment | null>; select(id: EnvironmentId): void } // đổi project → về env isDefault
export const SHELL_ROUTES_DATA: { title: string; phase: number; description: string } // data cho route placeholder
```
- Route: `''` → redirect `/overview`. Shell layout bọc mọi route. `overview` và `projects` lazy-load feature lib (Tasks 12–15; trong task này tạm trỏ tới `PlannedPageComponent`). Các route còn lại của spec §5.6 → `PlannedPageComponent` với `data: { title, phase, description }`. `design-system` chỉ có khi `isDevMode()`. `**` → `NotFoundPageComponent`. Tiêu đề tab: `"<Page> · TG TestLab"` qua `TitleStrategy`.
- Sidebar thu gọn: rộng 64px, chỉ icon kèm tooltip. Item phase > 1 có chấm planned (`aria-label` thêm "planned"). Phím `[` để toggle.
- Topbar: project switcher (`tg-combobox`, có mục "＋ New project" điều hướng `/projects/new`), environment switcher (disabled nếu chưa có project), nút search (mở palette, Task 11), run indicator (số run `running`+`queued` từ `TestRunRepository`, refresh mỗi 15s), nút Ask AI (variant `ai`, Task 11), user menu tĩnh.
- `design-system-page`: hiển thị mọi component Tasks 4–7 với mọi state.

- [ ] **Step 1: Viết test**:

```ts
it('NAV_GROUPS matches the spec exactly', () => {
  expect(NAV_GROUPS.map(g => [g.label, g.items.map(i => i.label)])).toEqual([
    ['WORKSPACE', ['Overview','Projects','Source Explorer','API Explorer']],
    ['AI INTELLIGENCE', ['AI Workspace','Test Scenario Generator','Test Case Manager']],
    ['TEST DATA', ['Data Studio','Data Generator','Data Validation','Data Repository','Data Lifecycle']],
    ['AUTOMATION', ['Browser Testing','API Testing','Test Execution','Reports']],
    ['SETTINGS', ['AI Providers','Integrations','Configuration']],
  ]);
});
it('every nav path resolves to a route (no dead links)', ...);   // duyệt NAV_GROUPS, router.navigateByUrl → không vào NotFound
it('unknown url renders not-found with link to overview', ...); // Review Focus #5
it('highlights the active item with aria-current=page', ...);
it('collapsing persists across re-render', ...);
it('ActiveProjectStore returns null for a stored id that no longer exists or is archived', ...); // Review Focus #2
it('changing project resets environment to the default one', ...);
```
- [ ] **Step 2: Chạy** `pnpm nx test shell` → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS. `pnpm nx serve web`: kiểm tra bằng mắt mọi menu.
- [ ] **Step 5: Commit** `feat(shell): add sidebar, topbar, routing and placeholders`

---

### Task 11: Command palette & Ask AI panel (mock)

**Files:**
- Create: `libs/shell/src/lib/command-palette/*`, `libs/shell/src/lib/ai-panel/*`, các spec

**Interfaces:**
- Consumes: `NAV_GROUPS`, `ActiveProjectStore`, `DrawerService`.
- Produces:
```ts
export interface PaletteCommand { id: string; group: 'Navigate'|'Projects'|'Actions'; label: string; keywords?: string[]; run(): void }
export class CommandPaletteService { open(): void; close(): void; isOpen: Signal<boolean> }   // ⌘K / Ctrl+K toàn cục
export function rankCommands(cmds: PaletteCommand[], query: string): PaletteCommand[];      // khớp tiền tố > khớp từ > khớp chuỗi con; không phân biệt hoa thường; tối đa 20
export class AiPanelService { open(context?: { page: string }): void; close(): void }
```
- Palette có 3 nhóm: Navigate (mọi NavItem), Projects (chọn project), Actions ("Create project", "Reset demo data", "Toggle sidebar").
- AI panel (Phase 1): drawer 480px, header purple, hiển thị ngữ cảnh trang hiện tại, ô nhập. Gửi tin nhắn sẽ nhận phản hồi mock streaming từng từ, nội dung cố định: *"AI Workspace arrives in Phase 3. I can already see you're on {page}."*. Có badge "Preview". Mục đích là chốt UX của entry point; logic thật làm ở Phase 3.

- [ ] **Step 1: Viết test**: `rankCommands` ưu tiên "Projects" khi gõ "pro" hơn "API Explorer"; Ctrl+K mở palette, Esc đóng, Enter chạy lệnh đầu; AI panel hiện tên trang hiện tại.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(shell): add command palette and AI panel preview`

---

### Task 12: Overview

**Files:**
- Create: `libs/feature-overview/src/lib/domain/{overview-stats,daily-results,assistant-suggestions}.ts` và spec, `libs/data-access/src/lib/derive/project-health.ts` và spec (dùng chung với Projects, vì feature không được import lẫn nhau), `state/overview.store.ts` và spec, `ui/{workspace-health-card,success-trend-card,recent-runs-card,recent-projects-card,assistant-card,quick-actions-card,system-status-card,onboarding}.component.ts`, `pages/overview.page.ts` và spec, `lib.routes.ts`
- Modify: `apps/web/src/app/app.routes.ts` (lazy `overview`)

**Interfaces:**
- Consumes: repositories (Task 9), `ActiveProjectStore` (Task 10), `@tg/ui`.
- Produces:
```ts
export interface OverviewStats { projectCount: number; testCaseCount: number; automatedCount: number; runCount30d: number; successRate30d: number | null; successRateDeltaPts: number | null }
export function computeOverviewStats(i: { projects: Project[]; testCases: TestCaseSummary[]; runs: TestRun[]; now: Date; projectId?: ProjectId | null }): OverviewStats;
//   projectCount: chỉ status active. delta = (rate 30d − rate 30d trước đó) × 100, null nếu một trong hai null.
export function dailyResults(runs: TestRun[], now: Date, days?: number): { date: string; passed: number; failed: number }[]; // đủ `days` phần tử, ngày thiếu = 0, theo UTC
export interface AssistantSuggestion { id: string; kind: 'analyze-failures'|'create-project'|'connect-source'|'add-environment'|'review-ai-drafts'; title: string; detail: string; route: string; queryParams?: Record<string, string> }
export function buildAssistantSuggestions(i: { projects: Project[]; testCases: TestCaseSummary[]; runs: TestRun[]; now: Date }): AssistantSuggestion[];
//   thứ tự ưu tiên: failed runs 24h (mỗi project 1 gợi ý) → source status 'error' → test case ai draft chưa review → project chỉ có 1 env; tối đa 3; workspace rỗng → [create-project]
// @tg/data-access (derive/project-health.ts):
export function projectHealth(p: Project, runs: TestRun[], now: Date): { successRate30d: number | null; lastRun: TestRun | null }; // cùng định nghĩa success rate với computeOverviewStats
export class OverviewStore { scope: Signal<'all'|'project'>; projects; testCases; runs; systemStatus: AsyncResource<...>; stats: Signal<AsyncState<OverviewStats>>; load(): Promise<void> }
//   stats = ready chỉ khi cả 3 nguồn ready; error nếu một trong 3 lỗi. systemStatus độc lập.
```
- Layout đúng spec §8.1. Biểu đồ success trend: cột chồng passed/failed theo ngày + đường success rate (trục phải, %).
- Quick actions: "Create project" → `/projects/new`; "Import OpenAPI", "Generate test data", "Explore source" → route tương ứng (placeholder) kèm badge "Phase N".
- Workspace không có project active → chỉ render `onboarding` (3 bước, CTA Create project).

- [ ] **Step 1: Viết test domain**, với fixture nhỏ dựng tay:

```ts
const now = new Date('2026-12-08T10:00:00Z');
it('success rate ignores running and cancelled runs', () => {
  const runs = [run('passed','2026-12-07'), run('failed','2026-12-06'), run('cancelled','2026-12-05'), run('running', null)];
  expect(computeOverviewStats({ projects, testCases: [], runs, now }).successRate30d).toBe(0.5);
});
it('success rate is null when there are no finished runs', ...);
it('excludes runs older than 30 days and counts archived projects out', ...);
it('dailyResults returns exactly 30 entries with zero-filled gaps', ...);
it('suggestions prioritise failed runs, cap at 3, and suggest create-project on empty workspace', ...);
```
- [ ] **Step 2: Viết test page** (Review Focus #3 + nguyên tắc derive):

```ts
it('stats shown on page equal computeOverviewStats over the seed', async () => {
  const seed = generateSeed(now); const expected = computeOverviewStats({ ...seed, now });
  await renderOverview({ now, latency: 0 });
  expect(await screen.findByTestId('stat-projects')).toHaveTextContent(String(expected.projectCount));
  expect(screen.getByTestId('stat-success')).toHaveTextContent(formatPercent(expected.successRate30d));
});
it('system status failure only breaks that widget', async () => {
  await renderOverview({ mockError: 'systemStatus.list' });
  expect(await screen.findByTestId('stat-projects')).toBeVisible();
  within(screen.getByTestId('card-system-status')).getByRole('button', { name: 'Retry' });
});
it('shows onboarding when there are no active projects', ...);
it('scope toggle "This project" recomputes stats for the active project', ...);
```
- [ ] **Step 3: Chạy** `pnpm nx test feature-overview` → FAIL. **Step 4: Implement.** **Step 5: Chạy** → PASS. Kiểm tra bằng mắt ở `pnpm nx serve web` và với `?mockError=runs.list`.
- [ ] **Step 6: Commit** `feat(overview): add overview dashboard with derived stats`

---

### Task 13: Projects list

**Files:**
- Create: `libs/feature-projects/src/lib/domain/{project-row,filter-projects}.ts` và spec, `state/projects-list.store.ts`, `ui/{projects-table,projects-grid,project-filters}.component.ts`, `pages/projects-list.page.ts` và spec, `lib.routes.ts`
- Modify: `apps/web/src/app/app.routes.ts` (lazy `projects`)

**Interfaces:**
- Consumes: Task 9, và `projectHealth` từ `@tg/data-access` (tạo ở Task 12). Không được import `feature-overview`.
- Produces:
```ts
export interface ProjectFilter { search: string; framework: string | null; status: 'active' | 'archived' | 'all'; failingOnly: boolean }
export const DEFAULT_PROJECT_FILTER: ProjectFilter;   // { search:'', framework:null, status:'active', failingOnly:false }
export interface ProjectRow { id: ProjectId; name: string; slug: string; frameworks: string[]; sourceKind: 'git'|'local'|'openapi'; sourceStatus: 'connected'|'error'|'never'; environmentCount: number; testCaseCount: number; lastRun: TestRun | null; successRate30d: number | null }
export function toProjectRows(projects: Project[], testCases: TestCaseSummary[], runs: TestRun[], now: Date): ProjectRow[];
export function filterProjects(rows: ProjectRow[], projects: Project[], f: ProjectFilter): ProjectRow[]; // search khớp name/slug/tag, không phân biệt hoa thường và dấu
```
- Filter được đồng bộ lên query string (`?q=&framework=&status=&failing=1`) để link chia sẻ được.
- View toggle Table/Grid lưu localStorage. Row actions: Open, Edit, Archive (confirm, sau đó toast "Project archived").

- [ ] **Step 1: Viết test**: search "thanh toan" khớp project tên "Thanh Toán"; filter framework "Angular" chỉ ra Checkout Web; status `active` ẩn project 80 ký tự đã archived, `all` thì hiện nó và tên được truncate (Review Focus #1); bộ lọc không ra kết quả hiện "No projects match" và "Clear filters" reset về default; archive xong thì dòng biến mất và có toast; query string `?framework=Angular` được áp dụng khi tải trang.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(projects): add project list with filters`

---

### Task 14: Create / Edit project wizard

**Files:**
- Create: `libs/feature-projects/src/lib/state/project-wizard.store.ts` và spec, `ui/wizard-steps/{basics,source,detection,environments,review}-step.component.ts`, `ui/environment-form.component.ts`, `pages/project-wizard.page.ts` và spec, `guards/unsaved-changes.guard.ts`

**Interfaces:**
- Consumes: `ProjectBasicsSchema`, `SourceConnectionInputSchema`, `EnvironmentInputSchema`, `ProjectDraftSchema`, `ProjectRepository`, `ToastService`, `ConfirmService`, `tg-stepper`.
- Produces:
```ts
export type WizardStepId = 'basics' | 'source' | 'detection' | 'environments' | 'review';
export class ProjectWizardStore {
  mode: Signal<'create' | 'edit'>; current: Signal<WizardStepId>;
  draft: Signal<Partial<ProjectDraft>>; dirty: Signal<boolean>;
  stepValid(id: WizardStepId): boolean;            // parse bằng schema tương ứng; 'detection' hợp lệ khi đã chạy detect hoặc thêm thủ công ≥1
  detection: Signal<{ steps: DetectionEvent[]; status: 'idle'|'running'|'done' }>;
  runDetection(): Promise<void>;                   // tiêu thụ AsyncIterable
  connectionTest: Signal<AsyncState<ConnectionTestResult>>; testConnection(): Promise<void>;
  submitting: Signal<boolean>;
  submit(): Promise<Project | null>;               // trả null và không gọi repository nếu đang submitting
  loadForEdit(id: ProjectId): Promise<void>;
}
export const unsavedChangesGuard: CanDeactivateFn<{ hasUnsavedChanges(): boolean }>;   // dùng ConfirmService
```
- Route: `/projects/new` (create), `/projects/:projectId/edit` (edit, cùng component, bỏ bước detection nếu người dùng không chọn "Re-detect"). **Thứ tự route:** `new` và `:projectId/edit` phải khai báo **trước** `:projectId/:tab`, để `edit` không bị hiểu là một tab.
- Slug tự sinh từ name bằng `slugify` cho tới khi người dùng sửa tay. Kiểm tra `isSlugAvailable` sau debounce 300ms và báo lỗi inline "Slug already in use".
- Bước Environments mặc định có sẵn 1 env `dev` (`isDefault: true`). Biến `secret` hiển thị dạng `••••` kèm nút hiện/ẩn.
- Submit thành công: toast "Project created" → `ActiveProjectStore.refresh()` + `select(new.id)` → điều hướng `/projects/:id`.

- [ ] **Step 1: Viết test** (Review Focus #4):

```ts
it('auto-slugs from name until slug is edited manually', ...);
it('Next is disabled until the step is valid', ...);
it('shows "Slug already in use" for checkout-web', ...);
it('test connection with "invalid" in url shows failure message', ...);
it('detection shows progressive steps then editable results', ...);
it('double-clicking Create calls repository.create exactly once', async () => {
  const create = vi.spyOn(repo, 'create'); /* đi tới review, dblClick Create */ expect(create).toHaveBeenCalledTimes(1);
});
it('guard asks for confirmation when leaving with unsaved changes and stays on cancel', ...);
it('edit mode pre-fills and saves via update', ...);
```
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(projects): add create and edit project wizard`

---

### Task 15: Project detail (Overview, Configuration, Source, Environments tabs)

**Files:**
- Create: `libs/feature-projects/src/lib/state/project-detail.store.ts` và spec, `ui/tabs/{project-overview,project-configuration,project-source,project-environments}-tab.component.ts`, `pages/project-detail.page.ts` và spec

**Interfaces:**
- Consumes: `ProjectRepository`, `TestRunRepository`, `TestCaseRepository`, `projectHealth` (`@tg/data-access`), `DrawerService`, `ConfirmService`, `ToastService`, `tg-tabs`.
- Produces:
```ts
export type ProjectTab = 'overview' | 'configuration' | 'source' | 'environments';
export class ProjectDetailStore {
  project: AsyncResource<Project>; runs: AsyncResource<TestRun[]>; testCases: AsyncResource<TestCaseSummary[]>;
  load(id: ProjectId): Promise<void>;
  saveConfig(cfg: ProjectTestConfig): Promise<void>;
  resync(): Promise<void>;                          // testConnection rồi update source.lastSyncedAt/status
  saveEnvironment(env: EnvironmentInput & { id?: EnvironmentId }): Promise<void>;
  removeEnvironment(envId: EnvironmentId): Promise<void>;   // CONFLICT → toast.error với message của AppError
}
```
- Route `/projects/:projectId/:tab`, tab mặc định là `overview`, tab không hợp lệ thì redirect về `overview`. Vào trang này cũng `ActiveProjectStore.select(id)`.
- Configuration: Reactive form theo `ProjectTestConfigSchema`. Nút Save chỉ bật khi dirty và valid. Lưu xong thì toast "Configuration saved".
- Environments: bảng (Name, Base URL mono, Isolation, Variables count, Default) + "Add environment" mở drawer 480 dùng lại `environment-form` của Task 14. Xoá cần confirm.
- Source: `tg-key-value-list` thông tin kết nối, lastSyncedAt dạng relative time, nút "Re-sync" (loading), "Re-detect technology" (mở wizard edit ở bước detection).

- [ ] **Step 1: Viết test** (Review Focus #5):

```ts
it('unknown project id shows "Project not found" with link back to projects', ...);
it('invalid tab redirects to overview', ...);
it('config save is disabled until form is dirty and valid; rejects retries=9', ...);
it('removing an environment with a running run shows conflict toast and keeps the row', ...);
it('setting another env as default unsets the previous default', ...);
it('re-sync shows loading then updates "Last synced"', ...);
```
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Implement.** **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat(projects): add project detail tabs`

---

### Task 16: E2E, accessibility, demo polish

**Files:**
- Create: `apps/web-e2e/src/{shell,overview,projects,a11y}.spec.ts`, `docs/demo.md` (cách chạy demo, các query `mockError`/`mockLatency`, cách reset data)
- Modify: `apps/web-e2e/playwright.config.ts` (chromium, `trace: 'off'`, baseURL `http://localhost:4200`, webServer `pnpm nx serve web`)

**Interfaces:**
- Consumes: toàn bộ các task trước.

- [ ] **Step 1: Viết E2E**:

```ts
test('every sidebar item opens a page with its heading', async ({ page }) => {
  await page.goto('/overview?mockLatency=0');
  for (const label of ALL_NAV_LABELS) { await page.getByRole('link', { name: label }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); await expect(page.getByText('Page not found')).toHaveCount(0); }
});
test('create project end-to-end updates overview project count', async ({ page }) => { /* đếm stat → wizard → Create → quay lại overview → +1 */ });
test('reload keeps created project (persistence) and Reset demo data removes it', ...);
test('command palette navigates to Projects', ...);
test('overview shows per-widget error with ?mockError=runs.list and recovers on Retry after clearing', ...);
for (const path of ['/overview','/projects','/projects/new','/source']) {
  test(`no serious a11y violations on ${path}`, async ({ page }) => {
    await page.goto(`${path}?mockLatency=0`);
    const r = await new AxeBuilder({ page }).analyze();
    expect(r.violations.filter(v => ['serious','critical'].includes(v.impact ?? ''))).toEqual([]);
  });
}
```
- [ ] **Step 2: Chạy** `pnpm nx e2e web-e2e -- --trace off` → sửa cho tới khi PASS.
- [ ] **Step 3: Chạy toàn bộ** `pnpm nx run-many -t lint test build` → PASS. Grep cấm `any`: `grep -rnE ':\s*any\b|<any>|as any' libs apps --include=*.ts` → không có kết quả.
- [ ] **Step 4: Chụp screenshot** Overview, Projects list, Wizard, Project detail ở 1440×900 (deviceScaleFactor 2), lưu vào `docs/screenshots/phase-1/` để review.
- [ ] **Step 5: Commit** `test(e2e): add shell, overview, projects and a11y suites`

---

## Definition of Done (Phase 1)
- `pnpm nx run-many -t lint test build` và `pnpm nx e2e web-e2e` đều xanh trên CI.
- Mọi menu sidebar đều mở được trang (trang thật hoặc "Planned – Phase N"), không có link chết.
- Overview và Projects có đủ Loading, Empty, Error và Success, demo được bằng `?mockError=` và `?mockLatency=`.
- Số trên Overview khớp với số trên Projects list (cùng hàm derive).
- Route `/design-system` hiển thị toàn bộ component và state để review UI.
