# TG TestLab – UI/UX & Frontend Architecture Design

> **ĐÃ THAY THẾ** bởi [`2026-12-08-tg-testlab-poc-design.md`](2026-12-08-tg-testlab-poc-design.md). Giữ lại để tham khảo, không làm theo nữa.

- **Ngày:** 2026-12-08
- **Trạng thái:** Draft – chờ review
- **Phạm vi:** Toàn bộ UI/UX của 23 màn hình trong spec, Design System, kiến trúc frontend, tầng data (mock → API thật), và lộ trình triển khai.
- **Ngoài phạm vi doc này:** Thiết kế chi tiết backend (NestJS API, Runner, tích hợp Claude/Kiro/Playwright thật). Sẽ có spec riêng ở Phase 8; doc này chỉ chốt **contract** mà UI cần từ backend.

> Các mục đánh dấu **[Giả định]** là quyết định mình tự đưa ra khi chưa có câu trả lời. Đó là chỗ bạn nên soát kỹ nhất khi review.

---

## 1. Mục đích & lý do

TG TestLab là nền tảng kiểm thử độc lập dành cho Developer và QA Engineer. Giá trị cốt lõi không nằm ở từng màn hình riêng lẻ mà ở **một luồng xuyên suốt** có truy vết được:

```
Source / API  →  Scenario  →  Test Case  →  Dataset (version)  →  Test Run  →  Report / Failure Analysis
   (phân tích)    (AI sinh)    (người duyệt)   (AI đề xuất,          (Playwright     (AI phân tích lỗi)
                                                 Engine validate)      chạy)
```

UI phải làm luồng này **hiển thị và đi lại được**. Từ bất kỳ thực thể nào cũng nhảy được sang thực thể trước hoặc sau nó (traceability), và người dùng luôn phân biệt được cái gì **AI đề xuất** với cái gì **đã được validate hoặc duyệt**.

### Mục tiêu
1. Application Shell và Design System nhất quán, dùng lại được cho cả 23 màn hình.
2. Mỗi màn hình có layout phù hợp với nghiệp vụ của nó, không dùng một khuôn chung cho tất cả.
3. Mọi interaction đều hoạt động thật trên mock data. Có đủ trạng thái Loading, Empty, Error, Success.
4. Tách UI, logic nghiệp vụ và tầng data, để sau này thay mock bằng API thật mà không phải sửa UI.
5. Số liệu thống kê luôn **được tính ra từ dữ liệu thực thể**, không hardcode.

### Non-goals (trong giai đoạn UI)
- Không gọi Claude, Kiro hay Playwright thật từ trình duyệt.
- Chưa có multi-tenant hay RBAC. Chỉ có một user và một workspace.
- Chưa tối ưu cho mobile (spec ghi desktop-first). Màn hình tối thiểu 1280px, màn hình nhỏ hơn hiển thị cảnh báo mềm.

### Anti-goals (coi là thất bại dù vẫn chạy được)
- Trông giống admin template phổ thông (lưới card KPI vô nghĩa, gradient khắp nơi).
- Số trên Overview không khớp với số đếm được ở trang chi tiết.
- AI "tự duyệt": có bất kỳ đường nào để data hoặc test case do AI sinh đi thẳng vào chạy mà không qua bước validate hoặc review.
- Link chết: menu dẫn tới trang trắng hoặc lỗi.

---

## 2. Giả định & ràng buộc

| # | Nội dung |
|---|---|
| A1 | **[Giả định]** Giai đoạn 1–7 là **frontend-only** với mock data layer chạy in-browser. Backend làm ở Phase 8. |
| A2 | **[Giả định]** Người dùng ban đầu là một team nội bộ (Dev/QA). TestLab sẽ chạy trên một server nội bộ, có quyền đọc source qua Git URL **hoặc** đường dẫn local, vì vậy UI hỗ trợ cả hai loại source connection. |
| A3 | **[Giả định]** Giao diện dùng **tiếng Anh**, vì thuật ngữ dev/QA chủ yếu là tiếng Anh. Copy được gom vào một chỗ để có thể thêm i18n (vi) sau. |
| A4 | Desktop-first, độ rộng tối thiểu 1280px. |
| A5 | TypeScript strict, cấm `any`. Chỉ dùng `unknown` tại biên dữ liệu và phải parse ngay bằng Zod. |
| A6 | Kiro là **agent runtime** (gọi `kiro-cli chat --no-interactive` + `KIRO_API_KEY`), không phải model API, nên có thể thiếu số liệu token. UI phải chịu được việc này (hiển thị "—" kèm tooltip giải thích). |
| A7 | Playwright MCP chỉ dùng để **khám phá app và sinh test**. Việc chạy test do **Playwright Test** đảm nhận (ổn định, có trace). UI của Browser Testing phản ánh đúng hai chế độ này. |

---

## 3. Approaches đã cân nhắc

### 3.1 Framework frontend
| Phương án | Ưu | Nhược |
|---|---|---|
| **Angular (latest stable) + Nx** ✅ | Khớp hệ sinh thái mà spec nhắm tới (Angular Forms, Nx, Native Federation), nên team dogfood được chính sản phẩm. Signals và standalone đã gọn. DI phù hợp cho kiểu repository interface rồi thay mock. | Ít component library "đẹp sẵn" hơn React |
| React + Vite + shadcn/ui | Hệ sinh thái UI phong phú, prototype nhanh | Lệch khỏi stack mà team có vẻ đang dùng. shadcn dễ bị "giống mọi SaaS khác" |
| Next.js full-stack | Có sẵn BFF | Ghép frontend và backend quá sớm. Runner Playwright không hợp chạy trong serverless |

**Chọn:** Angular + Nx. *(Đây là quyết định của mình, bạn có thể đổi.)*

### 3.2 Bộ UI component
| Phương án | Đánh giá |
|---|---|
| Angular Material | Bị loại vì nhìn ra ngay là Material, dễ thành "admin template" |
| PrimeNG | Nhiều component nhưng nặng, khó theme sạch, mang phong cách template |
| **Angular CDK + Tailwind v4 + design system tự xây (`@tg/ui`)** ✅ | CDK lo phần khó (overlay, a11y, drag-drop, virtual scroll), còn phần nhìn hoàn toàn do mình kiểm soát. Tốn công hơn ở Phase 1 nhưng trả lại về sau |

### 3.3 Tầng data giai đoạn UI
| Phương án | Đánh giá |
|---|---|
| Hardcode JSON trong component | Bị loại vì vi phạm yêu cầu tách lớp và số liệu không nhất quán |
| MSW (mock HTTP) | Tốt nếu đã chốt REST contract. Nhưng hiện chưa có backend, sẽ phải định nghĩa URL hai lần |
| **Repository interface (DI token) + Mock impl in-memory, seed từ fixtures đã validate bằng Zod** ✅ | UI chỉ biết interface. Phase 8 thêm `Http*Repository` và đổi provider là xong. Mock có giả lập độ trễ và tiêm lỗi để demo các state |

---

## 4. Tech stack (frontend)

| Lớp | Lựa chọn |
|---|---|
| Monorepo | Nx (latest), có module boundary tags |
| App | Angular latest stable: standalone components, signals, `input()`/`output()`, control flow `@if/@for`, OnPush mặc định, zoneless nếu bản Angular hiện hành hỗ trợ ổn định |
| Style | Tailwind CSS v4 + CSS custom properties (design tokens) |
| Primitives | `@angular/cdk` (overlay, a11y, scrolling, drag-drop, tree) |
| Icons | `lucide-angular` |
| Charts | ECharts (`ngx-echarts`), theme lấy từ tokens |
| Code/JSON viewer | Shiki, lazy-load cho Source Explorer và API Explorer |
| Validation / contracts | Zod (`@tg/contracts`), dùng chung cho cả FE và BE sau này |
| Fake data | `@faker-js/faker`, seed cố định để fixture ổn định giữa các lần chạy |
| Unit test | Vitest + Angular Testing Library |
| E2E | Playwright Test + `@axe-core/playwright` (a11y) |
| Lint | ESLint + `@typescript-eslint/no-explicit-any: error` + `@nx/enforce-module-boundaries` |

Backend dự kiến (Phase 8, chỉ để định hướng contract): NestJS, PostgreSQL, BullMQ + Redis, SSE streaming, Claude Agent SDK (custom MCP tools), Kiro CLI headless adapter, Playwright Test runner, Playwright MCP cho exploratory.

---

## 5. Kiến trúc frontend

### 5.1 Cấu trúc workspace
```
apps/
  web/                      # Angular app: chỉ bootstrap, routing gốc, chọn provider (mock|http)
  web-e2e/                  # Playwright E2E
libs/
  contracts/   @tg/contracts    # Zod schemas + types domain (type:contracts)
  util/        @tg/util         # AsyncState, AppError, format, id helpers (type:util)
  ui/          @tg/ui           # Design system: tokens + components thuần trình bày (type:ui)
  data-access/ @tg/data-access  # Repository interfaces + mock impl + fixtures (type:data-access)
  shell/       @tg/shell        # Sidebar, Topbar, Layout, Command palette, ActiveProject/Env store (type:shell)
  feature-overview/ ... feature-<module>/   # 1 lib / module nghiệp vụ (type:feature)
```

**Module boundary rules** (enforce bằng lint):
- `ui` → chỉ được phụ thuộc `util`. Tuyệt đối không import `data-access`.
- `data-access` → `contracts`, `util`.
- `feature` → `ui`, `data-access`, `contracts`, `util`, và token store của `shell`.
- `shell` → `ui`, `data-access`, `contracts`, `util`.
- Feature không import lẫn nhau. Muốn điều hướng chéo thì dùng route.

### 5.2 Ba lớp trong mỗi feature
```
feature-projects/
  domain/       # Hàm thuần: tính toán, mapping, validate (không Angular). Test dễ nhất.
  state/        # *Store (signals): gọi repository, giữ AsyncState, expose computed
  ui/           # Presentational components (input/output, không inject repository)
  pages/        # Routed container: inject store, ghép ui components
```

### 5.3 AsyncState & 4 trạng thái
```ts
type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: AppError };

interface AppError {
  code: 'NOT_FOUND' | 'NETWORK' | 'VALIDATION' | 'CONFLICT' | 'UNKNOWN';
  message: string;
  retryable: boolean;
}
```
Component `<tg-async-view [state] [isEmpty]>` render theo thứ tự: skeleton (loading) → error state có nút Retry (error) → empty state (ready nhưng rỗng) → nội dung. **Success** được báo bằng toast sau mutation (create, update, delete, run).

Quy tắc: mỗi widget trên một trang có AsyncState **riêng**. Một widget lỗi không làm hỏng cả trang.

### 5.4 Repository interface (DI)
Mỗi aggregate có một abstract class đóng vai trò DI token, ví dụ `ProjectRepository`, `TestRunRepository`, `TestCaseRepository`, `DatasetRepository`, `AiProviderRepository`. File `apps/web/src/app/app.config.ts` chọn `provideMockDataAccess()` hoặc (Phase 8) `provideHttpDataAccess()`.

**Mock layer:**
- `MockDb`: store in-memory, seed từ fixtures, **mọi fixture được parse qua Zod schema khi khởi động**. Fixture sai thì fail ngay.
- `MockControls`: độ trễ (mặc định 300–700ms, có thể đặt 0 trong test) và tiêm lỗi theo tên repository. Bật qua query `?mockError=projects.list` hoặc qua Dev Panel (chỉ hiện ở dev build) để demo Error state.
- Dữ liệu thay đổi qua mock (tạo project, chạy test…) được lưu vào `localStorage` để demo không mất khi reload. Có nút "Reset demo data".

### 5.5 Số liệu thống kê: nguyên tắc "derive, don't store"
Mọi KPI (số project, test case, run, success rate…) là **hàm thuần** tính trên danh sách thực thể, ví dụ `computeOverviewStats(projects, testCases, runs, now)`. Không có fixture nào chứa con số tổng hợp. Định nghĩa cụ thể:
- **Success rate** = `passed / (passed + failed)` của các run có `finishedAt` trong 30 ngày gần nhất. Bỏ qua run `cancelled` và `running`. Nếu mẫu số bằng 0 thì hiển thị "—" thay vì 0%.
- **Trend** = so sánh với 30 ngày trước đó, hiển thị dạng "+3.2 pts".

### 5.6 Routing
Sidebar giữ đúng cấu trúc trong spec. **Active project** được chọn ở topbar, lưu trong `ActiveProjectStore` (localStorage) và phản chiếu lên query `?project=<slug>` để link chia sẻ được. Trang nào cần project mà chưa chọn thì hiện empty state "Select or create a project".

| Nhóm | Route | Màn hình |
|---|---|---|
| Workspace | `/overview` | Overview |
| | `/projects` · `/projects/new` · `/projects/:projectId/edit` · `/projects/:projectId/:tab?` | Projects (tab: `overview`, `configuration`, `source`, `environments`) |
| | `/source` · `/source/*path` | Source Explorer |
| | `/api-explorer` · `/api-explorer/:operationId` | API Explorer |
| AI Intelligence | `/ai/workspace` · `/ai/workspace/:sessionId` | AI Workspace |
| | `/ai/scenarios` | Test Scenario Generator |
| | `/ai/test-cases` · `/ai/test-cases/:testCaseId` | Test Case Manager |
| Test Data | `/data/studio` | Data Studio |
| | `/data/generator` | Data Generator |
| | `/data/validation` | Data Validation |
| | `/data/repository` · `/data/repository/:datasetId` | Data Repository |
| | `/data/lifecycle` | Data Lifecycle |
| Automation | `/automation/browser` | Browser Testing |
| | `/automation/api` | API Testing |
| | `/automation/runs` · `/automation/runs/:runId` | Test Execution (+ history, chi tiết run, failure analysis, artifacts) |
| | `/automation/reports` | Reports |
| Settings | `/settings/ai-providers` · `/settings/integrations` · `/settings/configuration` | Settings |
| — | `**` | Not found |

Mọi feature lib được **lazy-load**. Route của module chưa làm xong sẽ hiện trang "Planned – Phase N" có mô tả ngắn và link quay lại, không phải trang trắng.

---

## 6. Design System

### 6.1 Ngôn ngữ thị giác
- **Navy sidebar, content sáng.** Sidebar tối giúp tách điều hướng khỏi nội dung. Content sáng giúp đọc bảng và code thoải mái.
- **Màu có nghĩa, không trang trí.** Blue là hành động chính và trạng thái active. **Purple chỉ dành cho AI**: nội dung do AI sinh, nút gọi AI, provider. Nhờ vậy người dùng luôn biết cái gì đến từ AI.
- **Gradient chỉ dùng ở 2 chỗ:** logo mark và nút "Ask AI" chính. Không dùng ở đâu khác.
- **Mật độ "developer tool":** base font 14px, bảng cao 40px mỗi dòng (có chế độ compact 32px), ưu tiên bảng và split-pane hơn lưới card.

### 6.2 Tokens
```css
/* Surface */
--tg-sidebar-bg: #0B1220;      --tg-sidebar-hover: #141D2F;   --tg-sidebar-active: #1B2740;
--tg-sidebar-text: #A8B3C7;    --tg-sidebar-text-active: #FFFFFF;
--tg-bg: #F5F7FB;              --tg-surface: #FFFFFF;          --tg-surface-muted: #F0F3F9;
--tg-border: #E3E8F0;          --tg-border-strong: #CBD3E1;
/* Text */
--tg-text: #0F172A;            --tg-text-secondary: #475569;   --tg-text-muted: #8391A7;
/* Accent */
--tg-primary: #4F6BFF;         --tg-primary-hover: #3F58E6;    --tg-primary-soft: #EDF0FF;
--tg-ai: #7C5CFF;              --tg-ai-soft: #F3EFFF;
/* Status */
--tg-success: #16A34A; --tg-success-soft: #EAF7EF;
--tg-warning: #D97706; --tg-warning-soft: #FDF4E6;
--tg-danger:  #DC2626; --tg-danger-soft:  #FDECEC;
--tg-neutral: #64748B; --tg-neutral-soft: #EEF1F5;
/* Shape */
--tg-radius-sm: 6px;  --tg-radius-md: 10px;  --tg-radius-lg: 14px;
--tg-shadow-sm: 0 1px 2px rgba(15,23,42,.06);
--tg-shadow-md: 0 4px 12px rgba(15,23,42,.08);
--tg-shadow-lg: 0 12px 32px rgba(15,23,42,.14);   /* overlay, dialog */
/* Gradient (chỉ logo + Ask AI) */
--tg-gradient-ai: linear-gradient(135deg, #4F6BFF 0%, #7C5CFF 100%);
```
- **Typography:** Inter (UI), JetBrains Mono (code, ID, path, giá trị dữ liệu). Thang chữ 12 / 13 / 14 (base) / 16 / 20 / 24 / 30. Line-height 1.5 cho chữ thường, 1.25 cho tiêu đề.
- **Spacing:** lưới 4px. Card padding 20. Page padding 24. Khoảng cách giữa các section 24.
- **Layout:** sidebar 248px (thu gọn còn 64px), topbar 56px.
- **Focus ring:** 2px `--tg-primary`, offset 2px, áp dụng cho mọi phần tử tương tác.
- **Contrast:** text và trạng thái đạt WCAG AA trên nền tương ứng. Kiểm tra bằng axe trong E2E.

### 6.3 Ngôn ngữ trạng thái (dùng chung toàn hệ thống)
| Khái niệm | Hiển thị |
|---|---|
| Run: passed / failed / running / queued / cancelled / flaky | StatusPill: success / danger / primary (có pulse) / neutral / neutral-outline / warning |
| Nguồn gốc dữ liệu: **AI-suggested** | Viền trái 3px `--tg-ai`, nền `--tg-ai-soft`, badge "AI" có icon sparkles |
| Đã validate | Badge success "Validated", kèm số rule đã pass |
| Validate lỗi | Badge danger "N issues", click để mở danh sách lỗi |
| Người duyệt | Badge neutral "Reviewed by …" |
| Version | Mono text `v3` + tooltip thời gian / người tạo |

### 6.4 Component inventory (`@tg/ui`, prefix `tg-`)
**Primitives:** `button` (primary / secondary / ghost / danger / ai; size sm/md; trạng thái loading), `icon-button`, `badge`, `status-pill`, `avatar`, `kbd`, `tooltip`, `skeleton`, `spinner`, `divider`.
**Form:** `form-field` (label, hint, error), `text-input`, `textarea`, `select`, `combobox` (có tìm kiếm), `checkbox`, `radio-group`, `switch`, `segmented-control`, `tag-input`, `file-drop`.
**Layout:** `page-header` (title, mô tả, actions, breadcrumbs), `card`, `section`, `split-pane` (kéo đổi kích thước, nhớ kích thước), `toolbar`, `filter-bar`, `tabs` (đồng bộ với route).
**Data display:** `data-table` (sort, filter, phân trang, chọn dòng, cột cố định, virtual scroll khi >200 dòng), `key-value-list`, `stat` (số + nhãn + trend, không phải "card KPI to"), `tree-view`, `code-viewer`, `json-viewer`, `schema-viewer`, `diff-viewer`, `timeline`, `progress-bar`, `sparkline`, `chart` (ECharts wrapper).
**Feedback:** `async-view`, `empty-state` (icon, title, mô tả, CTA), `error-state` (thông điệp + Retry + chi tiết thu gọn), `toast` (service), `inline-alert`, `confirm-dialog`.
**Overlay:** `dialog`, `drawer` (phải, rộng 480/720), `popover`, `menu`, `command-palette`.
**Domain-aware (vẫn thuần trình bày):** `ai-badge`, `ai-suggestion` (khối nội dung AI + nút Accept / Edit / Reject), `provider-badge`, `tech-badge` (Angular, React, Spring…), `validation-result-list`, `trace-links` (chuỗi liên kết Source → … → Run).

Một route `/design-system` (chỉ có ở dev build) là **living style guide** hiển thị toàn bộ component và mọi state, phục vụ review UI.

---

## 7. Application Shell

```
┌────────────────┬──────────────────────────────────────────────────────────────────────┐
│ ◆ TG TestLab   │ [Checkout Web ▾] [staging ▾]   [⌕ Search or jump…  ⌘K]   ● 2 running  ✦ Ask AI  🔔  (GT) │
│                ├──────────────────────────────────────────────────────────────────────┤
│ WORKSPACE      │  Projects / Checkout Web                                              │
│  ▣ Overview    │  Checkout Web                                   [Edit] [▶ Run tests]  │
│  ▢ Projects    │  Angular 18 · Nx · Native Federation                                  │
│  ▢ Source Exp. │                                                                       │
│  ▢ API Expl.   │  (content)                                                            │
│ AI INTELLIGENCE│                                                                       │
│  ✦ AI Workspace│                                                                       │
│  ▢ Scenario Gen│                                                                       │
│  ▢ Test Cases  │                                                                       │
│ TEST DATA      │                                                                       │
│  ▢ Data Studio │                                                                       │
│  ▢ Generator   │                                                                       │
│  ▢ Validation  │                                                                       │
│  ▢ Repository  │                                                                       │
│  ▢ Lifecycle   │                                                                       │
│ AUTOMATION     │                                                                       │
│  ▢ Browser     │                                                                       │
│  ▢ API Testing │                                                                       │
│  ▢ Execution   │                                                                       │
│  ▢ Reports     │                                                                       │
│ SETTINGS       │                                                                       │
│  ▢ AI Providers│                                                                       │
│  ▢ Integrations│                                                                       │
│  ▢ Config      │                                                                       │
│ ─────────────  │                                                                       │
│ ◧ Collapse     │                                                                       │
└────────────────┴──────────────────────────────────────────────────────────────────────┘
```

**Sidebar** (`tg-sidebar`): nav config là **một mảng dữ liệu duy nhất** (`NAV_GROUPS` trong `@tg/shell`). Đây là nguồn sự thật cho sidebar, command palette và breadcrumbs. Thứ tự và nhãn giữ **đúng nguyên văn spec**, không gộp, không bỏ. Item active có nền `--tg-sidebar-active` và vạch trái 3px primary. Khi thu gọn chỉ còn icon, kèm tooltip. Trạng thái thu gọn được nhớ trong localStorage. Item của module chưa làm vẫn hiện bình thường, nhưng có chấm "planned" nhỏ.

**Topbar** (`tg-topbar`), từ trái sang phải:
1. **Project switcher**: combobox có tìm kiếm, hiện tech badges, mục "＋ New project".
2. **Environment switcher**: danh sách môi trường của project đang chọn. Disabled nếu chưa chọn project.
3. **Search / Command palette** (⌘K hoặc Ctrl+K): nhảy tới trang, project, test case, dataset, run. Lệnh nhanh: "Create project", "Generate scenarios", "Run suite…".
4. **Run indicator**: số run đang chạy. Click mở popover danh sách run (live).
5. **Ask AI** (gradient): mở AI panel bên phải (drawer 480px) có ngữ cảnh là trang hiện tại. Từ Phase 3 có nút "Open in AI Workspace".
6. Notifications và user menu.

**Phím tắt:** `⌘K` mở palette, `G` rồi `O/P/S/A/T/D/R` để đi tới trang, `[` để thu gọn sidebar, `?` để xem bảng phím tắt.

---

## 8. Thiết kế từng màn hình

Mỗi màn hình mô tả: *mục đích → layout → interaction chính → state đặc thù*. Mọi màn hình đều dùng `page-header` và `async-view` theo mục 5.3.

### 8.1 Overview
**Mục đích:** trong 5 giây trả lời được "hệ thống đang khoẻ không, việc gì cần làm tiếp".
```
┌ Overview ───────────────────────────────────────────── [＋ New project] [▶ Run suite] ┐
│ ┌ Workspace health (1 card, 4 stat ngang) ───────────────────────────────────────────┐ │
│ │ Projects 5 │ Test cases 412 (318 automated) │ Runs (30d) 186 │ Success rate 91.4% ▲2.1│ │
│ └────────────────────────────────────────────────────────────────────────────────────┘ │
│ ┌ Success rate · 30 days (line+bar: pass/fail per day) ─────┐ ┌ ✦ AI Assistant ─────────┐ │
│ │                                                           │ │ "3 runs failed on       │ │
│ │                                                           │ │  Checkout Web since…"   │ │
│ └───────────────────────────────────────────────────────────┘ │ [Analyze failures]      │ │
│ ┌ Recent test runs (table 8 dòng) ─────────────────────────┐ │ [Generate scenarios for │ │
│ │ ● Passed  Checkout · smoke  staging  2m14s  12 min ago   │ │  changed forms (4)]     │ │
│ │ ● Failed  Payment API · reg  uat     6m02s  1 h ago      │ │ [Ask anything…      ⏎]  │ │
│ └──────────────────────────────────────────── View all → ─┘ └─────────────────────────┘ │
│ ┌ Recent projects ─────────────────┐ ┌ Quick actions ───────┐ ┌ System status ────────┐ │
│ │ Checkout Web  Angular  ● 96%     │ │ Import OpenAPI       │ │ ● Claude  operational │ │
│ │ Payment API   Spring   ● 88%     │ │ Generate test data   │ │ ● Kiro CLI degraded   │ │
│ └──────────────────────────────────┘ │ Explore source       │ │ ● Runner  2/4 busy    │ │
│                                      └──────────────────────┘ │ ● Playwright MCP  ok  │ │
│                                                               └───────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```
- KPI gom trong **một** card "Workspace health" (4 `stat` ngang), tránh kiểu lưới card KPI.
- Lọc theo project: mặc định là toàn workspace. Nếu đã chọn active project thì có toggle "This project / All".
- AI Assistant: gợi ý được **tính từ dữ liệu** (run lỗi gần đây, form thay đổi chưa có scenario). Ô nhập sẽ mở AI Workspace kèm prompt (từ Phase 3; trước đó mở AI panel mock).
- System status: Claude, Kiro CLI, Playwright Runner, Playwright MCP, Data Engine. Mỗi dòng có tooltip lần check cuối.
- **Empty (workspace chưa có project):** thay toàn bộ bằng onboarding 3 bước: Create project → Connect source → Generate first scenarios.
- **Error:** từng widget có error-state và Retry riêng.

### 8.2 Projects
**List** `/projects`: `filter-bar` (search, framework, status, có lỗi gần đây), toggle Table / Grid (mặc định Table). Cột: Name (+ slug mono), Tech (badges), Source (git hoặc local + trạng thái kết nối), Environments, Test cases, Last run (pill + thời gian), Success 30d, menu actions (Open, Edit, Duplicate, Archive). Empty khi chưa có project thì có CTA. Empty khi filter không ra kết quả thì có "Clear filters".

**Create / Edit wizard** `/projects/new` (stepper dọc bên trái, nội dung bên phải):
1. **Basics:** name, slug (tự sinh, sửa được, kiểm tra trùng), description, tags.
2. **Source connection:** chọn loại `Git repository` (URL, branch, auth: none / token ref) | `Local path` | `OpenAPI only` (URL hoặc file). Nút **Test connection**, hiển thị kết quả inline.
3. **Technology detection:** bấm "Detect", hiện progress từng bước (đọc `package.json`, `nx.json`, `angular.json`, `pom.xml`, `*.csproj`, file OpenAPI…). Kết quả là danh sách "Detected" có độ tin cậy (confidence). Người dùng có thể sửa, xoá, thêm. Kết quả detect được đánh dấu là phân tích tĩnh, **không phải AI**.
4. **Environments:** tối thiểu 1 môi trường. Mỗi môi trường có name, base URL, API base URL, biến (key/value, đánh dấu secret thì hiển thị `••••`), data isolation (`shared` | `isolated-schema` | `ephemeral`).
5. **Review:** tóm tắt, bấm Create, toast, chuyển tới project detail.
- Validate theo từng bước (Zod). Nút Next chỉ bật khi bước hợp lệ.
- Rời trang khi có thay đổi chưa lưu thì hiện confirm (guard). Nút Create chống double-submit.

**Detail** `/projects/:id/:tab`: header gồm tên, tech badges, actions (Edit, Run tests).
- **Overview tab:** stats của project (derived), recent runs, coverage theo module (Phase 2+), trace summary.
- **Configuration tab:** form chỉnh test config (default browser, timeout, retries, parallel workers, AI provider mặc định cho project, masking rules áp dụng).
- **Source tab:** thông tin kết nối, lần sync cuối, nút "Re-sync" và "Re-detect technology", lịch sử detect.
- **Environments tab:** bảng môi trường, thêm / sửa trong drawer, đặt mặc định, xoá có confirm (bị chặn nếu đang có run chạy trên môi trường đó).
- **Not found** (`/projects/unknown`): error-state "Project not found" và link về danh sách.

### 8.3 Source Explorer
**Layout 3 cột:** cây source (trái, 280px) | nội dung (giữa) | inspector (phải, 360px, thu gọn được).
```
┌ Tree ──────────────┐┌ checkout-form.component.ts ────────────────┐┌ Inspector ───────────────┐
│ ▾ apps/            ││ [Code] [Structure] [Dependencies]          ││ Component · Angular       │
│   ▾ checkout/      ││                                            ││ Form: ReactiveForm (7 fld)│
│     ◉ checkout-form││  (code viewer, highlight các field)        ││ ✓ email  required,email   │
│ ▸ libs/            ││                                            ││ ✓ cardNo pattern /^\d{16}/│
│ Filters: [Forms][Models][Changed]                               ││ Used by: 3 · Uses: 5      │
└────────────────────┘└────────────────────────────────────────────┘│ [✦ Generate scenarios]    │
                                                                     └───────────────────────────┘
```
- Header có banner framework detection (Angular 18 · Nx · Native Federation, 3 remotes).
- Bộ lọc nhanh trên cây: Components, Forms, Models/Interfaces, Services, **Changed since last analysis** (Source Change Detection, file đổi có chấm cam).
- Tab **Structure**: danh sách Module / Component / Form / Model dạng bảng có thể tìm kiếm.
- Tab **Dependencies**: đồ thị phụ thuộc (ECharts graph) hoặc danh sách "imports / imported by", giới hạn độ sâu.
- Inspector cho Form: field, kiểu, validators (đọc từ phân tích tĩnh), custom validators được đánh cờ "needs business rule".
- CTA "Generate scenarios" mở Scenario Generator với form hoặc model đã chọn làm ngữ cảnh.
- **Empty:** project chưa kết nối source thì có CTA mở tab Source của project.

### 8.4 API Explorer
**Layout 2 cột:** danh sách endpoint nhóm theo tag (trái) | chi tiết operation (phải).
- **Import:** dialog cho URL, file (JSON/YAML) hoặc lấy từ source đã kết nối. Hiển thị kết quả parse: số operations, schemas, và **warnings** (thiếu example, schema lỏng).
- **Endpoint list:** method badge (GET xanh lá, POST primary, PUT/PATCH warning, DELETE danger, nền soft), path dạng mono, cờ "no tests". Có search và filter theo method/tag.
- **Operation detail:** các tab Parameters (bảng: in, name, type, required, constraints) | Request body (`schema-viewer`) | Responses (theo status code) | **Analysis** (ràng buộc suy ra: min/max, enum, pattern, nullable, boundary đề xuất) | Tests (test đã có, nút "✦ Generate API tests").
- Đổi phiên bản spec thì hiển thị diff: endpoint thêm / xoá / thay đổi breaking.

### 8.5 AI Workspace
**Layout:** danh sách session (trái, 260px) | chat (giữa) | context và telemetry (phải, 340px).
```
┌ Sessions ─────┐┌ Provider: [Claude ▾] Model: [claude-sonnet… ▾]  Mode: [Chat|Task] ┐┌ Context ───────────┐
│ + New session ││                                                                  ││ ▣ checkout-form.ts  │
│ Today         ││  You: Generate negative cases for checkout form                  ││ ▣ OpenAPI: /orders  │
│  Checkout neg…││  ✦ Claude: (streaming…) tool: read_form_schema ✓                 ││ ＋ Add context      │
│ Yesterday     ││     ┌ AI suggestion: 9 scenarios ────── [Review in Generator] ┐  ││ Tokens: 12.4k/200k  │
│  Payment API… ││     └────────────────────────────────────────────────────────┘  ││ ▓▓▓░░░░░░           │
└───────────────┘│  [Message…                                       ] [Send ⏎]      ││ Cost est: $0.04     │
                 └──────────────────────────────────────────────────────────────────┘│ Execution log ▸     │
                                                                                     └─────────────────────┘
```
- **Provider / Model selector:** lấy từ Settings › AI Providers. Hiện loại adapter (`Model API` | `Agent runtime`). Với Kiro, Mode chỉ có "Task" và token hiển thị "—" kèm tooltip (A6).
- **Context:** gắn file, form, model, endpoint, dataset, test case từ các module khác, hoặc qua `@` mention trong ô chat. Có ước lượng token cho từng mục.
- **Tin nhắn AI:** streaming. Tool call hiển thị dạng các dòng thu gọn (tên tool, thời gian, kết quả). Kết quả có cấu trúc (scenario, dataset) được render bằng `ai-suggestion` kèm nút điều hướng sang module chuyên trách. **Không có nút "apply thẳng"**: mọi thứ đi qua màn hình review.
- **Task History:** tab ở cột trái, liệt kê task (sinh scenario, phân tích lỗi…) với trạng thái, thời lượng, token.
- **Execution log:** drawer hiển thị log thô theo thời gian (request, tool call, lỗi) phục vụ debug.

### 8.6 Test Scenario Generator
**Luồng 3 bước dạng ngang** (không phải wizard khoá cứng):
1. **Target:** chọn form, endpoint, component, business rule (combobox đa nguồn), hoặc nhập yêu cầu tự do.
2. **Strategy:** checkbox Positive / Negative / Boundary / Business rule. Chọn độ sâu (Quick / Standard / Exhaustive), provider, model.
3. **Review:** danh sách scenario do AI sinh (khối `ai-suggestion`), nhóm theo loại. Mỗi scenario có tiêu đề, loại, priority đề xuất, steps tóm tắt, dữ liệu cần (link sang Data Generator). Thao tác: Accept / Edit (inline) / Reject / Regenerate, chọn nhiều để thao tác hàng loạt.
- **Export:** Accept xong thì "Create test cases (N)" đưa vào Test Case Manager, có trace link về scenario và target. Ngoài ra export Markdown / CSV / JSON.
- Thanh tiến trình khi đang sinh. Có Cancel. Nếu lỗi provider thì error-state có nút "Retry with another model".

### 8.7 Test Case Manager
**Layout:** bảng (trái, chiếm phần lớn) + panel chi tiết (phải, khi chọn) hoặc trang chi tiết `/ai/test-cases/:id`.
- Cột: ID mono (`TC-0142`), Title, Type, Priority (P0–P3), Severity, Tags, Automation (manual / automated / ai-draft), Last result, Version.
- Bộ lọc lưu được ("saved views"). Bulk actions: tag, đổi priority, export, xoá.
- **Chi tiết:** Steps có thể kéo thả sắp xếp (CDK drag-drop), mỗi step gồm Action + Expected result + Data binding (chọn field từ dataset). Có Preconditions, Tags, link tới Scenario, Dataset, Automation script.
- **Versioning:** mỗi lần lưu tạo version mới. Tab History có `diff-viewer` giữa 2 version và nút Restore.
- **Import / Export:** CSV, JSON, Markdown. Import có bước preview và báo lỗi theo dòng.
- Test case có `origin: 'ai'` mà chưa được duyệt thì hiện badge "AI draft" và **không được đưa vào run** cho tới khi bấm "Mark reviewed".

### 8.8 Data Studio
**Mục đích:** "IDE cho test data". **Layout 3 cột:** schema tree (trái) | data grid (giữa) | field inspector (phải).
- Nguồn schema: OpenAPI schema, TypeScript interface (từ Source Explorer), Form model, hoặc tự định nghĩa.
- **Field Explorer:** mỗi field có type, format, constraints, sensitivity (PII: email, phone, card… → masking rule), generator gán sẵn.
- **Dataset Management:** tab các dataset thuộc schema đang chọn. Tạo, nhân bản, đổi tên.
- **Data Preview:** grid sửa inline, cell lỗi validate gạch đỏ kèm tooltip. Toggle "Show masked".

### 8.9 Data Generator
**Layout:** form cấu hình (trái, 400px) | preview kết quả (phải).
- **Mode:** By schema | By field | By business rules | AI-assisted.
- **Category:** Positive / Negative / Boundary (chọn nhiều). Boundary tự suy ra từ constraint (min-1, min, max, max+1, rỗng, null, unicode, quá dài).
- **Bulk:** số lượng (1–10.000), seed (để tái lập được), locale.
- **AI-assisted:** mô tả bằng lời ("khách hàng VIP ở Hà Nội có 3 đơn huỷ"). Kết quả AI hiện purple, kèm cột **Validation** (✓ / ✗ + lý do). **Nút "Save as dataset" chỉ lưu các bản ghi pass validation**, bản ghi lỗi có thể sửa hoặc loại bỏ. Đây là nguyên tắc 4 thể hiện ra UI.

### 8.10 Data Validation
- Chọn dataset (+ version) và rule set. Rule set gồm Required / Type / Format / Constraint / Business rule / Dependency (field A phụ thuộc field B).
- **Rule editor:** bảng rule, business rule viết bằng biểu thức có kiểm tra cú pháp (ví dụ `order.total == sum(order.items[].price * qty)`). Có thể "✦ Suggest rules" từ AI, rule do AI gợi ý phải Accept từng cái.
- **Validation Report:** tổng quan pass/fail theo rule (bar ngang), bảng lỗi (record, field, rule, message), export. Lịch sử các lần validate.

### 8.11 Data Repository
- **Library:** bảng hoặc grid dataset: name, schema, records, version, tags, used by (số test case / run), masking, cập nhật lần cuối. Search, filter (schema, tag, project, có PII).
- **Dataset detail** `/data/repository/:id`: tab Records, Versions (timeline + diff giữa các version), Usage (traceability: test case nào, run nào dùng version nào), Settings.
- Import (CSV/JSON có mapping cột → field) và Export (chọn version, masked hay không).

### 8.12 Data Lifecycle
**Theo môi trường:** cột trái là danh sách environment của project kèm chế độ isolation. Bên phải là các thao tác.
- Actions: **Seed** (chọn dataset + version, đích), **Reset** (về snapshot), **Clone** (env → env, tuỳ chọn mask), **Cleanup** (theo tag, theo run, theo tuổi).
- Mọi thao tác phá huỷ đều có **dry-run preview** (bao nhiêu bản ghi bị ảnh hưởng), sau đó confirm bằng cách gõ tên environment.
- Timeline thao tác (ai, khi nào, kết quả). Mỗi lần seed gắn với run nào.

### 8.13 Browser Testing
- **Suites và Specs:** cây suite / spec (file Playwright `.spec.ts`), trạng thái lần chạy cuối.
- **Hai chế độ (A7):**
  - **Explore with AI (Playwright MCP):** nhập mục tiêu ("đăng nhập và thanh toán bằng thẻ test"). Hiện các bước agent đang làm cùng screenshot thumbnail. Kết thúc thì "✦ Generate spec" ra code `.spec.ts` (code viewer, AI badge). Lưu thành spec ở trạng thái draft.
  - **Run specs (Playwright Test):** chọn spec, environment, browser (Chromium / Firefox / WebKit), dataset binding, workers, sau đó bấm Run và tạo Test Run.
- Spec draft do AI sinh phải được review (xem diff, Approve) mới được vào suite chính.

### 8.14 API Testing
- Danh sách API test nhóm theo endpoint (lấy từ API Explorer). Editor cho một test gồm: request (method, path, params, body có binding từ dataset), assertions (status, schema match, JSONPath, thời gian), chain (lấy biến từ response trước).
- **Try it** chạy một request (mock), hiển thị response, thời gian, và kết quả từng assertion.
- Chạy theo bộ thì tạo Test Run (giống Browser).

### 8.15 Test Execution
**Danh sách run** `/automation/runs`: bảng (ID, suite, project, env, trigger: manual / schedule / CI, status, pass/fail/skip, duration, started). Filter, live update cho run đang chạy. Nút "New run" mở drawer cấu hình.

**Chi tiết run** `/automation/runs/:id`:
```
┌ RUN-2291 · Checkout smoke · staging · chromium    ● Failed  2 failed / 46 passed  3m12s  [Re-run failed] ┐
│ ┌ Tests ─────────────────────────┐┌ checkout › pay with expired card ─────────────────────────────────┐ │
│ │ ✗ pay with expired card   4.1s ││ [Steps] [Error] [Screenshots] [Trace] [Logs] [Data] [✦ Analysis]  │ │
│ │ ✗ apply invalid coupon    2.0s ││  Error: expect(locator).toHaveText("Card expired")                │ │
│ │ ✓ guest checkout          3.3s ││  Received: "Payment failed"                                       │ │
│ │ …                              ││  ✦ Likely cause: error message changed in commit a1b2c3 …         │ │
│ └────────────────────────────────┘└───────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```
- Tab **Data** cho biết dataset và version đã dùng (nguyên tắc 5 và 6).
- **Failure Analysis** (AI): gom nhóm lỗi giống nhau, đoán nguyên nhân (selector đổi, dữ liệu, môi trường, bug thật), đề xuất hành động (cập nhật selector: mở diff spec; báo bug: export).
- **Trace:** nút mở Playwright Trace Viewer (Phase 8 serve file trace; giai đoạn mock dùng ảnh và placeholder).
- Run đang chạy: progress theo thời gian thực (mock interval), log stream, nút Cancel.

### 8.16 Reports
- Bộ lọc: project, environment, khoảng thời gian, suite.
- Nội dung: xu hướng pass rate, **flaky tests** (pass/fail xen kẽ), thời lượng p50/p95, top failing tests, độ phủ (test case automated / tổng; endpoint có test / tổng; form có scenario / tổng).
- Export PDF/HTML (Phase 8), chia sẻ link.
- Mọi số liệu derive từ run và test case (mục 5.5).

### 8.17 Settings
- **AI Providers:** danh sách provider (Claude, Kiro, "Custom OpenAI-compatible"…). Mỗi provider có: loại adapter (`model-api` | `agent-runtime`), trạng thái, auth (API key ref, hiển thị `sk-…a1b2`, không bao giờ hiện full), models được bật, giới hạn token / ngân sách tháng, **routing rules** (task type → provider/model, ví dụ: scenario generation → Claude Sonnet; failure analysis → Claude Opus; repo-wide refactor test → Kiro). Nút "Test connection". Tab Usage hiển thị token theo provider và task (chịu được dữ liệu thiếu của Kiro).
- **Integrations:** Git providers (GitHub, GitLab, Bitbucket), CI (GitHub Actions, GitLab CI, Jenkins: webhook URL + token), Issue tracker (Jira), Notifications (Slack, Teams), **MCP servers** (Playwright MCP, server tuỳ chỉnh: command / URL, trạng thái).
- **Configuration:** workspace defaults (timezone, ngôn ngữ, retention của run và artifact, masking rules mặc định, giới hạn song song của runner), Danger zone (reset demo data).

---

## 9. Mô hình dữ liệu domain (contracts)

Các entity chính trong `@tg/contracts` (Zod schema, type suy ra bằng `z.infer`). ID có kiểu branded (`ProjectId`, `RunId`…).

| Entity | Trường chính |
|---|---|
| `Project` | id, slug, name, description, tags, status (`active`/`archived`), source: `SourceConnection`, techStack: `DetectedTechnology[]`, environments: `Environment[]`, config: `ProjectTestConfig`, createdAt, updatedAt |
| `SourceConnection` | discriminated union `git` {url, branch, authRef?} \| `local` {path} \| `openapi` {specUrl? \| fileName?}; lastSyncedAt, status (`connected`/`error`/`never`) |
| `DetectedTechnology` | kind (`framework`/`build`/`architecture`/`backend`/`api-spec`/`language`), name, version?, confidence 0–1, evidence (file path), source (`static`/`manual`) |
| `Environment` | id, name, baseUrl, apiBaseUrl?, variables: `{key, value, secret}[]`, isolation (`shared`/`isolated-schema`/`ephemeral`), isDefault |
| `TestCase` | id, key (`TC-0001`), projectId, title, type, priority P0–P3, severity, tags, steps, origin (`manual`/`ai`), reviewStatus (`draft`/`reviewed`), automation (`manual`/`automated`), version, trace: `TraceLink[]` |
| `TestRun` | id, key (`RUN-0001`), projectId, environmentId, suite, trigger, status, startedAt, finishedAt?, counts {passed, failed, skipped, flaky}, datasetRefs: `{datasetId, version}[]` |
| `Dataset` | id, name, schemaRef, version, records, tags, masking, origin, validation: `{status, passed, failed, ranAt}` |
| `AiProvider` | id, name, adapterKind (`model-api`/`agent-runtime`), status, models, authRef, usageSupported: boolean |
| `TraceLink` | from {type, id}, to {type, id}, relation (`derived-from`/`uses`/`validates`/`executed-by`) |
| `SystemComponentStatus` | component, status (`operational`/`degraded`/`down`), detail, checkedAt |

---

## 10. Mock data (demo thực tế, có kiểm soát)

5 project mẫu, phủ đúng các loại dự án spec yêu cầu:

| Project | Tech | Source |
|---|---|---|
| Checkout Web | Angular 18, Nx, Native Federation (host + 3 remotes) | git |
| Customer Portal | React 19, Vite, Module Federation | git |
| Admin Console | Vue 3, Vite | local |
| Payment API | Spring Boot 3, OpenAPI 3.0 | git + openapi |
| Order Service | .NET 8, REST, OpenAPI 3.1 | openapi |

- Test case, run (khoảng 90 ngày lịch sử) và dataset được **sinh từ generator có seed cố định**. Tỉ lệ pass/fail theo từng project được cấu hình ở generator (ví dụ Checkout ổn định, Payment API có nhóm flaky). KPI vì vậy hợp lý và luôn khớp giữa các trang.
- Thời gian tương đối tính theo `now` lúc seed, nên demo hôm nào cũng có "run 12 phút trước".
- Có fixture "edge" để test UI: tên project 80 ký tự, project không có environment nào ngoài default, run bị cancelled, dataset 5.000 dòng.

---

## 11. Accessibility & chất lượng
- Điều hướng được hoàn toàn bằng bàn phím. Thứ tự focus hợp lý. Dialog có focus trap (CDK).
- Toàn bộ status có **icon và chữ**, không chỉ dựa vào màu.
- `prefers-reduced-motion`: tắt pulse và hiệu ứng chuyển cảnh.
- Text dài: truncate kèm tooltip. Bảng lớn: virtual scroll.
- E2E chạy axe trên mọi route chính, không cho phép lỗi mức `serious` hoặc `critical`.

---

## 12. Lộ trình triển khai

Mỗi phase có plan riêng trong `docs/superpowers/plans/`. Phase nào xong cũng đều chạy được và demo được.

| Phase | Nội dung | Plan |
|---|---|---|
| **1** | Workspace + Design System + Shell + Overview + Projects | `2026-12-08-phase-1-shell-overview-projects.md` (chi tiết) |
| 2 | Source Explorer + API Explorer | viết khi Phase 1 xong |
| 3 | AI Workspace + AI panel + mock AI adapter (streaming, tool calls) | 〃 |
| 4 | Test Scenario Generator + Test Case Manager (versioning, import/export) | 〃 |
| 5 | Data Studio, Generator, Validation, Repository, Lifecycle | 〃 |
| 6 | Browser Testing, API Testing, Test Execution, Reports | 〃 |
| 7 | Settings: AI Providers, Integrations, Configuration | 〃 |
| 8 | Backend: NestJS API, Runner, Claude Agent SDK, Kiro CLI adapter, Playwright Test/MCP; thay mock bằng `Http*Repository` | spec riêng |

Lý do mỗi phase có plan riêng: các phase sau phụ thuộc vào component và contract chốt ở Phase 1. Viết chi tiết trước sẽ dễ lệch. Phase 1 là phần có rủi ro cao nhất về nhất quán UI, nên được viết chi tiết nhất.

---

## 13. Để lại cho người triển khai
- Thời lượng animation, chi tiết pixel của từng icon, copy chính xác của empty state (theo tông: ngắn, chủ động, có CTA).
- Chọn đúng phiên bản patch của các thư viện tại thời điểm cài.
- Có dùng zoneless hay không: tuỳ mức ổn định của bản Angular hiện hành.

## 14. Câu hỏi mở cho bạn
1. **A2:** Thực tế TestLab chạy ở đâu (máy dev, server nội bộ, cloud)? Câu trả lời ảnh hưởng tới loại source connection và cách Runner, Kiro truy cập code.
2. **A3:** UI tiếng Anh hay tiếng Việt?
3. Có cần đăng nhập và phân quyền ngay từ Phase 8 không, hay vẫn một người dùng?
