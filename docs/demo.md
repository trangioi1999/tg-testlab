# TG TestLab: cài đặt và demo

## Cài đặt

Yêu cầu: Node 24 (`.nvmrc`), Git, macOS hoặc Linux. Muốn dùng phần AI thì cài thêm `claude` CLI và đăng nhập.

```bash
npm install                                  # cài mọi workspace, build shared
npx playwright install chromium              # trình duyệt cho Playwright
npm run build -w app                         # build giao diện Angular
npm start -w server                          # http://127.0.0.1:4321
```

Server chỉ nghe trên `127.0.0.1`. Dữ liệu (`data/`, `tests/`) nằm ngay trong repo này và được commit hoặc pull qua Git. Kết quả chạy nằm trong `.testlab/runs/`, giữ 30 ngày.

### Khóa mật khẩu test user (`TESTLAB_KEY`)

Mật khẩu test user được mã hóa trong `secrets.enc.yaml`. Khóa giải mã lấy theo thứ tự:

1. biến môi trường `TESTLAB_KEY`
2. file `.testlab/key` (nhập ở màn Khởi tạo, quyền 0600, không commit)

Cả team dùng chung một khóa. Gửi khóa qua kênh riêng, không gửi qua chat nhóm. Trong GitLab CI, đặt khóa thành biến masked và protected.

### Token cá nhân

Token GitLab và Jira nhập ở màn Khởi tạo hoặc Cài đặt. Token được lưu trong keychain của máy (service `tg-testlab`) và không bao giờ hiển thị lại. Trong CI, token lấy từ biến `GITLAB_TOKEN` và `JIRA_TOKEN`.

### VPN

GitLab, Jira và các môi trường BPA (Dev, Staging, UAT) đều cần VPN công ty. Không có VPN thì dùng chế độ demo bên dưới.

## Demo không cần VPN

```bash
npm run build -w app
npm run demo -w server        # TESTLAB_PORT=4321 mặc định
```

Lệnh này:

- dựng một repo dữ liệu tạm có 3 user `maker01`, `checker01`, `approver01` và workflow `kiem-tra-lenh`
- trỏ repo đó tới **Fake BPA**, một bản giả nhỏ của Keycloak và BPA
- in ra đường dẫn TestLab và Fake BPA

Không có GitLab và Jira thật nên các màn API specs và Test theo ticket sẽ báo thiếu token. Đó là trạng thái đúng.

Kiểm tra tự động toàn bộ luồng này (chính TestLab được test bằng Playwright):

```bash
npm run e2e:testlab -w tests
```

## 7 bước demo (spec §14)

| # | Làm gì | Thấy gì |
|---|---|---|
| 1 | Mở `/setup`, nhập token GitLab và Jira, đường dẫn repo FE, khóa `TESTLAB_KEY`. | Cài đặt báo "Đã kết nối" cho GitLab và Jira. |
| 2 | Test users và roles: import file CSV/Excel user UAT, bấm "Kiểm tra đăng nhập tất cả". | Từng user đăng nhập thật (Direct Grant, chọn đúng Service Agreement). User thiếu SA được tô đỏ trong ma trận role. |
| 3 | API specs: "Kéo từ GitLab", rồi "Chạy smoke trên UAT". | Danh sách endpoint thay đổi (breaking được tô cảnh báo), lần chạy có kết quả 401/200/400 cho từng endpoint. Cùng bộ test chạy trong CI qua job `api-smoke` (`.gitlab-ci.yml`). |
| 4 | Workflows, mở một workflow, "Ghi lại hoặc làm tay". | Chromium mở ra. Bấm từng bước thì TestLab tự chuyển sang Maker, Checker, Approver trong cùng cửa sổ. Thao tác, API và route được ghi theo từng bước. |
| 5 | "Kết thúc và làm sạch bằng AI", chọn các thay đổi, "Duyệt N thay đổi và lưu bước". Chạy workflow 3 lần rồi đánh dấu Ready. | Code bước nằm trong `tests/steps/` và đã được commit. Lần chạy có cây theo user, video, ảnh và trace. |
| 6 | Test cases: "Export Excel". | Mỗi workflow một sheet, mỗi bước một dòng. |
| 7 | Test theo ticket: nhập mã ticket, "Phân tích", chạy các mục được gợi ý. | MR liên quan, MFE và endpoint bị ảnh hưởng, workflow nên chạy kèm lý do. Kết quả được comment lên Jira. |

## Chạy từ dòng lệnh hoặc CI

```bash
npm run testlab -- run api --env uat [--service payment] [--jira BPA-1284]
npm run testlab -- run workflow --env uat --workflow duyet-lenh-thanh-toan
```

Mã thoát là 1 khi có test lỗi. File JUnit nằm ở `.testlab/runs/<RUN-id>/junit.xml`.

## Còn chờ trước khi chạy trên BPA thật

- Tên key trong storage, cookie và đường dẫn API Service Agreement đang để tạm trong `server/src/session/bpa-profile.ts`. Cần mã nguồn extension BPA User Switcher để điền đúng (spec §15.1).
- Recorder chưa được thử trên overlay của Angular Material với màn hình thật (xem `docs/superpowers/notes/recorder-spike.md`).
