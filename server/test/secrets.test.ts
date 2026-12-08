import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { decrypt, encrypt } from '../src/secrets/secret-box.js';
import { SecretsFile } from '../src/secrets/secrets-file.js';
import { EnvTokenStore } from '../src/secrets/token-store.js';

const key = randomBytes(32);
const keyB64 = key.toString('base64');
let file: string;

beforeEach(async () => {
  file = join(await mkdtemp(join(tmpdir(), 'tl-sec-')), 'secrets.enc.yaml');
});

describe('secret box', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const a = encrypt('Mật khẩu@123', key);
    expect(a).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);
    expect(decrypt(a, key)).toBe('Mật khẩu@123');
    expect(encrypt('Mật khẩu@123', key)).not.toBe(a);
  });

  it('tampered ciphertext throws', () => {
    const parts = encrypt('abc', key).split(':');
    const ct = Buffer.from(parts[3]!, 'base64');
    ct[0] = ct[0]! ^ 1;
    parts[3] = ct.toString('base64');
    expect(() => decrypt(parts.join(':'), key)).toThrow();
  });
});

describe('SecretsFile', () => {
  it('stores ciphertext only and reads it back', async () => {
    const s = new SecretsFile(file, keyB64);
    await s.set('uat/maker01', 'P@ss-maker01');
    expect(await s.get('uat/maker01')).toBe('P@ss-maker01');
    const raw = await readFile(file, 'utf8');
    expect(raw).not.toContain('P@ss-maker01');
    expect(raw).toContain('uat/maker01');
  });

  it('missing key → SECRET_KEY_MISSING', async () => {
    const s = new SecretsFile(file, undefined);
    expect(await s.check()).toBe('missing');
    await expect(s.get('uat/maker01')).rejects.toMatchObject({ code: 'SECRET_KEY_MISSING' });
    await expect(s.set('uat/maker01', 'x')).rejects.toMatchObject({ code: 'SECRET_KEY_MISSING' });
  });

  it('malformed key → invalid', async () => {
    expect(await new SecretsFile(file, 'abc').check()).toBe('invalid');
  });

  it('wrong key → SECRET_KEY_INVALID and the file is untouched', async () => {
    await new SecretsFile(file, keyB64).set('uat/maker01', 'one');
    const before = await readFile(file, 'utf8');
    const wrong = new SecretsFile(file, randomBytes(32).toString('base64'));
    expect(await wrong.check()).toBe('invalid');
    await expect(wrong.get('uat/maker01')).rejects.toMatchObject({ code: 'SECRET_KEY_INVALID' });
    await expect(wrong.set('uat/checker01', 'two')).rejects.toMatchObject({ code: 'SECRET_KEY_INVALID' });
    expect(await readFile(file, 'utf8')).toBe(before);
  });

  it('unknown ref → NOT_FOUND; empty file with a key is ok', async () => {
    const s = new SecretsFile(file, keyB64);
    expect(await s.check()).toBe('ok');
    await expect(s.get('uat/nobody')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('EnvTokenStore', () => {
  it('reads GITLAB_TOKEN / JIRA_TOKEN and refuses writes', async () => {
    const t = new EnvTokenStore({ GITLAB_TOKEN: 'glpat-x' });
    expect(await t.get('gitlab')).toBe('glpat-x');
    expect(await t.get('jira')).toBeNull();
    await expect(t.set('jira', 'y')).rejects.toThrow();
  });
});
