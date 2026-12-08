import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { main } from '../../src/cli.js';
import { SecretsFile } from '../../src/secrets/secrets-file.js';
import { FileStore } from '../../src/store/file-store.js';
import { FakeBpa } from '../../src/testing/fake-bpa.js';

const repo = resolve(import.meta.dirname, '../../..');
let bpa: FakeBpa;
beforeAll(async () => { bpa = await new FakeBpa({ users: { maker01: { password: 'pm', sas: [{ id: 'a', name: 'Công ty ABC' }] } } }).start(); });
afterAll(() => bpa.stop());

describe('testlab CLI', () => {
  it('usage → exit 2', async () => {
    expect(await main(['run', 'api'], '/nonexistent')).toBe(2);
  });

  it('a failing workflow → exit 1 and JUnit written', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tl-cli-'));
    execFileSync('git', ['init', '-q'], { cwd: root });
    await symlink(join(repo, 'tests'), join(root, 'tests'));
    const key = randomBytes(32).toString('base64');
    const store = new FileStore(root);
    await store.put('environment', 'fake', bpa.env(), null);
    await store.put('roles', 'roles', { roles: { maker: { fake: 'maker01' } } }, null);
    await store.put('user', 'maker01', { username: 'maker01', displayName: 'm', attributes: {}, passwordRef: 'fake/maker01' }, null, 'fake');
    await new SecretsFile(join(root, 'secrets.enc.yaml'), key).set('fake/maker01', 'pm');
    await store.put('workflow', 'sai', {
      id: 'sai', name: 'Sai tên', status: 'draft', tags: [], actors: { maker: { role: 'maker', context: 'Công ty ABC' } },
      steps: [{ id: 'a', name: 'Kiểm tra tên', actor: 'maker', run: 'demo.expectUser', with: { username: 'ai-do' } }],
    }, null);
    process.env['TESTLAB_KEY'] = key;
    process.env['PWTEST_EXPECT_TIMEOUT'] = '2000';
    try {
      expect(await main(['run', 'workflow', '--env', 'fake', '--workflow', 'sai'], root)).toBe(1);
    } finally {
      delete process.env['TESTLAB_KEY'];
      delete process.env['PWTEST_EXPECT_TIMEOUT'];
    }
    expect(existsSync(join(root, '.testlab/runs/RUN-0001/junit.xml'))).toBe(true);
  }, 120_000);
});
