import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';
import type { FastifyPluginAsync } from 'fastify';
import { ROUTES, type Roles, type TestUser, type UserHealth } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { StoreError } from '../store/store.js';
import { buildPreview, parseCsv, parseXlsx, toImportRows, type PendingImport } from '../users/import.js';

const Env = z.object({ env: z.string() });
const EnvUser = z.object({ env: z.string(), username: z.string() });
const SaveUserBody = z.object({ data: z.unknown(), baseRevision: z.string().nullable(), password: z.string().min(1).nullable() });

export const userRoutes: FastifyPluginAsync<{ deps: AppDeps }> = async (app, { deps }) => {
  const pending = new Map<string, PendingImport>();
  const secretsPath = relative(deps.rootDir, deps.secrets.path);
  const healthFile = deps.local.path('user-health.json');

  async function readHealth(): Promise<Record<string, UserHealth>> {
    try { return JSON.parse(await readFile(healthFile, 'utf8')) as Record<string, UserHealth>; } catch { return {}; }
  }

  async function requireKey(): Promise<void> {
    const s = await deps.secrets.check();
    if (s === 'missing') throw new StoreError('SECRET_KEY_MISSING', 'Chưa có khóa TESTLAB_KEY nên chưa lưu được mật khẩu.');
    if (s === 'invalid') throw new StoreError('SECRET_KEY_INVALID', 'TESTLAB_KEY không đúng với secrets.enc.yaml.');
  }

  app.get(ROUTES.listUsers.path, (req) => deps.store.list<TestUser>('user', Env.parse(req.params).env));

  app.put(ROUTES.saveUser.path, async (req) => {
    const { env, username } = EnvUser.parse(req.params);
    const b = SaveUserBody.parse(req.body);
    if (b.baseRevision === null && b.password === null) throw new StoreError('VALIDATION', 'User mới cần mật khẩu');
    if (b.password !== null) await requireKey();
    const user = b.data as TestUser;
    const saved = await deps.store.put('user', username, user, b.baseRevision, env);
    if (b.password !== null) await deps.secrets.set(saved.data.passwordRef, b.password);
    await deps.git.commitPaths([deps.store.pathOf('user', username, env), ...(b.password !== null ? [secretsPath] : [])], `data: update user ${env}/${username}`);
    return saved;
  });

  app.post(ROUTES.previewUserImport.path, async (req) => {
    const { env } = Env.parse(req.params);
    const file = await req.file();
    if (!file) throw new StoreError('VALIDATION', 'Chưa chọn file');
    const buf = await file.toBuffer();
    const table = /\.xlsx$/i.test(file.filename) ? await parseXlsx(buf) : parseCsv(buf.toString('utf8'));
    const [users, roles] = await Promise.all([
      deps.store.list<TestUser>('user', env),
      deps.store.get<Roles>('roles', 'roles').catch(() => ({ data: { roles: {} } })),
    ]);
    const p = buildPreview(env, toImportRows(table), new Set(users.items.map((u) => u.data.username)), new Set(Object.keys(roles.data.roles)));
    for (const [id, old] of pending) if (old.expires < Date.now()) pending.delete(id);
    pending.set(p.preview.previewId, p);
    return p.preview;
  });

  app.post(ROUTES.commitUserImport.path, async (req) => {
    const { env, previewId } = z.object({ env: z.string(), previewId: z.string() }).parse(req.params);
    const p = pending.get(previewId);
    if (!p || p.env !== env) throw new StoreError('NOT_FOUND', 'Bản xem trước đã hết hạn, hãy tải file lên lại');
    if (p.users.length) await requireKey();
    const paths: string[] = [];
    for (const { user, password } of p.users) {
      await deps.store.put('user', user.username, user, null, env);
      await deps.secrets.set(user.passwordRef, password);
      paths.push(deps.store.pathOf('user', user.username, env));
    }
    if (paths.length) await deps.git.commitPaths([...paths, secretsPath], `data: import ${paths.length} users to ${env}`);
    pending.delete(previewId);
    return { added: p.users.length };
  });

  app.post(ROUTES.checkUser.path, async (req) => {
    const { env, username } = EnvUser.parse(req.params);
    const health: UserHealth = deps.checkUser
      ? await deps.checkUser(env, username)
      : { status: 'unchecked', message: 'Chưa có session engine', checkedAt: new Date().toISOString() };
    const all = await readHealth();
    all[`${env}/${username}`] = health;
    await mkdir(deps.local.dir, { recursive: true });
    await writeFile(healthFile, JSON.stringify(all, null, 2));
    return health;
  });

  app.get('/api/environments/:env/users/health', async (req) => {
    const { env } = Env.parse(req.params);
    const all = await readHealth();
    return Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith(`${env}/`)).map(([k, v]) => [k.slice(env.length + 1), v]));
  });

};
