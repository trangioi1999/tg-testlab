# TG TestLab · POC mockups

Mockup cho bản demo local-first: 14 màn hình và 2 thành phần dùng chung (Sidebar, Topbar), dữ liệu mẫu theo dự án BPA.
Spec: [`docs/superpowers/specs/2026-12-08-tg-testlab-poc-design.md`](../../docs/superpowers/specs/2026-12-08-tg-testlab-poc-design.md).

Bảng màu lấy từ website OCB (xem `.hallmark/brand-spec.md` ở gốc repo), font Be Vietnam Pro. Không dùng logo OCB.

## Cách xem

- **Xem nhanh:** ảnh trong `screenshots/` (1440 px, độ nét 2x).
- **Bấm thử:** mở `index.html` bằng trình duyệt (không cần server). Menu, tab, bộ lọc, checkbox, các bước trong Live session và Khởi tạo đều bấm được.
- **Canvas thiết kế gốc:** <https://claude.ai/artifact/WyoAUY9hDWGyvKp4gojkyS> (chỉ chủ canvas mở được).

## Màn hình

| Nhóm | Màn hình |
|---|---|
| Bắt đầu và thiết lập | Khởi tạo lần đầu, Tổng quan, Test users và roles, Cài đặt |
| Workflows | Danh sách workflow, Chi tiết workflow, Live session (ghi lại), Duyệt code AI |
| API, ticket và kết quả | API specs, Test theo ticket Jira, Lần chạy, Chi tiết lần chạy, Test cases |
| Trạng thái | Rỗng, đang tải, lỗi, xung đột Git, thiếu khóa, thiếu claude CLI |

## Cấu trúc

| Đường dẫn | Là gì |
|---|---|
| `source/*.dc.html`, `source/canvas.json` | Mã nguồn trên canvas thiết kế |
| `screens/*.html` | Bản chạy độc lập, sinh từ `source/` |
| `screenshots/*.png` | Ảnh chụp từng màn |
| `tools/` | Script build và chụp ảnh |

## Build lại

```bash
npm install
npm run build
PW_CHANNEL=chrome npm run screenshots   # cần playwright: npm i --no-save playwright
```

`PW_CHANNEL=chrome` dùng Chrome đã cài trên máy; bỏ biến này nếu đã chạy `npx playwright install chromium`.
