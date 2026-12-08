import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseYaml, stringifyStable, type Listed, type Revisioned } from '@tg/shared';
import { checkScope, fileOf, KINDS } from './paths.js';
import { StoreError, type EntityKind, type Store } from './store.js';

/** Git blob sha1, so a revision equals `git hash-object <file>`. */
export function blobSha(content: Buffer | string): string {
  const buf = typeof content === 'string' ? Buffer.from(content) : content;
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

const isNotFound = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';

export class FileStore implements Store {
  /** Serialises check-and-write per file inside this process. */
  private locks = new Map<string, Promise<unknown>>();

  constructor(private readonly rootDir: string) {}

  pathOf(kind: EntityKind, id: string, scope?: string): string {
    return fileOf(kind, id, scope);
  }

  async list<T>(kind: EntityKind, scope?: string): Promise<Listed<T>> {
    const def = KINDS[kind];
    checkScope(def, scope);
    if (def.singleton) {
      try {
        return { items: [await this.get<T>(kind, kind, scope)], invalid: [] };
      } catch (e) {
        if (e instanceof StoreError && e.code === 'NOT_FOUND') return { items: [], invalid: [] };
        if (e instanceof StoreError && e.code === 'VALIDATION') return { items: [], invalid: [{ file: def.location(), error: e.message }] };
        throw e;
      }
    }
    const dir = def.location(scope);
    let names: string[];
    try {
      names = kind === 'openapiSource'
        ? (await readdir(join(this.rootDir, dir), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => `${d.name}/source.yaml`)
        : (await readdir(join(this.rootDir, dir))).filter((n) => n.endsWith('.yaml'));
    } catch (e) {
      if (isNotFound(e)) return { items: [], invalid: [] };
      throw e;
    }
    const result: Listed<T> = { items: [], invalid: [] };
    for (const name of names.sort()) {
      const rel = `${dir}/${name}`;
      let text: string;
      try {
        text = await readFile(join(this.rootDir, rel), 'utf8');
      } catch (e) {
        if (isNotFound(e)) continue;
        throw e;
      }
      const parsed = parseYaml(def.schema, text);
      if (!parsed.ok) result.invalid.push({ file: rel, error: parsed.error });
      else result.items.push({ data: parsed.data as T, revision: blobSha(text) });
    }
    return result;
  }

  async get<T>(kind: EntityKind, id: string, scope?: string): Promise<Revisioned<T>> {
    const rel = fileOf(kind, id, scope);
    const text = await this.readOrNull(rel);
    if (text === null) throw new StoreError('NOT_FOUND', `Không tìm thấy ${rel}`);
    const parsed = parseYaml(KINDS[kind].schema, text);
    if (!parsed.ok) throw new StoreError('VALIDATION', `${rel}: ${parsed.error}`);
    return { data: parsed.data as T, revision: blobSha(text) };
  }

  put<T>(kind: EntityKind, id: string, data: T, baseRevision: string | null, scope?: string): Promise<Revisioned<T>> {
    const rel = fileOf(kind, id, scope);
    return this.withLock(rel, async () => {
      const def = KINDS[kind];
      const check = def.schema.safeParse(data);
      if (!check.success) {
        throw new StoreError('VALIDATION', check.error.issues.map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; '), check.error.issues);
      }
      if (def.idField && (check.data as Record<string, unknown>)[def.idField] !== id) {
        throw new StoreError('VALIDATION', `Trường ${def.idField} phải bằng "${id}"`);
      }
      await this.assertBase(kind, id, rel, baseRevision, scope);
      const text = stringifyStable(def.schema, data);
      await this.atomicWrite(rel, text);
      return { data: check.data as T, revision: blobSha(text) };
    });
  }

  remove(kind: EntityKind, id: string, baseRevision: string, scope?: string): Promise<void> {
    const rel = fileOf(kind, id, scope);
    return this.withLock(rel, async () => {
      await this.assertBase(kind, id, rel, baseRevision, scope);
      await rm(join(this.rootDir, rel));
    });
  }

  private async assertBase(kind: EntityKind, id: string, rel: string, base: string | null, scope?: string): Promise<void> {
    const current = await this.readOrNull(rel);
    if (current === null) {
      if (base === null) return;
      throw new StoreError('NOT_FOUND', `Không tìm thấy ${rel}: có thể người khác đã xóa`);
    }
    if (base !== null && blobSha(current) === base) return;
    let details: unknown;
    try {
      details = await this.get(kind, id, scope);
    } catch {
      details = { data: null, revision: blobSha(current) };
    }
    throw new StoreError('CONFLICT', base === null ? `${rel} đã tồn tại` : `Người khác vừa sửa ${rel}`, details);
  }

  private async readOrNull(rel: string): Promise<string | null> {
    try {
      return await readFile(join(this.rootDir, rel), 'utf8');
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  private async atomicWrite(rel: string, text: string): Promise<void> {
    const abs = join(this.rootDir, rel);
    await mkdir(dirname(abs), { recursive: true });
    const tmp = `${abs}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, text, 'utf8');
      await rename(tmp, abs);
    } catch (e) {
      await rm(tmp, { force: true }).catch(() => undefined);
      throw e;
    }
  }

  private withLock<R>(key: string, fn: () => Promise<R>): Promise<R> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    this.locks.set(key, tail);
    void tail.then(() => { if (this.locks.get(key) === tail) this.locks.delete(key); });
    return next;
  }
}
