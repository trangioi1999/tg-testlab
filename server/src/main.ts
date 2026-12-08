import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { buildDeps } from './deps.js';

const PORT = Number(process.env['TESTLAB_PORT'] ?? 4321);
const ROOT = resolve(process.env['TESTLAB_ROOT'] ?? fileURLToPath(new URL('../..', import.meta.url)));

const deps = await buildDeps(ROOT);
const app = await createApp(deps);

try {
  const res = await deps.git.autoPullOnce();
  if (res === 'conflict') console.warn('Git: có xung đột khi pull lúc khởi động, mở TestLab để xử lý.');
} catch (e) {
  console.warn(`Git: không pull được lúc khởi động (${(e as Error).message}). Vẫn chạy với dữ liệu hiện có.`);
}
deps.git.startAutoPull(5 * 60_000, (e) => app.log.warn(e));

await app.listen({ host: '127.0.0.1', port: PORT });
console.log(`TG TestLab đang chạy: http://127.0.0.1:${PORT}`);
