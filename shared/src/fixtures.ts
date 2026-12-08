/**
 * Sample data matching design/poc-mockups. Used by the app's FixtureApiClient and by tests.
 * Every value is validated against its schema when this module loads.
 */
import type { CleanupProposal, ImportPreview, OpenApiOverview, Revisioned, RunDetail, TicketAnalysis } from './api.js';
import type { LiveEvent } from './events.js';
import { EnvironmentSchema, type Environment } from './schemas/environment.js';
import { LocalConfigSchema, StatusSchema, type LocalConfig, type Status } from './schemas/local.js';
import { EndpointSchema } from './schemas/openapi.js';
import { ProjectSchema, type Project } from './schemas/project.js';
import { RunNodeSchema, RunSummarySchema, type RunNode, type RunSummary } from './schemas/run.js';
import { TestCaseSchema, type TestCase } from './schemas/test-case.js';
import { RolesSchema, TestUserSchema, UserHealthSchema, type Roles, type TestUser, type UserHealth } from './schemas/user.js';
import { WorkflowSchema, type Workflow } from './schemas/workflow.js';

const rev = (n: number) => `fixture${String(n).padStart(34, '0')}`;
let n = 0;
const wrap = <T>(data: T): Revisioned<T> => ({ data, revision: rev(++n) });

const project: Project = ProjectSchema.parse({
  name: 'BPA',
  gitlab: { baseUrl: 'https://gitlab.company.vn' },
  jira: { baseUrl: 'https://jira.company.vn', deployment: 'server', projectKeys: ['BPA'] },
  frontend: { repo: 'bpa/bpa-web', nx: true },
  backend: [
    { service: 'payment-service', repo: 'bpa/payment-service', openapi: ['**/openapi*.yaml'] },
    { service: 'approval-service', repo: 'bpa/approval-service', openapi: ['**/openapi*.yaml'] },
    { service: 'customer-service', repo: 'bpa/customer-service', openapi: ['**/openapi*.yaml'] },
    { service: 'notify-service', repo: 'bpa/notify-service', openapi: ['**/openapi*.yaml'] },
  ],
});

const env = (id: string, name: string, host: string, allowMutations: boolean): Environment => EnvironmentSchema.parse({
  id, name,
  appOrigin: `https://${host}.company.vn`,
  apiBaseUrl: `https://${host}.company.vn/api`,
  keycloak: { issuer: `https://sso-${id}.company.vn/realms/bpa`, clientId: 'bpa-web', loginMode: 'direct' },
  landingPath: '/home',
  allowMutations,
});
const environments = [env('dev', 'Dev', 'bpa-dev', true), env('staging', 'Staging', 'bpa-stg', true), env('uat', 'UAT', 'bpa-uat', false)];

const userRows: [string, string, string, string | undefined, Record<string, string>, UserHealth][] = [
  ['maker01', 'Nguyễn Văn An', 'maker', 'Công ty ABC', { branch: 'HN01' }, { status: 'ok', checkedAt: '2026-12-08T08:30:00Z' }],
  ['maker02', 'Trần Thị Bình', 'maker', 'Công ty DEF', { branch: 'HCM02' }, { status: 'ok', checkedAt: '2026-12-08T08:30:00Z' }],
  ['checker01', 'Lê Hoàng Cường', 'checker', 'Công ty ABC', { branch: 'HN01' }, { status: 'ok', checkedAt: '2026-12-08T08:30:00Z' }],
  ['approver01', 'Phạm Thu Dung', 'approver', undefined, { limit: '5 tỷ' }, { status: 'ok', checkedAt: '2026-12-08T08:30:00Z' }],
  ['approver02', 'Vũ Minh Đức', 'approver', undefined, { limit: '20 tỷ' }, { status: 'locked', message: 'Tài khoản bị khóa', checkedAt: '2026-12-08T08:30:00Z' }],
  ['sales01', 'Đỗ Quỳnh Giang', 'sales', 'Công ty ABC', { branch: 'HN01' }, { status: 'no_sa', message: 'Thiếu SA Công ty ABC', checkedAt: '2026-12-08T08:30:00Z' }],
  ['rm01', 'Bùi Quốc Hưng', 'rm', 'Công ty XYZ', { segment: 'SME' }, { status: 'unchecked' }],
];
const uatUsers: TestUser[] = userRows.map(([username, displayName, , defaultContext, attributes]) => TestUserSchema.parse({
  username, displayName, attributes, passwordRef: `uat/${username}`, ...(defaultContext ? { defaultContext } : {}),
}));
const userHealth: Record<string, UserHealth> = Object.fromEntries(userRows.map(([u, , , , , h]) => [u, UserHealthSchema.parse(h)]));
const userRole: Record<string, string> = Object.fromEntries(userRows.map(([u, , r]) => [u, r]));

const roles: Roles = RolesSchema.parse({
  roles: {
    maker: { dev: 'maker_dev', staging: 'maker_stg', uat: 'maker01' },
    checker: { dev: 'checker_dev', staging: 'checker_stg', uat: 'checker01' },
    approver: { dev: 'approver_dev', staging: 'approver_stg', uat: 'approver01' },
    sales: { dev: 'sales_dev', staging: 'sales_stg', uat: 'sales01' },
    rm: { dev: 'rm_dev', uat: 'rm01' },
  },
});

const wf = (w: unknown): Workflow => WorkflowSchema.parse(w);
const workflows: Workflow[] = [
  wf({
    id: 'duyet-lenh-thanh-toan', name: 'Duyệt lệnh thanh toán', status: 'ready', tags: ['payment'],
    actors: { maker: { role: 'maker', context: 'Công ty ABC' }, checker: { role: 'checker', context: 'Công ty ABC' }, approver: { role: 'approver' } },
    steps: [
      { id: 'tao-lenh', name: 'Tạo lệnh thanh toán', actor: 'maker', run: 'payment.createOrder', with: { amount: 15000000, beneficiary: 'Công ty XYZ' },
        captured: { routes: ['/payment/orders/new'], remotes: ['payment-mfe'], apis: ['GET /beneficiaries', 'POST /payment-orders'] } },
      { id: 'kiem-tra', name: 'Kiểm tra lệnh', actor: 'checker', run: 'payment.checkOrder',
        captured: { routes: ['/approval/inbox', '/approval/orders/:id'], remotes: ['approval-mfe'], apis: ['GET /payment-orders/{id}', 'PUT /payment-orders/{id}/check'] } },
      { id: 'phe-duyet', name: 'Phê duyệt', actor: 'approver', run: 'payment.approveOrder', expect: { status: 'Đã duyệt' },
        captured: { routes: ['/approval/orders/:id'], remotes: ['approval-mfe'], apis: ['PUT /payment-orders/{id}/approve'] } },
    ],
  }),
  wf({
    id: 'huy-lenh-thanh-toan', name: 'Hủy lệnh thanh toán', status: 'draft', tags: ['payment'],
    actors: { maker: { role: 'maker', context: 'Công ty ABC' }, checker: { role: 'checker', context: 'Công ty ABC' }, approver: { role: 'approver' } },
    steps: [
      { id: 'tao-lenh', name: 'Tạo lệnh', actor: 'maker', run: 'payment.createOrder' },
      { id: 'yeu-cau-huy', name: 'Kiểm tra và yêu cầu hủy', actor: 'checker', run: 'payment.requestCancel',
        captured: { routes: ['/payment/orders'], remotes: ['payment-mfe'], apis: ['GET /payment-orders', 'GET /cancel-reasons', 'POST /payment-orders/{id}/cancel-request'] } },
      { id: 'xac-nhan-huy', name: 'Xác nhận hủy', actor: 'maker', run: 'payment.confirmCancel' },
      { id: 'phe-duyet-huy', name: 'Phê duyệt hủy', actor: 'approver', run: 'payment.approveCancel' },
    ],
  }),
  wf({
    id: 'mo-tai-khoan-dn', name: 'Mở tài khoản doanh nghiệp', status: 'ready', tags: ['customer'],
    actors: { sales: { role: 'sales', context: 'Công ty ABC' }, checker: { role: 'checker' }, approver: { role: 'approver' } },
    steps: [
      { id: 'nhap-ho-so', name: 'Nhập hồ sơ', actor: 'sales', run: 'customer.createProfile', captured: { routes: ['/customer/new'], remotes: ['customer-mfe'], apis: ['POST /customers'] } },
      { id: 'dinh-kem', name: 'Đính kèm giấy tờ', actor: 'sales', run: 'customer.attachDocs' },
      { id: 'kiem-tra', name: 'Kiểm tra hồ sơ', actor: 'checker', run: 'customer.checkProfile' },
      { id: 'phe-duyet', name: 'Phê duyệt', actor: 'approver', run: 'customer.approveProfile' },
      { id: 'kich-hoat', name: 'Kích hoạt tài khoản', actor: 'sales', run: 'customer.activate' },
    ],
  }),
  wf({
    id: 'duyet-han-muc', name: 'Duyệt hạn mức tín dụng', status: 'ready', tags: ['credit'],
    actors: { rm: { role: 'rm' }, thamDinh: { role: 'checker' }, pheDuyet: { role: 'approver' } },
    steps: [
      { id: 'tao-de-xuat', name: 'Tạo đề xuất', actor: 'rm', run: 'credit.createProposal' },
      { id: 'bo-sung', name: 'Bổ sung tài sản', actor: 'rm', run: 'credit.addCollateral' },
      { id: 'tham-dinh', name: 'Thẩm định', actor: 'thamDinh', run: 'credit.appraise' },
      { id: 'tra-lai', name: 'Trả lại bổ sung', actor: 'thamDinh', run: 'credit.returnForInfo' },
      { id: 'gui-lai', name: 'Gửi lại', actor: 'rm', run: 'credit.resubmit' },
      { id: 'phe-duyet', name: 'Phê duyệt', actor: 'pheDuyet', run: 'credit.approve' },
    ],
  }),
  wf({
    id: 'cap-nhat-kh', name: 'Cập nhật thông tin khách hàng', status: 'ready', tags: ['customer'],
    actors: { maker: { role: 'maker' }, checker: { role: 'checker' } },
    steps: [
      { id: 'sua-thong-tin', name: 'Sửa thông tin', actor: 'maker', run: 'customer.edit' },
      { id: 'gui-duyet', name: 'Gửi duyệt', actor: 'maker', run: 'customer.submit' },
      { id: 'duyet', name: 'Duyệt thay đổi', actor: 'checker', run: 'customer.approveChange' },
    ],
  }),
  wf({
    id: 'chuyen-tien-lo', name: 'Chuyển tiền theo lô', status: 'draft', tags: ['payment'],
    actors: { maker: { role: 'maker' }, approver: { role: 'approver' } },
    steps: [
      { id: 'tai-file', name: 'Tải file lô', actor: 'maker', run: 'batch.upload' },
      { id: 'kiem-tra-file', name: 'Kiểm tra file', actor: 'maker', run: 'batch.validate' },
      { id: 'gui-duyet', name: 'Gửi duyệt', actor: 'maker', run: 'batch.submit' },
      { id: 'phe-duyet', name: 'Phê duyệt lô', actor: 'approver', run: 'batch.approve' },
    ],
  }),
];

const runRows: [string, RunSummary['kind'], string, string, RunSummary['status'], number, number, number, string, string, string][] = [
  ['RUN-1042', 'workflow', 'Duyệt lệnh thanh toán', 'uat', 'running', 1, 0, 0, '2026-12-08T10:42:00+07:00', '', 'Minh Anh'],
  ['RUN-1041', 'ticket', 'BPA-1284: 2 workflow, 9 API', 'uat', 'failed', 10, 1, 0, '2026-12-08T10:21:00+07:00', '2026-12-08T10:27:40+07:00', 'Minh Anh'],
  ['RUN-1040', 'api', 'Smoke payment-service', 'uat', 'failed', 41, 2, 4, '2026-12-08T09:12:00+07:00', '2026-12-08T09:12:52+07:00', 'CI'],
  ['RUN-1039', 'workflow', 'Mở tài khoản doanh nghiệp', 'staging', 'passed', 1, 0, 0, '2026-12-08T09:02:00+07:00', '2026-12-08T09:05:05+07:00', 'Hoàng Nam'],
  ['RUN-1038', 'workflow', 'Hủy lệnh thanh toán', 'uat', 'failed', 0, 1, 0, '2026-12-08T08:55:00+07:00', '2026-12-08T08:57:11+07:00', 'Minh Anh'],
  ['RUN-1037', 'api', 'Smoke approval-service', 'uat', 'passed', 28, 0, 0, '2026-12-08T08:47:00+07:00', '2026-12-08T08:47:31+07:00', 'CI'],
  ['RUN-1036', 'workflow', 'Duyệt hạn mức tín dụng', 'uat', 'passed', 1, 0, 0, '2026-12-07T15:10:00+07:00', '2026-12-07T15:14:22+07:00', 'Thu Trang'],
  ['RUN-1035', 'api', 'Smoke customer-service', 'uat', 'passed', 35, 0, 4, '2026-12-07T14:02:00+07:00', '2026-12-07T14:02:48+07:00', 'CI'],
  ['RUN-1034', 'workflow', 'Cập nhật thông tin khách hàng', 'dev', 'cancelled', 0, 0, 1, '2026-12-07T11:30:00+07:00', '2026-12-07T11:30:40+07:00', 'Hoàng Nam'],
];
const runs: RunSummary[] = runRows.map(([id, kind, title, envId, status, passed, failed, skipped, startedAt, finishedAt, by]) => RunSummarySchema.parse({
  id, kind, title, env: envId, status, counts: { passed, failed, skipped }, startedAt, ...(finishedAt ? { finishedAt } : {}), by, sessionMode: 'same-window',
}));

const node = (id: string, label: string, kind: RunNode['kind'], status: RunNode['status'], durationMs: number, extra: Partial<RunNode> = {}): RunNode =>
  RunNodeSchema.parse({ id, label, kind, status, durationMs, artifacts: {}, children: [], ...extra });
const run1041Tree: RunNode[] = [
  node('wf-duyet', 'Duyệt lệnh thanh toán', 'workflow', 'failed', 142000, {
    artifacts: { video: 'wf-duyet/video.webm', trace: 'wf-duyet/trace.zip' },
    children: [
      node('wf-duyet/sw-maker', '→ maker01', 'switch', 'passed', 1200),
      node('wf-duyet/tao-lenh', 'Tạo lệnh thanh toán', 'step', 'passed', 38000, { artifacts: { screenshot: 'wf-duyet/tao-lenh.png' } }),
      node('wf-duyet/sw-checker', '→ checker01', 'switch', 'passed', 1400),
      node('wf-duyet/kiem-tra', 'Kiểm tra lệnh', 'step', 'passed', 41000, { artifacts: { screenshot: 'wf-duyet/kiem-tra.png' } }),
      node('wf-duyet/sw-approver', '→ approver01', 'switch', 'passed', 1300),
      node('wf-duyet/phe-duyet', 'Phê duyệt', 'step', 'failed', 59000, {
        error: {
          message: 'PUT /payment-orders/58213/approve trả 400: thiếu trường approvalNote',
          request: '{ "decision": "APPROVE" }',
          expected: '200 và trạng thái "Đã duyệt"',
          received: '400 { "code": "VALIDATION", "field": "approvalNote" }',
        },
        artifacts: { screenshot: 'wf-duyet/phe-duyet.png' },
      }),
    ],
  }),
  node('wf-huy', 'Hủy lệnh thanh toán', 'workflow', 'passed', 118000),
  node('api-payment', 'Smoke payment-service (9 API)', 'api', 'passed', 21000),
];

const ep = (method: string, path: string, tag: string, test: string, status: string, workflowNames: string[], note?: string) =>
  EndpointSchema.parse({ method, path, tag, test, lastResult: { status, ...(note ? { note } : {}) }, workflows: workflowNames });
const openApi: OpenApiOverview = {
  services: [
    { service: 'payment-service', files: 2, endpoints: 18, changed: 3, pulledCommit: 'a41c9e2', pulledAt: '2026-12-08T09:10:00+07:00' },
    { service: 'approval-service', files: 1, endpoints: 11, changed: 0, pulledCommit: '77be012', pulledAt: '2026-12-08T08:45:00+07:00' },
    { service: 'customer-service', files: 1, endpoints: 23, changed: 0, pulledCommit: '0c3d9aa', pulledAt: '2026-12-07T14:00:00+07:00' },
    { service: 'notify-service', files: 1, endpoints: 6, changed: 0, pulledCommit: 'f19e5b4', pulledAt: '2026-12-07T14:00:00+07:00' },
  ],
  endpoints: {
    'payment-service': [
      ep('GET', '/payment-orders', 'orders', 'yes', 'passed', ['Duyệt lệnh', 'Hủy lệnh']),
      ep('POST', '/payment-orders', 'orders', 'yes', 'passed', ['Duyệt lệnh', 'Hủy lệnh']),
      ep('GET', '/payment-orders/{id}', 'orders', 'yes', 'failed', ['Duyệt lệnh'], 'Lỗi schema'),
      ep('PUT', '/payment-orders/{id}/check', 'approval', 'yes', 'passed', ['Duyệt lệnh']),
      ep('PUT', '/payment-orders/{id}/approve', 'approval', 'regenerate', 'failed', ['Duyệt lệnh'], 'Lỗi 400'),
      ep('POST', '/payment-orders/{id}/cancel-request', 'cancel', 'new', 'not-run', ['Hủy lệnh']),
      ep('GET', '/beneficiaries/{code}', 'beneficiary', 'needs-data', 'skipped', []),
      ep('DELETE', '/payment-orders/{id}/draft', 'orders', 'yes', 'skipped', [], 'Tắt trên UAT'),
    ],
  },
};

const tc = (t: unknown): TestCase => TestCaseSchema.parse(t);
const testCases: TestCase[] = [
  tc({ key: 'TC-0001', title: 'Maker tạo lệnh, Checker kiểm tra, Approver phê duyệt thành công', source: { workflow: 'duyet-lenh-thanh-toan' }, origin: 'recorded', reviewStatus: 'reviewed',
    preconditions: ['Có SA Công ty ABC cho maker01 và checker01', 'Người nhận Công ty XYZ đã tồn tại'],
    steps: [
      { actor: 'maker', action: 'Mở Tạo lệnh, nhập số tiền 15.000.000, chọn người nhận Công ty XYZ, bấm Gửi duyệt.', expected: 'Lệnh ở trạng thái Chờ kiểm tra.', screenshot: true },
      { actor: 'system', action: 'Chuyển sang user checker01, SA Công ty ABC.', expected: 'Trang chủ hiện tên checker01.' },
      { actor: 'checker', action: 'Mở lệnh vừa tạo trong hộp duyệt, bấm Đã kiểm tra.', expected: 'Lệnh ở trạng thái Chờ phê duyệt.', screenshot: true },
      { actor: 'system', action: 'Chuyển sang user approver01.', expected: 'Trang chủ hiện tên approver01.' },
      { actor: 'approver', action: 'Mở lệnh, nhập ghi chú, bấm Phê duyệt.', expected: 'Lệnh ở trạng thái Đã duyệt.', screenshot: true },
    ] }),
  tc({ key: 'TC-0002', title: 'Checker trả lại lệnh thiếu thông tin', source: { workflow: 'duyet-lenh-thanh-toan' }, origin: 'manual', reviewStatus: 'reviewed', preconditions: [],
    steps: [{ actor: 'checker', action: 'Mở lệnh, bấm Trả lại, nhập lý do.', expected: 'Lệnh về trạng thái Nháp, maker thấy lý do.' }] }),
  tc({ key: 'TC-0003', title: 'Approver phê duyệt khi thiếu ghi chú bị chặn', source: { jira: 'BPA-1284' }, origin: 'ai-draft', reviewStatus: 'draft', preconditions: ['Lệnh ở trạng thái Chờ phê duyệt'],
    steps: [{ actor: 'approver', action: 'Bấm Phê duyệt khi để trống ghi chú.', expected: 'Hiện lỗi "Vui lòng nhập ghi chú phê duyệt".' }] }),
  tc({ key: 'TC-0004', title: 'Ghi chú phê duyệt được lưu và hiện trong lịch sử', source: { jira: 'BPA-1284' }, origin: 'ai-draft', reviewStatus: 'draft', preconditions: [],
    steps: [{ actor: 'approver', action: 'Phê duyệt với ghi chú "Đủ hồ sơ".', expected: 'Lịch sử lệnh có dòng "Đủ hồ sơ".' }] }),
  tc({ key: 'TC-0005', title: 'Checker yêu cầu hủy lệnh, maker xác nhận', source: { workflow: 'huy-lenh-thanh-toan' }, origin: 'recorded', reviewStatus: 'draft', preconditions: [],
    steps: [{ actor: 'checker', action: 'Tìm lệnh PO-58213, chọn lý do, bấm Yêu cầu hủy.', expected: 'Hiện "Đã gửi yêu cầu hủy".' }] }),
  tc({ key: 'TC-0006', title: 'Mở tài khoản doanh nghiệp đủ hồ sơ', source: { workflow: 'mo-tai-khoan-dn' }, origin: 'recorded', reviewStatus: 'reviewed', preconditions: [],
    steps: [{ actor: 'sales', action: 'Nhập hồ sơ và đính kèm giấy phép kinh doanh.', expected: 'Hồ sơ ở trạng thái Chờ kiểm tra.' }] }),
  tc({ key: 'TC-0007', title: 'POST /payment-orders thiếu amount trả 400', source: { openapi: 'POST /payment-orders' }, origin: 'manual', reviewStatus: 'reviewed', preconditions: [],
    steps: [{ actor: 'api', action: 'Gửi body không có amount.', expected: '400, lỗi chỉ ra trường amount.' }] }),
  tc({ key: 'TC-0008', title: 'Duyệt hạn mức tín dụng có trả lại bổ sung', source: { workflow: 'duyet-han-muc' }, origin: 'recorded', reviewStatus: 'reviewed', preconditions: [],
    steps: [{ actor: 'thamDinh', action: 'Trả lại đề xuất, yêu cầu bổ sung tài sản.', expected: 'RM nhận được đề xuất ở trạng thái Cần bổ sung.' }] }),
];

const ticket: TicketAnalysis = {
  ticket: {
    key: 'BPA-1284', summary: 'Thêm ghi chú bắt buộc khi phê duyệt lệnh thanh toán', status: 'In QA',
    acceptance: ['Approver phải nhập ghi chú trước khi phê duyệt', 'Ghi chú hiện trong lịch sử lệnh', 'API approve trả 400 nếu thiếu approvalNote'],
  },
  mrs: [
    { iid: 482, repo: 'bpa/bpa-web', title: 'BPA-1284 approval note field', state: 'merged', files: ['apps/approval-mfe/src/app/order-approve/order-approve.component.ts', 'apps/approval-mfe/src/app/order-approve/order-approve.component.html'] },
    { iid: 219, repo: 'bpa/payment-service', title: 'BPA-1284 require approvalNote', state: 'merged', files: ['src/main/resources/openapi/payment.yaml', 'src/main/java/vn/bpa/payment/ApproveController.java'] },
  ],
  affected: { remotes: ['approval-mfe'], apis: ['PUT /payment-orders/{id}/approve'], uncovered: ['Màn lịch sử lệnh chưa có workflow nào đi qua'] },
  suggestions: [
    { kind: 'workflow', id: 'duyet-lenh-thanh-toan', name: 'Duyệt lệnh thanh toán', why: 'Bước Phê duyệt chạy trên approval-mfe và gọi PUT /payment-orders/{id}/approve', selected: true },
    { kind: 'workflow', id: 'huy-lenh-thanh-toan', name: 'Hủy lệnh thanh toán', why: 'Bước Phê duyệt hủy chạy trên approval-mfe', selected: true },
    { kind: 'api', id: 'payment-service', name: 'Smoke payment-service', why: 'Spec đổi: approvalNote thành bắt buộc', selected: true },
  ],
  aiDrafts: testCases.filter((t) => t.origin === 'ai-draft'),
};

const cleanup: CleanupProposal = {
  workflowId: 'huy-lenh-thanh-toan', stepId: 'yeu-cau-huy',
  summary: ['Thay 2 locator CSS dễ vỡ bằng getByRole', 'Đợi API thay cho waitForTimeout', 'Đưa mã lệnh thành tham số with.orderCode'],
  changes: [
    { id: 'c1', title: 'Chọn dòng theo mã lệnh', why: 'div.mat-row:nth-child(1) vỡ khi thứ tự bảng đổi',
      diff: [{ kind: '-', text: "await page.locator('div.mat-row:nth-child(1) > span').click();" }, { kind: '+', text: "await page.getByRole('row', { name: ctx.with.orderCode }).click();" }] },
    { id: 'c2', title: 'Bấm nút Yêu cầu hủy theo tên', why: 'Class btn-danger.ml-2 là class giao diện, không ổn định',
      diff: [{ kind: '-', text: "await page.locator('button.btn-danger.ml-2').click();" }, { kind: '+', text: "await page.getByRole('button', { name: 'Yêu cầu hủy' }).click();" }] },
    { id: 'c3', title: 'Đợi API thay vì đợi cứng', why: 'waitForTimeout(3000) làm test chậm và vẫn có thể hụt',
      diff: [{ kind: '-', text: 'await page.waitForTimeout(3000);' }, { kind: '+', text: "await ctx.waitForApi('POST /payment-orders/{id}/cancel-request');" }] },
  ],
  testIdSuggestions: [{ file: 'apps/payment-mfe/src/app/orders/order-list.component.html', what: 'Thêm data-testid="order-row" cho dòng của bảng lệnh' }],
};

const importPreview: ImportPreview = {
  previewId: 'preview-fixture',
  rows: [
    { row: 2, username: 'maker03', role: 'maker', result: 'ok' },
    { row: 3, username: 'checker02', role: 'checker', result: 'ok' },
    { row: 4, username: 'maker01', role: 'maker', result: 'duplicate', message: 'Trùng, sẽ bỏ qua' },
    { row: 7, username: 'approver 03', role: 'approver', result: 'error', message: 'Username có khoảng trắng' },
    { row: 11, username: 'rm02', role: 'quan-ly', result: 'error', message: 'Role quan-ly chưa có' },
  ],
};

/** Scripted stream for the Live session screen (workflow huy-lenh-thanh-toan, step index 1). */
const liveScript: LiveEvent[] = [
  { type: 'switched', actor: 'checker', username: 'checker01', context: 'Công ty ABC' },
  { type: 'action', stepIndex: 1, t: 5000, act: 'goto', locator: "goto('/payment/orders')", fragile: false, label: 'Danh sách lệnh' },
  { type: 'route', stepIndex: 1, path: '/payment/orders', remote: 'payment-mfe' },
  { type: 'action', stepIndex: 1, t: 9000, act: 'fill', locator: "getByLabel('Mã lệnh')", fragile: false, value: 'PO-58213' },
  { type: 'action', stepIndex: 1, t: 11000, act: 'click', locator: "getByRole('button', { name: 'Tìm kiếm' })", fragile: false },
  { type: 'api', stepIndex: 1, method: 'GET', path: '/payment-orders?code=PO-58213', status: 200 },
  { type: 'action', stepIndex: 1, t: 14000, act: 'click', locator: "locator('div.mat-row:nth-child(1) > span')", fragile: true, label: 'Dòng đầu tiên của bảng' },
  { type: 'api', stepIndex: 1, method: 'GET', path: '/payment-orders/58213', status: 200 },
  { type: 'api', stepIndex: 1, method: 'GET', path: '/cancel-reasons', status: 200 },
  { type: 'action', stepIndex: 1, t: 19000, act: 'select', locator: "getByLabel('Lý do hủy')", fragile: false, value: 'Sai thông tin người nhận' },
  { type: 'action', stepIndex: 1, t: 23000, act: 'click', locator: "locator('button.btn-danger.ml-2')", fragile: true, label: 'Yêu cầu hủy' },
  { type: 'api', stepIndex: 1, method: 'POST', path: '/payment-orders/58213/cancel-request', status: 201 },
  { type: 'action', stepIndex: 1, t: 24000, act: 'expect', locator: "getByText('Đã gửi yêu cầu hủy')", fragile: false, label: 'Thông báo thành công' },
];

const status: Status = StatusSchema.parse({
  gitlab: { ok: true, user: 'minhanh', hasToken: true },
  jira: { ok: true, user: 'minhanh', hasToken: true },
  ai: { available: true },
  secretKey: 'ok',
  git: { branch: 'main', pending: 3, behind: 0 },
});
const localConfig: LocalConfig = LocalConfigSchema.parse({ frontendPath: '~/code/bpa-web', defaultEnv: 'uat', sessionMode: 'same-window', workers: 2 });

const runDetails: Record<string, RunDetail> = Object.fromEntries(runs.map((s) => [s.id, { summary: s, tree: s.id === 'RUN-1041' ? run1041Tree : [] }]));

export const FIXTURES = {
  status,
  localConfig,
  project: wrap(project),
  environments: environments.map(wrap),
  users: { uat: uatUsers.map(wrap) } as Record<string, Revisioned<TestUser>[]>,
  userRole,
  userHealth,
  roles: wrap(roles),
  workflows: workflows.map(wrap),
  runs,
  runDetails,
  openApi,
  ticket,
  cleanup,
  importPreview,
  liveScript,
  testCases: testCases.map(wrap),
  currentUser: 'Minh Anh',
} as const;
