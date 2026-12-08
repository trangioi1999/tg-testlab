# TG TestLab – Spec bản demo (POC, local-first)

- **Ngày:** 2026-12-08
- **Trạng thái:** Draft – chờ review
- **Thay thế:** `2026-12-08-tg-testlab-ui-ux-design.md` (spec 23 màn) và plan `2026-12-08-phase-1-shell-overview-projects.md`. Hai file cũ giữ lại để tra cứu, không làm theo nữa.
- **Mockup:** `design/poc-mockups/` (xem mục 12).

> Mục đánh dấu **[Giả định]** là chỗ chưa có câu trả lời chắc chắn, cần soát khi review.

---

## 1. Mục tiêu

Một công cụ automation testing cho **API** và **E2E (Playwright)** mà cả team Dev/QA dùng chung. Bản này là **demo để chứng minh khả thi**: chạy trên máy từng người, dữ liệu nằm trong Git. Demo thành công thì xin server và chuyển dữ liệu sang database.

Xuất phát điểm: **chưa có test case nào và chưa có code E2E nào.** TestLab phải tự tạo ra chúng.

### Demo phải chứng minh được
1. **Test API sau khi BE deploy:** kéo file OpenAPI từ GitLab, tự sinh smoke test, chạy và ra báo cáo đạt/fail. Có job GitLab CI chạy tự động.
2. **E2E nhiều user theo quy trình:** ghi lại một workflow Maker → Checker → Approver. Tới mỗi bước TestLab tự switch user (Keycloak + Service Agreement). Sau đó chạy lại tự động, có video, ảnh và trace.
3. **Test case là đầu ra:** sinh tài liệu test case từ workflow đã ghi, export Excel/Markdown.
4. *(Nếu kịp)* **Test theo ticket Jira:** ticket → MR trên GitLab → workflow và endpoint bị ảnh hưởng → chạy → comment kết quả về Jira.

### Không làm trong bản demo
- Server dùng chung, database, phân quyền. Hiện chỉ có Git và quyền trên GitLab.
- Visual Review (so với mockup), bản đồ độ phủ, AI sinh test validation từ source form. Để sau demo.
- Data generator, data lifecycle, nhiều AI provider, Integrations ngoài GitLab và Jira.

### Coi là thất bại dù vẫn chạy được
- Mật khẩu test user hoặc token nằm dạng rõ trong Git.
- Workflow ghi lại xong không chạy lại được lần thứ hai (selector vỡ, phụ thuộc dữ liệu cũ).
- AI tự áp dụng thay đổi vào test mà không có ai duyệt.
- Hai người sửa cùng một workflow, một người mất thay đổi mà không biết.

---

## 2. Bối cảnh hệ thống được test

| Mục | Nội dung |
|---|---|
| FE | Angular micro-frontend (Native Federation) trong Nx monorepo, code trên GitLab |
| BE | Nhiều service, mỗi service có file OpenAPI (yaml) trong repo GitLab |
| Đăng nhập | **Keycloak.** Sau khi có token phải chọn **Service Agreement (SA)**: `GET users/me` → `GET service-agreements` → `POST user-context`, lấy `contextId` từ header `x-user-context` |
| Lưu phiên | Token trong `sessionStorage`; `contextId`, `isLoggedIn` trong `localStorage`; cookie gateway và SSO đều `HttpOnly` |
| Đồng bộ tab | App có `SynchronizeSessionService` và BroadcastChannel. Cờ `got_session_data_st = 'synced'` và `checked_terminate_session = 'true'` chặn việc tự xin session từ tab khác và tự logout |
| Quy trình | Nhiều vai trò theo bước (Maker → Checker → Approver), mỗi bước có thể cần một SA khác |
| Quản lý công việc | Jira (Cloud hoặc Server/DC), mã ticket nằm trong tên branch và commit |

Kiến thức về luồng đăng nhập lấy từ extension **BPA User Switcher** của user. **[Giả định]** Tên key chính xác (`KEY_AREAS`), danh sách cookie và đường dẫn API context sẽ lấy từ mã nguồn extension, hiện chưa có.

---

## 3. Kiến trúc

### 3.1 Mô hình local-first, Git làm database

```
Máy của mỗi người
┌───────────────────────────────────────────────────────────────┐
│ npm start → http://localhost:4321                              │
│   app/     Web UI (Angular)                                    │
│   server/  Local server (Node): REST + SSE cho UI              │
│            ├─ Store (file YAML) ── git commit/pull/push        │
│            ├─ Jira / GitLab client (port từ task-pilot)        │
│            ├─ Runner: spawn `playwright test`                  │
│            ├─ Live session: Playwright library, Chromium có    │
│            │   giao diện, switch user, ghi thao tác            │
│            └─ AI: gọi `claude` CLI                             │
│   .testlab/  kết quả chạy, video, trace (gitignore)            │
└───────────────┬───────────────────────────────────────────────┘
                │ git
                ▼
          GitLab repo tg-testlab ──► GitLab CI: `testlab run api` sau khi BE deploy
```

- **Một repo duy nhất** chứa công cụ, dữ liệu và bộ test.
- Mọi thao tác đọc/ghi dữ liệu đi qua **interface Store**. Bản demo cài đặt bằng file YAML. Khi có server thì thêm bản PostgreSQL và một script import từ `data/`. UI, bộ test và engine không phải sửa.

### 3.2 Cấu trúc repo

```
tg-testlab/
  package.json            # npm workspaces: app, server, shared, tests
  shared/                 # Zod schema + type dùng chung (app, server, tests)
  app/                    # Angular (standalone, signals), không Nx
  server/                 # Node + Fastify
    src/store/            # interface Store + FileStore (YAML)
    src/git/              # đồng bộ Git
    src/integrations/     # jira/, gitlab/ (port từ task-pilot), http.ts
    src/session/          # Keycloak login, chọn SA, switch engine
    src/runner/           # hàng đợi job, chạy playwright, đọc kết quả
    src/live/             # live session + recorder
    src/ai/               # gọi claude CLI
    src/cli.ts            # `testlab ...` cho CI
  tests/                  # dự án Playwright
    playwright.config.ts
    fixtures/             # session (asRole/switchTo), data, api
    steps/                # hàm bước của workflow (sinh từ ghi lại, đã duyệt)
    workflows.spec.ts     # chạy workflow từ data/workflows/*.yaml
    api/                  # smoke test API sinh từ OpenAPI (sinh tự động, không sửa tay)
  data/                   # "database" (commit vào Git)
  secrets.enc.yaml        # mật khẩu test user, đã mã hóa
  .testlab/               # local, gitignore
  .gitlab-ci.yml
```

### 3.3 Tech stack

| Lớp | Lựa chọn | Ghi chú |
|---|---|---|
| UI | Angular (latest stable), standalone, signals, Angular CDK, Tailwind v4 | Team quen Angular |
| Server | Node 22, **Fastify**, Zod | **[Giả định]** Fastify thay NestJS cho nhẹ. Khi lên server có thể giữ nguyên |
| Realtime | Server-Sent Events | Tiến độ chạy, sự kiện live session |
| Test | `@playwright/test`, `ajv` + `ajv-formats` (kiểm tra schema) | |
| OpenAPI | `@apidevtools/swagger-parser`, `oasdiff` (CLI, tùy chọn) | |
| Git | `simple-git` | |
| Bí mật | Node `crypto` (AES-256-GCM) | Xem 6.3 |
| Token cá nhân | Keychain của hệ điều hành (`@napi-rs/keyring`); trong CI đọc biến môi trường | Giống tg-dock |
| AI | `claude` CLI headless (`claude -p --output-format json`) | **[Giả định]** Dev đã có `claude`. Thiếu thì tắt tính năng AI, phần còn lại vẫn chạy |
| Excel | `exceljs` | Export test case |

---

## 4. Dữ liệu (`data/`)

Mỗi thực thể là **một file YAML**. Khóa được ghi theo thứ tự cố định, thụt lề 2, để diff dễ đọc và ít conflict. Mọi file được parse qua Zod schema trong `shared/` khi đọc. File sai schema sẽ hiện lỗi trên UI chứ không làm sập app.

```
data/
  project.yaml                    # GitLab, Jira, repo FE/BE
  environments/<env>.yaml         # dev, staging, uat
  users/<env>/<username>.yaml     # test user theo môi trường
  roles.yaml                      # role logic → user theo từng môi trường
  openapi/sources.yaml            # repo BE nào, glob nào, commit đã kéo
  openapi/<service>/<file>.yaml   # bản sao file OpenAPI đã kéo về
  workflows/<id>.yaml
  test-cases/<id>.yaml
```

### 4.1 Schema chính

```yaml
# data/project.yaml
name: BPA
gitlab: { baseUrl: https://gitlab.company.vn }
jira:   { baseUrl: https://jira.company.vn, deployment: server, projectKeys: [BPA] }
frontend:
  repo: bpa/bpa-web             # GitLab project path
  localPath: ~/code/bpa-web     # mỗi người tự đặt, ghi đè trong .testlab/local.yaml
  nx: true
backend:
  - { service: payment, repo: bpa/payment-service, openapi: ["**/openapi*.yaml"] }
```

```yaml
# data/environments/uat.yaml
id: uat
name: UAT
appOrigin: https://bpa-uat.company.vn
apiBaseUrl: https://bpa-uat.company.vn/api
keycloak:
  issuer: https://sso-uat.company.vn/realms/bpa
  clientId: bpa-web
  loginMode: direct          # direct | redirect
landingPath: /home
```

```yaml
# data/users/uat/maker01.yaml
username: maker01
displayName: Nguyễn Văn A (Maker)
attributes: { branch: HN01 }
passwordRef: uat/maker01     # khóa trong secrets.enc.yaml
defaultContext: "Công ty ABC"
```

```yaml
# data/roles.yaml
roles:
  maker:    { uat: maker01,    staging: maker_stg }
  checker:  { uat: checker01,  staging: checker_stg }
  approver: { uat: approver01, staging: approver_stg }
```

```yaml
# data/workflows/duyet-lenh-thanh-toan.yaml
id: duyet-lenh-thanh-toan
name: Duyệt lệnh thanh toán
status: ready                 # draft | ready
tags: [payment]
actors:
  maker:    { role: maker,    context: "Công ty ABC" }
  checker:  { role: checker,  context: "Công ty ABC" }
  approver: { role: approver }
steps:
  - id: tao-lenh
    name: Tạo lệnh thanh toán
    actor: maker
    run: payment.createOrder           # hàm trong tests/steps/payment.ts
    with: { amount: 15000000, beneficiary: "Công ty XYZ" }
    captured:                          # do recorder ghi, dùng cho phân tích ảnh hưởng
      routes: [/payment/orders/new]
      remotes: [payment-mfe]
      apis: ["POST /payment-orders"]
  - id: kiem-tra
    name: Kiểm tra lệnh
    actor: checker
    run: payment.checkOrder
  - id: phe-duyet
    name: Phê duyệt
    actor: approver
    run: payment.approveOrder
    expect: { status: "Đã duyệt" }
```

```yaml
# data/test-cases/TC-0001.yaml
key: TC-0001
title: Maker tạo lệnh, Checker kiểm tra, Approver phê duyệt thành công
source: { workflow: duyet-lenh-thanh-toan }   # hoặc { jira: BPA-123 } hoặc { openapi: "POST /payment-orders" }
origin: recorded                              # recorded | ai-draft | manual
reviewStatus: reviewed                        # draft | reviewed
preconditions: ["Có SA Công ty ABC cho cả 3 user"]
steps:
  - { actor: maker, action: "Mở Tạo lệnh, nhập số tiền 15.000.000", expected: "Lệnh ở trạng thái Chờ kiểm tra", screenshot: true }
```

### 4.2 Đồng bộ Git và chống ghi đè
- Khởi động thì `git pull --rebase`, sau đó cứ 5 phút pull một lần (bỏ qua nếu đang có thay đổi chưa commit).
- Mỗi lần đọc một thực thể, server trả kèm `revision` (blob hash của file). Khi lưu, client gửi `baseRevision`. Nếu file trên đĩa đã khác thì trả **409**, UI hiện "Người khác vừa sửa" và cho xem diff, chọn giữ bản nào.
- **Lưu** = ghi file + `git commit` local, tác giả lấy từ `git config user.name/email`. Topbar có chip **"N thay đổi chưa đồng bộ"**, bấm vào thì `pull --rebase` rồi `push`. Rebase bị conflict thì dừng lại, liệt kê file conflict và cho chọn bản của mình hoặc bản trên remote cho từng file.
- `.testlab/` và `.testlab/local.yaml` (cấu hình riêng của từng máy) nằm trong `.gitignore`.

---

## 5. Kết nối GitLab, Jira và repo

Cấu hình theo tg-dock. Code client port từ task-pilot (TypeScript).

- **HTTP:** timeout 20s. Phân loại lỗi 401/403/404/429/timeout/network. Chỉ retry GET (một lần, theo `Retry-After`). Log che header `Authorization` và `PRIVATE-TOKEN`.
- **GitLab:** `PRIVATE-TOKEN`. Đọc file trong repo (`repository/tree` + `files/raw` theo ref), tìm MR theo mã Jira (title, branch, description), lấy diff của MR, pipeline.
- **Jira:** Cloud dùng Basic `email:token`, Server/DC dùng Bearer PAT. Đọc issue (summary, description dạng ADF chuyển sang text, acceptance criteria, attachments), tìm theo JQL, thêm comment, đính kèm file.
- **Token** của từng người nằm trong Keychain (service `tg-testlab`). UI chỉ biết `hasToken`. Comment lên Jira bằng token của người chạy, nên hiện đúng tên người đó.
- **Repo FE trên máy:** đường dẫn đặt trong `.testlab/local.yaml`. Dùng để đọc source MFE (khi AI làm sạch code ghi lại) và chạy `nx show projects --affected`.

---

## 6. Test user, role và switch engine

### 6.1 Đăng nhập một user (`loginAs`)
1. **Direct Access Grant:** `POST {issuer}/protocol/openid-connect/token` với `grant_type=password`. Gửi từ Node. Nếu gateway chặn thì gửi từ trong page qua `page.evaluate` (giống `postFormInTab` của extension).
2. `GET users/me`, rồi `GET service-agreements`, chọn SA có tên chứa `context`; không khớp thì báo lỗi rõ ràng (khác extension: **không** lấy SA đầu tiên, vì test cần chính xác).
3. `POST user-context`, lấy `contextId` từ header `x-user-context`.
4. Trả về `Session { username, origin, tokens, contextId, contextName, expiresAt }`, cache trong bộ nhớ của lần chạy.
5. `loginMode: redirect` (realm chưa bật Direct Grant): điền form Keycloak, rồi click card SA theo tên. Chỉ thử một lần.

### 6.2 Áp session vào trình duyệt và switch
Hai chế độ, chọn khi chạy (`--session-mode`):

| Chế độ | Cách làm | Mặc định cho |
|---|---|---|
| `isolated` | Mỗi actor một `BrowserContext`. Ghi token bằng `addInitScript` (chỉ ghi khi `sessionStorage` chưa có token, để không đè token app vừa xoay) | CI, chạy hàng loạt |
| `same-window` | Một context, một tab. Switch như `runSwitch` của extension: `clearCookies` → `addCookies` → xóa key phiên ở cả hai storage → ghi token và `contextId` → đặt `got_session_data_st`, `checked_terminate_session` → `page.goto(landing hoặc URL hiện tại)` | Live session, video liền mạch cả quy trình |

`switchTo(actor)`: session trong cache còn hạn (access token còn hạn hoặc refresh được) và đúng SA thì switch nhanh, nếu không thì `loginAs` lại. Mọi lần switch được ghi thành một mốc trong trace và video ("→ checker01 · Công ty ABC").

### 6.3 Mật khẩu
- `secrets.enc.yaml` commit vào Git, mã hóa từng giá trị bằng AES-256-GCM. Khóa nằm trong biến `TESTLAB_KEY` (file `.env` local, hoặc GitLab CI masked variable). Khóa được phát riêng cho từng người, không qua Git.
- UI chỉ hiện `••••`. Nút "Hiện" chỉ hoạt động khi máy có khóa. Thiếu khóa thì UI báo "Chưa có TESTLAB_KEY" và chặn mọi lần chạy cần đăng nhập.
- **[Giả định]** Dùng một khóa chung cho cả team (đơn giản, phù hợp demo). Lên server thì chuyển sang vault.

### 6.4 Kiểm tra tình trạng user
Nút "Kiểm tra" (cho một user hoặc tất cả) chạy `loginAs` thật. Kết quả gồm OK, sai mật khẩu, bị khóa, không có SA yêu cầu. Kết quả lưu ở `.testlab/user-health.json` (không commit).

---

## 7. Test API từ OpenAPI

1. **Kéo spec:** theo `openapi/sources.yaml`, quét repo BE trên GitLab theo glob và ref (mặc định `develop`). Chỉ lấy file có khóa `openapi:` hoặc `swagger:`. Lưu vào `data/openapi/<service>/`, ghi lại commit SHA. Lần kéo sau thì hiện diff: endpoint thêm, xóa, đổi, breaking (dùng `oasdiff` nếu có, không có thì so đơn giản theo path, method và schema).
2. **Sinh smoke test** (`tests/api/<service>.spec.ts`, sinh lại mỗi lần kéo spec). Với mỗi operation:
   - Không có token thì mong đợi 401/403.
   - Có token của role được cấu hình cho service (mặc định `maker`) và tham số mẫu (lấy từ `example`, hoặc giá trị tối thiểu hợp lệ theo schema): status nằm trong danh sách `responses` đã khai báo, và **body khớp schema** (AJV).
   - Request body thiếu field `required` thì mong đợi 400 hoặc 422.
   - Operation có path param cần dữ liệu thật: lấy từ `data/openapi/fixtures.yaml` (người dùng điền). Chưa có thì đánh dấu **skipped – cần dữ liệu**, không tính là fail.
   - Mặc định chỉ chạy method an toàn (GET). POST/PUT/DELETE chỉ chạy khi môi trường bật `allowMutations: true`.
3. **CI:** job `api-smoke` trong `.gitlab-ci.yml`, kích hoạt bằng pipeline trigger từ pipeline deploy của BE (truyền `ENV`, `SERVICE`). Chạy `npx testlab run api --env $ENV --service $SERVICE`. Kết quả là artifact JUnit + HTML; nếu biến `JIRA_ISSUE` có giá trị thì comment lên ticket đó.

---

## 8. Workflow: ghi lại, làm sạch, chạy

### 8.1 Live session và ghi lại
- Server mở **Chromium có giao diện** bằng Playwright library, ở chế độ `same-window`. UI TestLab là bảng điều khiển: danh sách bước, user của bước hiện tại, các nút **Switch sang user này**, **Bước tiếp theo**, **Chạy tự động bước này**, **Ghi lại**, **Dừng**.
- **Recorder:** script tiêm vào trang (`addInitScript` + `exposeBinding`) bắt click, fill, select, check, phím Enter và điều hướng. Mỗi hành động được sinh locator theo thứ tự ưu tiên: `data-testid` → role + accessible name → label → placeholder → `formcontrolname` → text → CSS (đánh dấu là **dễ vỡ**).
- Đồng thời bắt **network** (`page.on('response')`), giữ lại các request tới `apiBaseUrl` (method, path đã chuẩn hóa theo OpenAPI, status), cùng với **route** và **remote MFE** (tìm remote theo URL `remoteEntry` đã load, hoặc map route → remote trong `project.yaml`).
- Kết thúc mỗi bước thì lưu bản nháp `tests/steps/_drafts/<workflow>/<step>.ts`, ảnh chụp cuối bước và mục `captured`.
- **Rủi ro kỹ thuật lớn nhất của demo:** recorder tự viết có thể bỏ sót tương tác với component phức tạp (datepicker, autocomplete, overlay của CDK). Task đầu tiên của plan là **spike**: thử recorder tự viết, và thử recorder nội bộ của Playwright (API private `_enableRecorder`) trên 2 màn thật, rồi chọn một.

### 8.2 AI làm sạch (có người duyệt)
Đầu vào: code nháp của bước, `captured`, source component MFE tương ứng (tìm theo route trong repo FE trên máy), schema OpenAPI của các API đã bắt được.
Claude trả về:
- Locator ổn định thay cho locator dễ vỡ.
- Dữ liệu cứng tách thành tham số `with`.
- Assertion: thông báo thành công, trạng thái trên màn hình, status và schema của API.
- Biến chuyển giữa các bước (ví dụ `shared.orderId`).
- Danh sách chỗ **nên thêm `data-testid`** trong source MFE.

UI hiện **diff** giữa bản nháp và bản AI đề xuất. Người dùng chấp nhận từng phần hoặc toàn bộ, hoặc sửa tay. Chỉ khi bấm **Duyệt** thì code mới được chuyển sang `tests/steps/<area>.ts`. Không bao giờ tự áp dụng.

### 8.3 Chạy và đánh dấu Ready
- `workflows.spec.ts` đọc YAML, với mỗi workflow tạo một test. Mỗi bước là một `test.step` và gọi `switchTo(actor)` trước.
- **Kiểm tra độ ổn định:** chạy liền 3 lần. Cả 3 đều pass thì cho phép đánh dấu `status: ready`.
- Chỉ workflow `ready` mới được chạy trong regression và trong Ticket Testing.

### 8.4 Sinh test case
Từ workflow `ready`: mỗi bước thành một dòng (Actor / Hành động / Dữ liệu / Kết quả mong đợi / Ảnh). Phần mô tả hành động do AI viết lại từ code thành câu tiếng Việt dễ đọc, ở trạng thái draft, người duyệt mới chuyển sang reviewed. Export Excel (một sheet một workflow, kèm ảnh) và Markdown.

---

## 9. Test theo ticket Jira (nếu kịp)

1. Nhập mã ticket. Đọc ticket từ Jira, tìm MR trên GitLab có mã đó.
2. **Phân tích ảnh hưởng:**
   - **FE:** file thay đổi trong MR → project Nx bị ảnh hưởng (`nx show projects --affected --base --head` trên repo local; không có repo local thì map theo thư mục `apps/<remote>`) → các bước workflow có `captured.remotes` hoặc `captured.routes` liên quan.
   - **BE:** file OpenAPI thay đổi trong MR → endpoint thay đổi → smoke test API tương ứng, và các bước workflow có `captured.apis` khớp.
3. Hiện danh sách đề xuất: workflow, bước và test API, kèm **lý do** (ví dụ "bước Phê duyệt gọi `PUT /payment-orders/{id}/approve`, endpoint này đổi schema trong MR !482"). Người dùng bỏ chọn hoặc thêm, rồi bấm Run.
4. *(Tùy chọn)* AI đọc acceptance criteria và sinh **draft test case** cho phần chưa có workflow nào bao phủ.
5. Sau khi chạy, xem trước comment Jira (bảng kết quả + link MR + ảnh của test fail), bấm **Gửi lên Jira**.

---

## 10. Runner và kết quả

- Hàng đợi job trong bộ nhớ của server, mặc định chạy 1 job một lúc (mỗi job có thể chạy nhiều worker Playwright).
- Job = spawn `npx playwright test <files> --grep <...>`, với biến môi trường `TESTLAB_ENV`, `TESTLAB_RUN_ID`, `TESTLAB_SESSION_MODE`. Reporter là `json` + `html`, cộng với một reporter tùy biến đẩy sự kiện (test bắt đầu/kết thúc, step, switch user) về server qua IPC, server đẩy tiếp lên UI qua SSE.
- Lưu ở `.testlab/runs/<RUN-yyyymmdd-hhmmss>/`: `run.json` (tóm tắt), report Playwright, video, ảnh, trace.
- Mở trace bằng Trace Viewer: server phục vụ `trace.zip` và mở `npx playwright show-trace`, hoặc nhúng trace viewer tĩnh.
- Có nút hủy job. Lịch sử chạy chỉ có trên máy đó. Kết quả CI xem trên GitLab.
- Mặc định giữ kết quả 30 ngày, có nút dọn dẹp.

---

## 11. Màn hình

Shell: sidebar trái (navy) + topbar. Topbar gồm: chọn môi trường, chip đồng bộ Git, trạng thái job đang chạy, tên người dùng (lấy từ git config).

| # | Màn hình | Nội dung chính |
|---|---|---|
| 0 | **Khởi tạo** (lần đầu mở) | 4 bước: GitLab + Jira (token vào Keychain) → repo FE/BE → môi trường (origin, Keycloak) → `TESTLAB_KEY` + import user. Mỗi bước có nút Kiểm tra kết nối |
| 1 | **Tổng quan** | Việc cần làm (workflow draft cần duyệt, user lỗi đăng nhập, spec có thay đổi chưa sinh test), lần chạy gần đây, trạng thái các workflow, kết quả CI mới nhất |
| 2 | **Workflows** | Danh sách: tên, số bước, actors, trạng thái draft/ready, lần chạy cuối, độ ổn định (3/3). Nút "Workflow mới" |
| 3 | **Workflow detail** | Actors (role → user theo môi trường đang chọn), danh sách bước (actor, hàm `run`, dữ liệu `with`, `captured` routes/remotes/apis), lịch sử chạy. Nút Ghi lại, Chạy, Sinh test case |
| 4 | **Live session / Ghi lại** | Bảng điều khiển bên cạnh cửa sổ Chromium: bước hiện tại, user/SA, các nút switch, luồng sự kiện ghi được (hành động + locator, locator dễ vỡ được tô vàng), network đã bắt, ảnh chụp |
| 5 | **Duyệt code AI** | Diff bản nháp và bản AI đề xuất theo từng bước, giải thích thay đổi, gợi ý `data-testid`, chấp nhận/bỏ từng phần, Duyệt |
| 6 | **Test Users & Roles** | Tab Users (bảng theo môi trường, tình trạng đăng nhập, SA), tab Roles (ma trận role × môi trường → user), Import CSV/Excel có preview và báo lỗi theo dòng, Kiểm tra tất cả |
| 7 | **API Specs** | Danh sách service và file đã kéo (commit, thời điểm), endpoint theo tag (method, path, có test, kết quả lần chạy cuối), diff so với lần kéo trước, nút Kéo từ GitLab, Sinh lại test, Chạy smoke |
| 8 | **Ticket Testing** | Ô nhập ticket, thông tin ticket + MR, phân tích ảnh hưởng (FE remotes, endpoint), danh sách đề xuất có lý do, Run, xem trước comment Jira |
| 9 | **Runs** | Danh sách lần chạy (loại: workflow/API/ticket, môi trường, pass/fail/skip, thời lượng, người chạy), lọc |
| 10 | **Run detail** | Cây test → bước (có mốc switch user), lỗi, ảnh, video, mở trace, API assertion, gửi kết quả lên Jira |
| 11 | **Test Cases** | Danh sách theo nguồn (workflow/Jira/OpenAPI), draft/reviewed, chi tiết bước có ảnh, Export Excel/Markdown |
| 12 | **Settings** | Kết nối (GitLab, Jira, AI), môi trường, repo, đồng bộ Git, thời gian giữ kết quả |

### Ngôn ngữ thị giác
Bảng màu lấy từ website OCB (đo từ CSS của ocb.com.vn, ghi ở `.hallmark/brand-spec.md`), không dùng logo OCB:
- Nền `#F7F8F7`, sidebar sáng `#F1F3F2`, viền `#E3E8E5`, chữ `#0F1A14` / `#334139`, chữ phụ `#56665D`.
- **Xanh OCB:** nút chính và link `#0B7B3E` (đủ tương phản 4.5:1 với chữ trắng), vạch chọn và thanh tiến độ `#008C44`, nền chọn `#ECF3EF`. Màu xanh chỉ dùng cho hành động chính, mục đang chọn và trạng thái.
- **Tím `#5B47C9` (nền `#F1EEFC`) chỉ dùng cho những gì đến từ AI** (code AI đề xuất, draft test case, nút gọi AI).
- Status: đạt `#0B7B3E`, lỗi `#B42318`, cảnh báo `#985406`, trung tính. Trạng thái luôn có chữ, không chỉ dựa vào màu.
- Font **Be Vietnam Pro** (thiết kế cho tiếng Việt; website OCB dùng Google Sans Flex), code dùng JetBrains Mono. Bo góc 8px cho control, 12px cho panel.
- Ưu tiên bảng và split-pane hơn lưới card. Không gradient, không nhãn viết hoa giãn chữ.
- Hình ảnh đặc trưng: **luồng theo actor** (swimlane Maker/Checker/Approver × bước) ở Chi tiết workflow và Tổng quan.

**[Giả định]** Giao diện tiếng Việt, giữ nguyên thuật ngữ kỹ thuật (workflow, step, run, trace, endpoint). Lý do: người dùng là team QA/Dev trong nước, dữ liệu nghiệp vụ (tên quy trình, SA) cũng là tiếng Việt.

---

## 12. Mockup

Mockup cho toàn bộ màn hình ở mục 11, dữ liệu mẫu theo bối cảnh BPA (workflow Duyệt lệnh thanh toán, môi trường UAT, 3 user Maker/Checker/Approver). Nằm ở `design/poc-mockups/`, xuất HTML tĩnh bấm thử được và có ảnh chụp. Canvas thiết kế gốc: <https://claude.ai/artifact/WyoAUY9hDWGyvKp4gojkyS> (chỉ chủ canvas mở được). Bộ mockup 22 màn cũ (`design/ui-mockups/`) đã xóa, xem lại trong lịch sử git nếu cần.

---

## 13. Kiểm thử chính TestLab

- `shared/`: test schema (YAML hợp lệ và không hợp lệ).
- `server/`: test Store (revision, 409), Git sync (repo tạm), mã hóa bí mật, sinh smoke test từ một OpenAPI mẫu, phân tích ảnh hưởng (MR diff giả lập).
- Session engine: test với **Keycloak chạy trong Docker** và một app Angular mẫu nhỏ mô phỏng hành vi lưu token và chọn SA. Cuối cùng kiểm tra thật trên UAT.
- E2E cho chính TestLab: để sau demo.

---

## 14. Lộ trình demo

| Bước | Nội dung | Kết quả demo được |
|---|---|---|
| 1 | Khung repo (workspaces, shared, server, app shell), Store YAML + Git sync, Settings + Khởi tạo, client GitLab/Jira | Mở UI, kết nối GitLab/Jira thành công |
| 2 | Test Users & Roles, mã hóa bí mật, **session engine** (Direct Grant + SA, hai chế độ) | Đăng nhập thật bằng 3 user, switch qua lại trong một cửa sổ |
| 3 | API Specs: kéo OpenAPI, sinh smoke test, runner, Runs + Run detail, job CI | Báo cáo đạt/fail API trên UAT, chạy được trong GitLab CI |
| 4 | **Spike recorder**, Live session, ghi workflow, Workflow detail | Ghi được Maker → Checker → Approver |
| 5 | AI làm sạch + màn duyệt diff, chạy 3 lần, Ready | Workflow chạy lại tự động, có video và trace |
| 6 | Test Cases + export | File Excel test case sinh từ workflow |
| 7 | *(nếu kịp)* Ticket Testing | Ticket → MR → workflow bị ảnh hưởng → comment lên Jira |

Plan chi tiết sẽ viết cho từng bước, bắt đầu bằng bước 1–2.

---

## 15. Câu hỏi còn mở

1. **Mã nguồn extension BPA User Switcher:** cần để lấy chính xác `KEY_AREAS`, danh sách cookie, đường dẫn API `users/me`, `service-agreements`, `user-context`.
2. Các môi trường có **bật Direct access grants** cho client của app không? Client có secret không?
3. GitLab có cho **pipeline trigger** từ pipeline deploy của BE sang repo `tg-testlab` không, hay phải gắn job vào pipeline của BE?
4. Trên UAT, có được chạy **POST/PUT/DELETE** thật không (`allowMutations`)? Có cách dọn dữ liệu test không?
