# TG TestLab · UI mockups (HTML)

Bản xuất HTML tĩnh của toàn bộ 22 màn hình TG TestLab, dữ liệu mẫu. Thiết kế chi tiết nằm ở
[`docs/superpowers/specs/2026-12-08-tg-testlab-ui-ux-design.md`](../../docs/superpowers/specs/2026-12-08-tg-testlab-ui-ux-design.md),
kế hoạch Phase 1 ở [`docs/superpowers/plans/2026-12-08-phase-1-shell-overview-projects.md`](../../docs/superpowers/plans/2026-12-08-phase-1-shell-overview-projects.md).

## Cách xem

**Xem nhanh trên GitHub:** cuộn xuống bảng bên dưới, mỗi màn có ảnh chụp (1440 px, độ nét 2x).

**Bấm thử như app thật:** GitHub không chạy trang HTML, nên cần tải repo về máy:

```bash
git clone -b claude/zen-newton-mfre3u https://github.com/trangioi1999/tg-testlab.git
```

Rồi mở file `design/ui-mockups/index.html` bằng trình duyệt (bấm đúp là được, không cần server, không cần `npm install`).
Trong mỗi màn: menu bên trái chuyển màn, các nút lọc, tab, công tắc, checkbox đều bấm được; nút **☰ All screens** góc phải dưới quay về danh sách.
Font Inter và JetBrains Mono tải từ Google Fonts, không có mạng thì trình duyệt dùng font thay thế.

**Chia sẻ bằng link (tuỳ chọn):** bật GitHub Pages cho repo (Settings → Pages, chọn nhánh) rồi mở
`https://<user>.github.io/tg-testlab/design/ui-mockups/`.

## Cấu trúc thư mục

| Đường dẫn | Là gì |
|---|---|
| `index.html` | Trang tổng hợp, nhóm theo menu |
| `screens/*.html` | 22 màn hình chạy độc lập |
| `screens/dc-runtime.js` | Runtime nhỏ dựng giao diện từ template (viết riêng cho bản xuất này) |
| `screens/bundle.js` | Template + logic của các màn, sinh tự động từ `source/` |
| `screenshots/*.png` | Ảnh chụp từng màn |
| `source/*.dc.html`, `source/canvas.json` | Mã nguồn gốc trên canvas thiết kế (Sidebar, Topbar là component dùng chung) |
| `tools/` | Script build và chụp ảnh |

## Sửa và build lại

Sửa file trong `source/`, rồi:

```bash
npm install
```

```bash
npm run build
```

```bash
npm run screenshots
```

`build` sinh lại `screens/` và `index.html`. `screenshots` mở từng màn bằng Chromium (Playwright), báo lỗi nếu có lỗi console hoặc ô `{{ }}` chưa được điền, rồi chụp lại `screenshots/`.

## Danh sách màn hình

### Workspace

| Màn hình | Nội dung | Mở |
|---|---|---|
| **Overview**<br><img src="screenshots/Main.png" width="360" alt="Overview"> | KPI, hoạt động gần đây, lần chạy đang chạy | [HTML](screens/Main.html) · [ảnh](screenshots/Main.png) |
| **Projects**<br><img src="screenshots/Projects.png" width="360" alt="Projects"> | Danh sách dự án, lọc framework, trạng thái rỗng | [HTML](screens/Projects.html) · [ảnh](screenshots/Projects.png) |
| **New project wizard**<br><img src="screenshots/ProjectWizard.png" width="360" alt="New project wizard"> | Tạo dự án 5 bước | [HTML](screens/ProjectWizard.html) · [ảnh](screenshots/ProjectWizard.png) |
| **Project detail**<br><img src="screenshots/ProjectDetail.png" width="360" alt="Project detail"> | Chi tiết dự án, 4 tab | [HTML](screens/ProjectDetail.html) · [ảnh](screenshots/ProjectDetail.png) |
| **Source Explorer**<br><img src="screenshots/SourceExplorer.png" width="360" alt="Source Explorer"> | Duyệt mã nguồn, cấu trúc, phụ thuộc | [HTML](screens/SourceExplorer.html) · [ảnh](screenshots/SourceExplorer.png) |
| **API Explorer**<br><img src="screenshots/APIExplorer.png" width="360" alt="API Explorer"> | Danh sách operation, schema, ví dụ | [HTML](screens/APIExplorer.html) · [ảnh](screenshots/APIExplorer.png) |

### AI Intelligence

| Màn hình | Nội dung | Mở |
|---|---|---|
| **AI Workspace**<br><img src="screenshots/AIWorkspace.png" width="360" alt="AI Workspace"> | Chat với Claude / Kiro, duyệt đề xuất | [HTML](screens/AIWorkspace.html) · [ảnh](screenshots/AIWorkspace.png) |
| **Scenario Generator**<br><img src="screenshots/ScenarioGenerator.png" width="360" alt="Scenario Generator"> | Sinh kịch bản theo loại, quyết định | [HTML](screens/ScenarioGenerator.html) · [ảnh](screenshots/ScenarioGenerator.png) |
| **Test Case Manager**<br><img src="screenshots/TestCaseManager.png" width="360" alt="Test Case Manager"> | Quản lý test case, bước, lịch sử | [HTML](screens/TestCaseManager.html) · [ảnh](screenshots/TestCaseManager.png) |

### Test Data

| Màn hình | Nội dung | Mở |
|---|---|---|
| **Data Studio**<br><img src="screenshots/DataStudio.png" width="360" alt="Data Studio"> | Bảng dữ liệu, che dữ liệu nhạy cảm | [HTML](screens/DataStudio.html) · [ảnh](screenshots/DataStudio.png) |
| **Data Generator**<br><img src="screenshots/DataGenerator.png" width="360" alt="Data Generator"> | Sinh dữ liệu theo chế độ, ẩn bản ghi lỗi | [HTML](screens/DataGenerator.html) · [ảnh](screenshots/DataGenerator.png) |
| **Data Validation**<br><img src="screenshots/DataValidation.png" width="360" alt="Data Validation"> | Kết quả kiểm tra theo nhóm luật | [HTML](screens/DataValidation.html) · [ảnh](screenshots/DataValidation.png) |
| **Data Repository**<br><img src="screenshots/DataRepository.png" width="360" alt="Data Repository"> | Dataset và phiên bản | [HTML](screens/DataRepository.html) · [ảnh](screenshots/DataRepository.png) |
| **Data Lifecycle**<br><img src="screenshots/DataLifecycle.png" width="360" alt="Data Lifecycle"> | Seed / Reset / Clone / Cleanup theo môi trường | [HTML](screens/DataLifecycle.html) · [ảnh](screenshots/DataLifecycle.png) |

### Automation

| Màn hình | Nội dung | Mở |
|---|---|---|
| **Browser Testing**<br><img src="screenshots/BrowserTesting.png" width="360" alt="Browser Testing"> | Khám phá bằng AI (Playwright MCP), chạy spec | [HTML](screens/BrowserTesting.html) · [ảnh](screenshots/BrowserTesting.png) |
| **API Testing**<br><img src="screenshots/APITesting.png" width="360" alt="API Testing"> | Bộ test API, thử request | [HTML](screens/APITesting.html) · [ảnh](screenshots/APITesting.png) |
| **Test Execution**<br><img src="screenshots/TestRuns.png" width="360" alt="Test Execution"> | Các lần chạy, lọc trạng thái | [HTML](screens/TestRuns.html) · [ảnh](screenshots/TestRuns.png) |
| **Test run detail**<br><img src="screenshots/TestRun.png" width="360" alt="Test run detail"> | Chi tiết một lần chạy, phân tích lỗi bằng AI | [HTML](screens/TestRun.html) · [ảnh](screenshots/TestRun.png) |
| **Reports**<br><img src="screenshots/Reports.png" width="360" alt="Reports"> | Tỉ lệ pass, coverage, test flaky, test chậm | [HTML](screens/Reports.html) · [ảnh](screenshots/Reports.png) |

### Settings

| Màn hình | Nội dung | Mở |
|---|---|---|
| **AI Providers**<br><img src="screenshots/AIProviders.png" width="360" alt="AI Providers"> | Claude, Kiro, LLM nội bộ, luật định tuyến | [HTML](screens/AIProviders.html) · [ảnh](screenshots/AIProviders.png) |
| **Integrations**<br><img src="screenshots/Integrations.png" width="360" alt="Integrations"> | Git host, CI, issue tracker, MCP server | [HTML](screens/Integrations.html) · [ảnh](screenshots/Integrations.png) |
| **Configuration**<br><img src="screenshots/Configuration.png" width="360" alt="Configuration"> | Cấu hình chung, lưu trữ, luật che dữ liệu | [HTML](screens/Configuration.html) · [ảnh](screenshots/Configuration.png) |
