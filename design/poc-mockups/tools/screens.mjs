// Screen list shared by build.mjs and screenshots.mjs, in sidebar order.
// Sub-pages (not in the sidebar) sit after their parent.
export const GROUPS = [
  ['Bắt đầu và thiết lập', [
    ['Setup', 'Khởi tạo lần đầu', 'GitLab, Jira, repo trên máy, môi trường, khóa giải mã'],
    ['Main', 'Tổng quan', 'Workflow đang chạy, việc cần xử lý, smoke API sau deploy'],
    ['TestUsers', 'Test users và roles', 'User theo môi trường, role, import CSV/Excel'],
    ['Settings', 'Cài đặt', 'Kết nối, môi trường Keycloak, đồng bộ Git, chạy test'],
  ]],
  ['Workflows', [
    ['Workflows', 'Danh sách workflow', 'Draft và Ready, độ ổn định, lần chạy cuối'],
    ['WorkflowDetail', 'Chi tiết workflow', 'Luồng theo actor, bước, API và remote chạm tới'],
    ['LiveSession', 'Live session, ghi lại', 'Chuyển user từng bước, thao tác và API ghi được'],
    ['AiReview', 'Duyệt code AI', 'Diff bản ghi và bản AI làm sạch, nhận từng phần'],
  ]],
  ['API, ticket và kết quả', [
    ['ApiSpecs', 'API specs', 'OpenAPI kéo từ GitLab, endpoint thay đổi, smoke test'],
    ['TicketTesting', 'Test theo ticket Jira', 'Ticket, MR, phân tích ảnh hưởng, đề xuất chạy'],
    ['Runs', 'Lần chạy', 'Lịch sử chạy trên máy và trong CI'],
    ['RunDetail', 'Chi tiết lần chạy', 'Cây test và bước, lỗi, ảnh, video, trace'],
    ['TestCases', 'Test cases', 'Sinh từ workflow, Jira, OpenAPI, export Excel'],
  ]],
  ['Trạng thái', [
    ['States', 'Rỗng, đang tải, lỗi', 'Mẫu trạng thái dùng chung'],
  ]],
];
export const SCREENS = GROUPS.flatMap(([, items]) => items.map(([name]) => name));
