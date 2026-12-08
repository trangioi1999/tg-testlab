import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FIXTURES, type Revisioned, type Workflow } from '@tg/shared';
import { makeHarness } from './helpers/harness.js';

type H = Awaited<ReturnType<typeof makeHarness>>;
let h: H;
afterEach(async () => { await h?.app.close(); });

function multipart(name: string, filename: string, content: string) {
  const boundary = '----tl' + Math.random().toString(16).slice(2);
  const payload = `--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${filename}"\r\nContent-Type: text/csv\r\n\r\n${content}\r\n--${boundary}--\r\n`;
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('server app', () => {
  it('rejects requests not from localhost', async () => {
    h = await makeHarness();
    const res = await h.app.inject({ method: 'GET', url: '/api/status', remoteAddress: '10.1.2.3' });
    expect(res.statusCode).toBe(403);
  });

  it('status reports tokens, key and git', async () => {
    h = await makeHarness();
    const res = await h.app.inject({ method: 'GET', url: '/api/status' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ gitlab: { hasToken: true }, jira: { hasToken: false }, secretKey: 'ok', git: { branch: 'main', pending: 0 } });
  });

  it('save workflow commits it; stale revision → 409 with current version', async () => {
    h = await makeHarness();
    const got = (await h.app.inject({ method: 'GET', url: '/api/workflows/duyet-lenh-thanh-toan' })).json<Revisioned<Workflow>>();
    const ok = await h.app.inject({ method: 'PUT', url: '/api/workflows/duyet-lenh-thanh-toan', payload: { data: { ...got.data, name: 'Mới' }, baseRevision: got.revision } });
    expect(ok.statusCode).toBe(200);
    expect(h.git('log', '-1', '--pretty=%s')).toBe('data: update workflow duyet-lenh-thanh-toan');

    const stale = await h.app.inject({ method: 'PUT', url: '/api/workflows/duyet-lenh-thanh-toan', payload: { data: { ...got.data, name: 'Cũ' }, baseRevision: got.revision } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: 'CONFLICT', details: { data: { name: 'Mới' } } });
  });

  it('invalid body → 400 VALIDATION with a Vietnamese message', async () => {
    h = await makeHarness();
    const res = await h.app.inject({ method: 'PUT', url: '/api/workflows/x', payload: { data: { id: 'x' }, baseRevision: null } });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('VALIDATION');
  });

  it('lists report broken files instead of failing', async () => {
    h = await makeHarness();
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(h.root, 'data/workflows/hong.yaml'), 'id: [');
    const res = (await h.app.inject({ method: 'GET', url: '/api/workflows' })).json();
    expect(res.items).toHaveLength(6);
    expect(res.invalid).toEqual([expect.objectContaining({ file: 'data/workflows/hong.yaml' })]);
  });

  it('saving a user stores the password only encrypted and never returns it', async () => {
    h = await makeHarness();
    const u = { username: 'maker09', displayName: 'Maker 09', attributes: {}, passwordRef: 'uat/maker09' };
    const res = await h.app.inject({ method: 'PUT', url: '/api/environments/uat/users/maker09', payload: { data: u, baseRevision: null, password: 'Sieu-Bi-Mat-9' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('Sieu-Bi-Mat-9');
    const list = await h.app.inject({ method: 'GET', url: '/api/environments/uat/users' });
    expect(list.body).not.toContain('Sieu-Bi-Mat-9');
    const enc = await readFile(join(h.root, 'secrets.enc.yaml'), 'utf8');
    expect(enc).toContain('uat/maker09');
    expect(enc).not.toContain('Sieu-Bi-Mat-9');
    expect(await h.deps.secrets.get('uat/maker09')).toBe('Sieu-Bi-Mat-9');
    expect(h.git('show', '--name-only', '--pretty=', 'HEAD').split('\n').sort()).toEqual(['data/users/uat/maker09.yaml', 'secrets.enc.yaml']);
  });

  it('a new user without password is refused', async () => {
    h = await makeHarness();
    const u = { username: 'maker10', displayName: 'M', attributes: {}, passwordRef: 'uat/maker10' };
    const res = await h.app.inject({ method: 'PUT', url: '/api/environments/uat/users/maker10', payload: { data: u, baseRevision: null, password: null } });
    expect(res.statusCode).toBe(400);
  });

  it('import preview classifies rows like the mockup, commit adds only valid ones', async () => {
    h = await makeHarness();
    const csv = [
      'username,displayName,role,password,context',
      'maker03,Maker 03,maker,p1,Công ty ABC',
      'checker02,Checker 02,checker,p2,',
      'maker01,Trùng,maker,p3,',
      'approver 03,Có cách,approver,p4,',
      'rm02,RM,quan-ly,p5,',
    ].join('\n');
    const mp = multipart('file', 'users.csv', csv);
    const res = await h.app.inject({ method: 'POST', url: '/api/environments/uat/users/import', ...mp });
    expect(res.statusCode).toBe(200);
    const preview = res.json();
    expect(preview.rows.map((r: { username: string; result: string }) => [r.username, r.result])).toEqual([
      ['maker03', 'ok'], ['checker02', 'ok'], ['maker01', 'duplicate'], ['approver 03', 'error'], ['rm02', 'error'],
    ]);
    expect(preview.rows[3].message).toBe('Username có khoảng trắng');
    expect(preview.rows[4].message).toBe('Role quan-ly chưa có');
    expect(preview.rows[0].row).toBe(2);

    const commit = await h.app.inject({ method: 'POST', url: `/api/environments/uat/users/import/${preview.previewId}` });
    expect(commit.json()).toEqual({ added: 2 });
    const users = (await h.app.inject({ method: 'GET', url: '/api/environments/uat/users' })).json();
    expect(users.items).toHaveLength(9);
    expect(await h.deps.secrets.get('uat/checker02')).toBe('p2');
  });

  it('tokens are stored but never echoed', async () => {
    h = await makeHarness();
    const res = await h.app.inject({ method: 'PUT', url: '/api/tokens/jira', payload: { token: 'jira-secret' } });
    expect(res.statusCode).toBe(204);
    const status = await h.app.inject({ method: 'GET', url: '/api/status' });
    expect(status.body).not.toContain('jira-secret');
    expect(status.json().jira.hasToken).toBe(true);
  });

  it('local config round-trips in .testlab and is validated', async () => {
    h = await makeHarness();
    const put = await h.app.inject({ method: 'PUT', url: '/api/local-config', payload: { ...FIXTURES.localConfig, workers: 4 } });
    expect(put.json().workers).toBe(4);
    expect(await readFile(join(h.root, '.testlab/local.yaml'), 'utf8')).toContain('workers: 4');
    const bad = await h.app.inject({ method: 'PUT', url: '/api/local-config', payload: { workers: 99 } });
    expect(bad.statusCode).toBe(400);
  });

  it('unknown /api route → 404 ApiError; GET / serves the app when built', async () => {
    const { mkdir, writeFile } = await import('node:fs/promises');
    h = await makeHarness();
    expect((await h.app.inject({ method: 'GET', url: '/api/nope' })).json().code).toBe('NOT_FOUND');
    await h.app.close();
    const h2 = await makeHarness();
    await h2.app.close();
    const dist = join(h2.root, 'app/dist/app/browser');
    await mkdir(dist, { recursive: true });
    await writeFile(join(dist, 'index.html'), '<!doctype html><title>TG TestLab</title>');
    const { createApp } = await import('../src/app.js');
    h = { ...h2, app: await createApp({ ...h2.deps, appDist: dist }) };
    const page = await h.app.inject({ method: 'GET', url: '/workflows/abc' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('TG TestLab');
    await writeFile(join(dist, 'main-NEW.js'), 'console.log(1)');
    const js = await h.app.inject({ method: 'GET', url: '/main-NEW.js' });
    expect(js.headers['content-type']).toContain('javascript');
    expect((await h.app.inject({ method: 'GET', url: '/main-OLD.js' })).statusCode).toBe(404);
  });
});
