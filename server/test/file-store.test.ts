import { mkdtemp, readFile, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { FIXTURES, stringifyStable, WorkflowSchema, type Workflow } from '@tg/shared';
import { FileStore } from '../src/store/file-store.js';
import { StoreError } from '../src/store/store.js';

const wf = FIXTURES.workflows[0]!.data;
let root: string;
let store: FileStore;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tl-store-'));
  store = new FileStore(root);
});

describe('FileStore', () => {
  it('put then get round-trips and writes stable YAML', async () => {
    const saved = await store.put('workflow', wf.id, wf, null);
    const got = await store.get<Workflow>('workflow', wf.id);
    expect(got).toEqual(saved);
    const text = await readFile(join(root, 'data/workflows/duyet-lenh-thanh-toan.yaml'), 'utf8');
    expect(text).toBe(stringifyStable(WorkflowSchema, wf));
    expect(saved.revision).toMatch(/^[0-9a-f]{40}$/);
  });

  it('revision equals git blob sha1', async () => {
    const saved = await store.put('workflow', wf.id, wf, null);
    const { createHash } = await import('node:crypto');
    const text = await readFile(join(root, 'data/workflows/duyet-lenh-thanh-toan.yaml'));
    const sha = createHash('sha1').update(`blob ${text.length}\0`).update(text).digest('hex');
    expect(saved.revision).toBe(sha);
  });

  it('stale baseRevision throws CONFLICT carrying the current version', async () => {
    const first = await store.put('workflow', wf.id, wf, null);
    const second = await store.put('workflow', wf.id, { ...wf, name: 'Đổi tên' }, first.revision);
    const err = await store.put('workflow', wf.id, { ...wf, name: 'Ghi đè' }, first.revision).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StoreError);
    expect((err as StoreError).code).toBe('CONFLICT');
    expect((err as StoreError).details).toEqual(second);
    expect((await store.get<Workflow>('workflow', wf.id)).data.name).toBe('Đổi tên');
  });

  it('create (baseRevision null) on an existing file throws CONFLICT', async () => {
    await store.put('workflow', wf.id, wf, null);
    await expect(store.put('workflow', wf.id, wf, null)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('id must match the entity and be path-safe', async () => {
    await expect(store.put('workflow', 'khac', wf, null)).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(store.get('workflow', '../secrets')).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(store.list('user', '../x')).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('invalid data is rejected before writing', async () => {
    const bad = { ...wf, steps: [{ ...wf.steps[0]!, actor: 'ghost' }] };
    await expect(store.put('workflow', wf.id, bad, null)).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('list keeps valid items and reports broken files', async () => {
    await store.put('workflow', wf.id, wf, null);
    const dir = join(root, 'data/workflows');
    await writeFile(join(dir, 'hong-yaml.yaml'), 'id: [unclosed');
    await writeFile(join(dir, 'sai-schema.yaml'), 'id: sai-schema\nname: x\nstatus: maybe\nactors: {}\nsteps: []\n');
    await writeFile(join(dir, 'README.md'), 'not yaml');
    const res = await store.list<Workflow>('workflow');
    expect(res.items.map((i) => i.data.id)).toEqual([wf.id]);
    expect(res.invalid.map((i) => i.file).sort()).toEqual(['data/workflows/hong-yaml.yaml', 'data/workflows/sai-schema.yaml']);
    expect(res.invalid.find((i) => i.file.endsWith('sai-schema.yaml'))!.error).toContain('status');
  });

  it('list of a missing directory is empty, get of a missing file is NOT_FOUND', async () => {
    expect(await store.list('workflow')).toEqual({ items: [], invalid: [] });
    await expect(store.get('workflow', 'khong-co')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('a failed write leaves the old file intact', async () => {
    await store.put('workflow', wf.id, wf, null);
    const dir = join(root, 'data/workflows');
    const before = await readFile(join(dir, `${wf.id}.yaml`), 'utf8');
    await chmod(dir, 0o500);
    try {
      const cur = await store.get<Workflow>('workflow', wf.id);
      await expect(store.put('workflow', wf.id, { ...wf, name: 'Mới' }, cur.revision)).rejects.toThrow();
    } finally {
      await chmod(dir, 0o700);
    }
    expect(await readFile(join(dir, `${wf.id}.yaml`), 'utf8')).toBe(before);
  });

  it('users are scoped by environment; singletons ignore id', async () => {
    const u = FIXTURES.users['uat']![0]!.data;
    await store.put('user', u.username, u, null, 'uat');
    expect((await store.list('user', 'uat')).items).toHaveLength(1);
    expect((await store.list('user', 'staging')).items).toHaveLength(0);
    const roles = FIXTURES.roles.data;
    await store.put('roles', 'roles', roles, null);
    expect(await readFile(join(root, 'data/roles.yaml'), 'utf8')).toContain('maker:');
    expect(store.pathOf('user', u.username, 'uat')).toBe('data/users/uat/maker01.yaml');
  });

  it('remove checks the revision', async () => {
    const s = await store.put('workflow', wf.id, wf, null);
    await expect(store.remove('workflow', wf.id, 'deadbeef')).rejects.toMatchObject({ code: 'CONFLICT' });
    await store.remove('workflow', wf.id, s.revision);
    await expect(store.get('workflow', wf.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('concurrent puts with the same base: exactly one wins', async () => {
    const s = await store.put('workflow', wf.id, wf, null);
    const results = await Promise.allSettled([
      store.put('workflow', wf.id, { ...wf, name: 'A' }, s.revision),
      store.put('workflow', wf.id, { ...wf, name: 'B' }, s.revision),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
});

