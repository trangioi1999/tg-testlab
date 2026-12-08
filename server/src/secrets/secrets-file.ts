import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import YAML from 'yaml';
import { StoreError } from '../store/store.js';
import { decrypt, encrypt } from './secret-box.js';

const CHECK_REF = '_check';
const CHECK_VALUE = 'tg-testlab';

const MSG_MISSING = 'Chưa có khóa TESTLAB_KEY. Xin khóa của team rồi đặt trong Cài đặt hoặc biến môi trường TESTLAB_KEY.';
const MSG_INVALID = 'TESTLAB_KEY không đúng với secrets.enc.yaml. Kiểm tra lại khóa của team.';

/**
 * secrets.enc.yaml: `ref: v1:...` per test-user password. Committed to Git, values always encrypted.
 * A `_check` entry lets a wrong key be detected even before any password is read.
 */
export class SecretsFile {
  constructor(readonly path: string, private keyB64: string | undefined) {}

  get hasKey(): boolean {
    return !!this.keyB64;
  }

  get currentKey(): string | undefined {
    return this.keyB64;
  }

  setKey(keyB64: string | undefined): void {
    this.keyB64 = keyB64;
  }

  async check(): Promise<'ok' | 'missing' | 'invalid'> {
    if (!this.keyB64) return 'missing';
    const key = this.parseKey();
    if (!key) return 'invalid';
    const map = await this.read();
    const probe = map[CHECK_REF] ?? Object.values(map)[0];
    if (!probe) return 'ok';
    try {
      decrypt(probe, key);
      return 'ok';
    } catch {
      return 'invalid';
    }
  }

  async get(ref: string): Promise<string> {
    const key = await this.requireKey();
    const box = (await this.read())[ref];
    if (!box) throw new StoreError('NOT_FOUND', `Chưa có mật khẩu cho ${ref}`);
    try {
      return decrypt(box, key);
    } catch {
      throw new StoreError('SECRET_KEY_INVALID', MSG_INVALID);
    }
  }

  async set(ref: string, plain: string): Promise<void> {
    const key = await this.requireKey();
    const map = await this.read();
    map[CHECK_REF] ??= encrypt(CHECK_VALUE, key);
    map[ref] = encrypt(plain, key);
    await mkdir(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    await writeFile(tmp, YAML.stringify(sortKeys(map), { lineWidth: 0 }), 'utf8');
    await rename(tmp, this.path);
  }

  private async requireKey(): Promise<Buffer> {
    const state = await this.check();
    if (state === 'missing') throw new StoreError('SECRET_KEY_MISSING', MSG_MISSING);
    if (state === 'invalid') throw new StoreError('SECRET_KEY_INVALID', MSG_INVALID);
    return this.parseKey()!;
  }

  private parseKey(): Buffer | null {
    if (!this.keyB64) return null;
    const buf = Buffer.from(this.keyB64, 'base64');
    return buf.length === 32 ? buf : null;
  }

  private async read(): Promise<Record<string, string>> {
    try {
      const parsed: unknown = YAML.parse(await readFile(this.path, 'utf8'));
      if (!parsed || typeof parsed !== 'object') return {};
      return Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw e;
    }
  }
}

function sortKeys(map: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
}
