import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GitSync } from '../src/git/git-sync.js';

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function clone(bare: string, name: string, base: string): Promise<string> {
  const dir = join(base, name);
  git(base, 'clone', '-q', bare, name);
  git(dir, 'config', 'user.name', name);
  git(dir, 'config', 'user.email', `${name}@test`);
  git(dir, 'config', 'commit.gpgsign', 'false');
  return dir;
}

let a: string;
let b: string;

beforeEach(async () => {
  const base = await mkdtemp(join(tmpdir(), 'tl-git-'));
  const bare = join(base, 'origin.git');
  git(base, 'init', '-q', '--bare', '-b', 'main', bare);
  a = await clone(bare, 'a', base);
  await mkdir(join(a, 'data'), { recursive: true });
  await writeFile(join(a, 'data/roles.yaml'), 'roles: {}\n');
  git(a, 'add', '.');
  git(a, 'commit', '-q', '-m', 'init');
  git(a, 'push', '-q', '-u', 'origin', 'main');
  b = await clone(bare, 'b', base);
});

describe('GitSync', () => {
  it('commitPaths commits only the given files and counts them as pending', async () => {
    const sa = new GitSync(a);
    await writeFile(join(a, 'data/roles.yaml'), 'roles:\n  maker: {}\n');
    await writeFile(join(a, 'other.txt'), 'x');
    await sa.commitPaths(['data/roles.yaml'], 'data: update roles');
    expect(git(a, 'log', '-1', '--pretty=%s')).toBe('data: update roles');
    expect(git(a, 'status', '--porcelain')).toBe('?? other.txt');
    expect((await sa.status()).pending).toBe(1);
    expect((await sa.status()).branch).toBe('main');
  });

  it('sync pushes local commits and the other clone pulls them', async () => {
    const sa = new GitSync(a);
    await writeFile(join(a, 'data/new.yaml'), 'x: 1\n');
    await sa.commitPaths(['data/new.yaml'], 'data: add new');
    expect(await sa.sync()).toEqual({ pulled: 0, pushed: 1, conflicts: [] });
    const res = await new GitSync(b).sync();
    expect(res).toEqual({ pulled: 1, pushed: 0, conflicts: [] });
    expect(await readFile(join(b, 'data/new.yaml'), 'utf8')).toBe('x: 1\n');
  });

  it('conflicting edits: sync reports the file and leaves the local tree as before', async () => {
    const sa = new GitSync(a);
    const sb = new GitSync(b);
    await writeFile(join(a, 'data/roles.yaml'), 'roles:\n  a: {}\n');
    await sa.commitPaths(['data/roles.yaml'], 'a edit');
    await sa.sync();
    await writeFile(join(b, 'data/roles.yaml'), 'roles:\n  b: {}\n');
    await sb.commitPaths(['data/roles.yaml'], 'b edit');
    const headBefore = git(b, 'rev-parse', 'HEAD');

    const res = await sb.sync();

    expect(res.conflicts).toEqual([{ file: 'data/roles.yaml' }]);
    expect(res.pushed).toBe(0);
    expect(git(b, 'rev-parse', 'HEAD')).toBe(headBefore);
    expect(git(b, 'status', '--porcelain')).toBe('');
    expect(await readFile(join(b, 'data/roles.yaml'), 'utf8')).toBe('roles:\n  b: {}\n');
  });

  it('auto-pull skips when there are uncommitted changes, pulls otherwise', async () => {
    const sa = new GitSync(a);
    await writeFile(join(a, 'data/x.yaml'), 'x: 1\n');
    await sa.commitPaths(['data/x.yaml'], 'x');
    await sa.sync();

    const sb = new GitSync(b);
    await writeFile(join(b, 'data/roles.yaml'), 'dirty\n');
    expect(await sb.autoPullOnce()).toBe('skipped');
    git(b, 'checkout', '--', 'data/roles.yaml');
    expect(await sb.autoPullOnce()).toBe('pulled');
    expect(await readFile(join(b, 'data/x.yaml'), 'utf8')).toBe('x: 1\n');
  });

  it('status reports commits behind after fetch', async () => {
    const sa = new GitSync(a);
    await writeFile(join(a, 'data/y.yaml'), 'y: 1\n');
    await sa.commitPaths(['data/y.yaml'], 'y');
    await sa.sync();
    const sb = new GitSync(b);
    await sb.fetch();
    expect(await sb.status()).toMatchObject({ pending: 0, behind: 1 });
  });
});
