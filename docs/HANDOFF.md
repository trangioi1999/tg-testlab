# Handoff: test phần switch user trên máy công ty

Ngày viết: 2026-12-08. Nhánh: `main`.

## 1. Trạng thái

POC TG TestLab đã chạy đủ trên máy không có VPN, với một BPA giả (`server/src/testing/fake-bpa.ts`):

- Server có 108 test, Playwright self-test có 12 test, e2e TestLab có 4 test, app Angular có 28 test. Tất cả đều pass.
- Phần **switch user** đã làm theo tài liệu "Cách BPA User Switcher đổi user nhanh":

| Extension | TestLab | File |
|---|---|---|
| Direct Access Grant `grant_type=password` | `loginAs` | `server/src/session/login.ts` |
| `users/me` → `service-agreements` → chọn SA theo tên → `POST user-context`, lấy `contextId` từ header `x-user-context` | `selectContext`. **Khác extension:** không có SA khớp tên thì báo lỗi, không lấy SA đầu tiên | `login.ts` |
| `postFormInTab`: gửi request từ trong tab khi gateway chặn | `requestsFrom: 'page'` trong file môi trường | `session/page-fetch.ts` |
| `autoCaptureCurrent`: lưu phiên user đang mở trước khi rời (app xoay refresh token) | `captureCurrent`, đọc token từ tab, kiểm tra chủ token | `session/page-session.ts`, `session-manager.ts` |
| `becomeProfile`: còn hạn thì switch nhanh, hết hạn thì refresh, refresh hỏng thì đăng nhập lại | `SessionManager.session()` | `session-manager.ts` |
| `restoreCookies`: cookie trước. Xoá hết, trả lại cookie app của đúng user, bỏ cookie SSO của Keycloak | `applySameWindow(…, cookies)`, `isIdpCookie` | `apply-session.ts`, `session-manager.ts` |
| `pageRestore`: xoá key phiên ở cả 2 storage, token chỉ ghi vào `sessionStorage`, `contextId`/`isLoggedIn` ghi vào `localStorage`, xoá mọi key `*_st`, đặt `got_session_data_st=synced` và `checked_terminate_session=true` | `applySameWindow` | `apply-session.ts` |
| Điều hướng bằng `tabs.update`, không reload | `page.goto(URL hiện tại hoặc landingPath)` | `apply-session.ts` |
| `loginViaRedirect`: điền form Keycloak (chỉ thử 1 lần), click card SA | `loginViaRedirect`, dùng khi `loginMode: redirect` | `session/redirect-login.ts` |
| `closeOtherAppTabs` | Không cần: mỗi lần chạy chỉ có 1 tab cho mỗi context | |

**Chưa kiểm chứng:** tên key thật trong storage, cookie thật và đường dẫn API thật của BPA. Các giá trị này đang là giả định trong `server/src/session/bpa-profile.ts`. File này là chỗ duy nhất phải sửa khi biết tên thật. Ngày mai test là để xác nhận phần này.

## 2. Chuẩn bị máy công ty (khoảng 15 phút)

Cần Node 24 (`node -v`), Git, VPN công ty, và quyền đọc repo.

```bash
git clone https://github.com/trangioi1999/tg-testlab.git
cd tg-testlab
npm install
npx playwright install chromium
```

- **Máy chặn tải Chromium:** bỏ bước `playwright install` và thêm `--channel chrome` (hoặc `--channel msedge`) vào mọi lệnh `switch-check` bên dưới.
- **Mạng công ty đi qua proxy:** đặt `HTTPS_PROXY` trước khi chạy `npm install`.
- **Windows:** các lệnh bên dưới chạy được trong PowerShell. Tham số có dấu cách thì đặt trong `"…"`.

## 3. Khai báo môi trường UAT

Tạo file `data/environments/uat.yaml`. Lấy giá trị từ trình duyệt: mở app BPA UAT và DevTools, tab Network.

```yaml
id: uat
name: UAT
appOrigin: https://<host app BPA UAT>            # chỉ origin, không có path
apiBaseUrl: https://<host gateway>/<prefix api>  # phần đứng trước /users/me trong tab Network
keycloak:
  issuer: https://<host keycloak>/realms/<realm>  # trang đăng nhập có dạng {issuer}/protocol/openid-connect/auth?...
  clientId: <client_id>                           # tham số client_id trên URL trang đăng nhập
  loginMode: direct                               # đổi sang redirect nếu realm không bật Direct access grants
  # requestsFrom: page                            # bật nếu gửi từ Node bị gateway chặn (xem mục 6)
landingPath: /                                    # trang mở sau khi switch, ví dụ /home
allowMutations: false
```

Không cần commit file này nếu chỉ thử.

## 4. Bước 1: xem app BPA thật lưu phiên thế nào (`inspect`)

```bash
npm run switch-check -w server -- inspect --env uat
```

1. Chromium mở trang app. Bạn đăng nhập bằng tay bằng một user test và chọn Service Agreement như bình thường.
2. Vào được trang chính rồi thì quay lại terminal và nhấn Enter.
3. Lệnh in ra:
   - các key trong `sessionStorage` và `localStorage`, giá trị đã che (chỉ hiện loại JWT, `typ`, user, hạn);
   - tên cookie (không in giá trị);
   - các API app đã gọi và header có chữ context/user;
   - gợi ý giá trị cho `bpa-profile.ts`.

   File JSON được lưu vào `.testlab/switch-check/`.

So kết quả với `server/src/session/bpa-profile.ts`:

| Hằng số | Giá trị đang giả định | Kiểm tra |
|---|---|---|
| `TOKEN_KEYS.access` / `refresh` / `idToken` / `expiresAt` | `access_token`, `refresh_token`, `id_token`, `expires_at` | Key trong sessionStorage chứa JWT `typ: Bearer` / `Refresh` / `ID` |
| `CONTEXT_KEYS` | `contextId`, `isLoggedIn` (localStorage) | Key có chữ context trong localStorage |
| `SYNC_FLAGS` | `got_session_data_st`, `checked_terminate_session` | Các key `*_st` trong danh sách |
| `SA_PATHS` | `/users/me`, `/service-agreements`, `/user-context` | Danh sách "API app đã gọi" |
| `CONTEXT_HEADER` | `x-user-context` | Cột header của `POST …user-context` |
| `userContextBody` | `{ serviceAgreementId }` | Xem payload của `POST user-context` trong DevTools |
| `readServiceAgreement` | đọc `id`/`serviceAgreementId` và `name`/`displayName` | Xem response của `GET service-agreements` trong DevTools |

Nếu tên khác thì sửa trong `bpa-profile.ts`, sau đó chạy `npm test -w server` (BPA giả đọc cùng file này nên test vẫn phải pass).

## 5. Bước 2: thử switch user (`run`)

Cần 2 hoặc 3 user test có SA trên UAT. Mật khẩu được hỏi trên terminal, không hiện khi gõ và không lưu vào đâu.

```bash
npm run switch-check -w server -- run --env uat --user "maker01@Công ty ABC" --user "checker01@Công ty ABC" --user "approver01@Công ty ABC" --rounds 2
```

- `user@SA`: chọn SA có tên chứa chuỗi sau `@`. Bỏ `@…` thì lấy `defaultContext` của user nếu có, không có thì lấy SA đầu tiên.
- `--dwell 3` (mặc định): số giây ở lại mỗi user để app tự chạy và xoay token, giống một bước thật.
- `--rounds 2`: đi hết danh sách 2 vòng. Vòng 2 là chỗ kiểm tra lúc quay lại user cũ.

Mỗi lần switch in ra một dòng:

```
ĐẠT  vòng 1  maker01   login      1830 ms  SA Công ty ABC  users/me 200  token của maker01
ĐẠT  vòng 2  maker01   cached      620 ms  SA Công ty ABC  users/me 200  token của maker01
```

- **Cột 3:** `login` = đăng nhập mới; `cached` = dùng lại phiên đã lưu; `refreshed` = làm mới token.
  - Vòng 2 phải là `cached` hoặc `refreshed`.
  - Vòng 2 vẫn `login` thì đường switch nhanh chưa hoạt động. Vẫn chạy được, nhưng chậm.
- **Cột "ĐẠT"** cần đủ 3 điều kiện:
  - không bị đẩy về trang Keycloak;
  - token trong tab đúng của user;
  - `users/me` trả về 200.
- **Ảnh chụp từng bước** nằm trong `.testlab/switch-check/run-…/`. **Nhìn ảnh** để chắc app hiện đúng tên user và đúng SA.
- Chưa có `--headless` thì cửa sổ được giữ lại đến khi bạn nhấn Enter, để bạn bấm thử trong app.

## 6. Lỗi thường gặp và cách xử lý

| Hiện tượng | Nguyên nhân có thể | Thử |
|---|---|---|
| `Không gọi được Keycloak … Kiểm tra VPN` | Không có VPN, hoặc proxy | Bật VPN, kiểm tra `issuer` |
| `Realm chưa bật Direct Access Grant` | Client không cho `grant_type=password` | `loginMode: redirect` |
| Lỗi 401/403 ở `/token` hoặc ở `users/me`/`user-context` dù mật khẩu đúng | Gateway chặn request không đi từ app (Origin, cookie) | Thêm `--from page` (hoặc `requestsFrom: page` trong yaml) |
| `… không có SA "X". SA hiện có: …` | Tên SA sai | Dùng đúng một phần tên trong danh sách được in |
| `POST /user-context không trả x-user-context` | Header hoặc path khác | Sửa `CONTEXT_HEADER`, `SA_PATHS`, `userContextBody` |
| Switch xong bị đẩy về trang Keycloak | Sai tên key token, hoặc app đọc token ở chỗ khác | Chạy lại `inspect`, sửa `TOKEN_KEYS` |
| App hiện user cũ | Còn sót key hoặc cookie của user cũ, có thể vì app dùng key khác | Xem `inspect`, thêm key vào `SESSION_KEYS` hoặc `TOKEN_KEYS` |
| Vào được rồi khoảng 3 giây sau tự logout | `SynchronizeSessionService` | Kiểm tra tên `SYNC_FLAGS` |
| Vòng 2 luôn `login` | Token không đọc lại được từ tab (sai key), hoặc token không phải JWT nên không xác nhận được chủ | Kiểm tra `TOKEN_KEYS`, cột "token của" |
| Sai SA sau khi quay lại | `contextId` lưu ở key khác | Sửa `CONTEXT_KEYS.contextId` |

Sửa xong thì chạy lại `run`. Không cần build lại gì, vì `tsx` chạy thẳng mã nguồn.

## 7. Thử cả luồng trong giao diện (nếu bước 5 đạt)

1. Chạy `npm run build -w app`, rồi `npm start -w server`, mở http://127.0.0.1:4321.
2. Ở màn **Khởi tạo**: nhập khoá (`TESTLAB_KEY`, tạo bằng `openssl rand -base64 32`) và token GitLab/Jira nếu có. Không có token thì bỏ qua.
3. Ở màn **Test users và roles**:
   - thêm user cho UAT kèm mật khẩu (được mã hoá vào `secrets.enc.yaml`);
   - gán role maker, checker, approver;
   - bấm "Kiểm tra đăng nhập tất cả".
4. Tạo `data/workflows/<id>.yaml` cho một quy trình có 2–3 actor. Mẫu xem `server/src/testing/demo.ts` (`DEMO_WORKFLOW`).
5. Mở workflow, chọn **Ghi lại hoặc làm tay**, bấm từng bước để TestLab tự đổi user trong cùng cửa sổ Chromium.

## 8. Gửi lại cho Claude để làm tiếp

- File `.testlab/switch-check/inspect-*.json` và `run-*/report.json`. Giá trị trong đó đã che; mở ra xem lại trước khi gửi.
- Ảnh chụp chỉ gửi nếu không lộ dữ liệu khách hàng.
- Thông báo lỗi nguyên văn, và những gì đã sửa trong `bpa-profile.ts`.

**Không** gửi mật khẩu, token hay nội dung `.testlab/key`. Không commit thư mục `.testlab/` (đã có trong `.gitignore`).

## 9. Bản đồ code

| Thư mục | Nội dung |
|---|---|
| `server/src/session/` | Engine đăng nhập và switch user (mục 1) |
| `server/src/switch-check.ts` | Lệnh chẩn đoán dùng ở mục 4–5 |
| `server/test/session/` | Test của engine trên BPA giả, gồm `switch-like-extension.test.ts` |
| `tests/fixtures/lab.ts`, `run-workflow.ts` | Dùng engine trong Playwright: tới mỗi bước thì đổi sang user của actor đó |
| `docs/demo.md` | Cài đặt và demo đủ 7 bước. Demo offline: `npm run demo -w server` |
| `docs/superpowers/specs/…poc-design.md` | Spec (§6 là phần session) |
