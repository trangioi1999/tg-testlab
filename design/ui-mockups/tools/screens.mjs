// Screen list shared by build.mjs and screenshots.mjs.
// Screens in sidebar order. Sub-pages (not in the sidebar) sit after their parent.
export const GROUPS = [
  ['Workspace', [
    ['Main', 'Overview', 'KPI, hoạt động gần đây, lần chạy đang chạy'],
    ['Projects', 'Projects', 'Danh sách dự án, lọc framework, trạng thái rỗng'],
    ['ProjectWizard', 'New project wizard', 'Tạo dự án 5 bước'],
    ['ProjectDetail', 'Project detail', 'Chi tiết dự án, 4 tab'],
    ['SourceExplorer', 'Source Explorer', 'Duyệt mã nguồn, cấu trúc, phụ thuộc'],
    ['APIExplorer', 'API Explorer', 'Danh sách operation, schema, ví dụ'],
  ]],
  ['AI Intelligence', [
    ['AIWorkspace', 'AI Workspace', 'Chat với Claude / Kiro, duyệt đề xuất'],
    ['ScenarioGenerator', 'Scenario Generator', 'Sinh kịch bản theo loại, quyết định'],
    ['TestCaseManager', 'Test Case Manager', 'Quản lý test case, bước, lịch sử'],
  ]],
  ['Test Data', [
    ['DataStudio', 'Data Studio', 'Bảng dữ liệu, che dữ liệu nhạy cảm'],
    ['DataGenerator', 'Data Generator', 'Sinh dữ liệu theo chế độ, ẩn bản ghi lỗi'],
    ['DataValidation', 'Data Validation', 'Kết quả kiểm tra theo nhóm luật'],
    ['DataRepository', 'Data Repository', 'Dataset và phiên bản'],
    ['DataLifecycle', 'Data Lifecycle', 'Seed / Reset / Clone / Cleanup theo môi trường'],
  ]],
  ['Automation', [
    ['BrowserTesting', 'Browser Testing', 'Khám phá bằng AI (Playwright MCP), chạy spec'],
    ['APITesting', 'API Testing', 'Bộ test API, thử request'],
    ['TestRuns', 'Test Execution', 'Các lần chạy, lọc trạng thái'],
    ['TestRun', 'Test run detail', 'Chi tiết một lần chạy, phân tích lỗi bằng AI'],
    ['Reports', 'Reports', 'Tỉ lệ pass, coverage, test flaky, test chậm'],
  ]],
  ['Settings', [
    ['AIProviders', 'AI Providers', 'Claude, Kiro, LLM nội bộ, luật định tuyến'],
    ['Integrations', 'Integrations', 'Git host, CI, issue tracker, MCP server'],
    ['Configuration', 'Configuration', 'Cấu hình chung, lưu trữ, luật che dữ liệu'],
  ]],
];
export const SCREENS = GROUPS.flatMap(([, items]) => items.map(([name]) => name));
