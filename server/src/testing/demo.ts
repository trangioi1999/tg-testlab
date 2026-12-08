/**
 * Offline demo: a fresh TestLab data repo wired to the fake BPA, so every screen works without VPN.
 * `npm run demo` (port 4321) or startDemo() from the TestLab self e2e tests.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FIXTURES, type Workflow } from '@tg/shared';
import { createApp } from '../app.js';
import { buildRuntime } from '../deps.js';
import { SecretsFile } from '../secrets/secrets-file.js';
import { FileStore } from '../store/file-store.js';
import { FakeBpa } from './fake-bpa.js';

const REPO = resolve(import.meta.dirname, '../../..');

export const DEMO_USERS = { maker01: 'Maker@123', checker01: 'Checker@123', approver01: 'Approver@123' } as const;

const ORDERS_PAGE = `
<h1>Lệnh thanh toán</h1>
<label for="code">Mã lệnh</label> <input id="code" placeholder="PO-…">
<button id="find" type="button">Tìm kiếm</button>
<p id="out" role="status"></p>
<script>
  document.getElementById('find').onclick = async () => {
    const at = sessionStorage.getItem('access_token');
    const code = document.getElementById('code').value.replace(/^PO-/, '');
    const r = await fetch('/api/payment-orders/' + encodeURIComponent(code), { headers: { Authorization: 'Bearer ' + at } });
    document.getElementById('out').textContent = r.ok ? 'Trạng thái: ' + (await r.json()).status : 'Không tìm thấy';
  };
</script>`;

export const DEMO_WORKFLOW: Workflow = {
  id: 'kiem-tra-lenh', name: 'Maker mở trang chủ, Checker kiểm tra đúng user', status: 'ready', tags: ['demo'],
  actors: { maker: { role: 'maker', context: 'Công ty ABC' }, checker: { role: 'checker', context: 'Công ty ABC' } },
  steps: [
    { id: 'mo-trang-chu', name: 'Maker mở trang chủ', actor: 'maker', run: 'demo.openHome' },
    { id: 'kiem-tra-user', name: 'Checker thấy đúng tên mình', actor: 'checker', run: 'demo.expectUser', with: { username: 'checker01' } },
  ],
};

const run = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });

/** Make `root` a TestLab checkout: own copy of tests/ (so approved steps land there), shared node_modules and server. */
async function scaffold(root: string): Promise<void> {
  await cp(join(REPO, 'tests'), join(root, 'tests'), { recursive: true, filter: (s) => !/[/\\](node_modules|test-results|playwright-report)(?:[/\\]|$)/.test(s) });
  await symlink(join(REPO, 'tests/node_modules'), join(root, 'tests/node_modules'));
  await symlink(join(REPO, 'node_modules'), join(root, 'node_modules'));
  await symlink(join(REPO, 'server'), join(root, 'server'));
  await writeFile(join(root, '.gitignore'), 'node_modules\n.testlab/\ntest-results/\n');
}

export interface Demo { url: string; root: string; bpa: FakeBpa; key: string; stop: () => Promise<void> }

export async function startDemo(opts: { port?: number; root?: string; withKey?: boolean; withData?: boolean; claudeBin?: string } = {}): Promise<Demo> {
  const bpa = await new FakeBpa({
    users: Object.fromEntries(Object.entries(DEMO_USERS).map(([u, password]) => [u, { password, sas: [{ id: 'abc', name: 'Công ty ABC' }, { id: 'xyz', name: 'Công ty XYZ' }] }])),
    pages: { '/payment/orders': ORDERS_PAGE },
    api: (m, p) => {
      const hit = /^\/payment-orders\/(\d+)$/.exec(p);
      return m === 'GET' && hit ? { status: 200, body: { id: hit[1], status: 'CHO_DUYET', amount: 15_000_000 } } : undefined;
    },
  }).start();
  const root = opts.root ?? await mkdtemp(join(tmpdir(), 'tg-testlab-demo-'));
  await scaffold(root);
  run(root, 'init', '-q', '-b', 'main');
  try { run(root, 'config', 'user.name'); } catch { run(root, 'config', 'user.name', 'Demo'); run(root, 'config', 'user.email', 'demo@localhost'); }
  run(root, 'config', 'commit.gpgsign', 'false');

  const key = randomBytes(32).toString('base64');
  if (opts.withData !== false) {
    const store = new FileStore(root);
    const secrets = new SecretsFile(join(root, 'secrets.enc.yaml'), key);
    await store.put('project', 'project', FIXTURES.project.data, null);
    await store.put('environment', 'fake', bpa.env(), null);
    await store.put('roles', 'roles', { roles: { maker: { fake: 'maker01' }, checker: { fake: 'checker01' }, approver: { fake: 'approver01' } } }, null);
    for (const [u, p] of Object.entries(DEMO_USERS)) {
      await store.put('user', u, { username: u, displayName: u, attributes: {}, passwordRef: `fake/${u}` }, null, 'fake');
      await secrets.set(`fake/${u}`, p);
    }
    await store.put('workflow', DEMO_WORKFLOW.id, DEMO_WORKFLOW, null);
  }
  if (opts.withKey !== false) {
    await mkdir(join(root, '.testlab'), { recursive: true });
    await writeFile(join(root, '.testlab/key'), key, { mode: 0o600 });
  }
  run(root, 'add', '-A');
  run(root, 'commit', '-q', '-m', 'demo: seed');

  const env: NodeJS.ProcessEnv = { ...process.env, ...(opts.claudeBin ? { TESTLAB_CLAUDE_BIN: opts.claudeBin } : {}) };
  delete env['TESTLAB_KEY'];
  const { deps } = await buildRuntime(root, env);
  const app = await createApp(deps);
  await app.listen({ host: '127.0.0.1', port: opts.port ?? 0 });
  const addr = app.server.address();
  const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : opts.port}`;
  return { url, root, bpa, key, stop: async () => { await app.close(); await bpa.stop(); } };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const d = await startDemo({ port: Number(process.env['TESTLAB_PORT'] ?? 4321) });
  console.log(`TG TestLab (demo, Fake BPA): ${d.url}`);
  console.log(`Dữ liệu demo: ${d.root}`);
  console.log(`Fake BPA: ${d.bpa.env().appOrigin}  users: ${Object.keys(DEMO_USERS).join(', ')}`);
  const stop = () => { void d.stop().then(() => process.exit(0)); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
