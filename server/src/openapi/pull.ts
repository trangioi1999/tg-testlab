import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import picomatch from 'picomatch';
import YAML from 'yaml';
import type { OpenApiSource, PullResult } from '@tg/shared';
import type { GitLabClient } from '../integrations/gitlab/gitlab-client.js';
import type { Store } from '../store/store.js';
import { diffSpecs } from './diff.js';
import { isOpenApi, loadDoc, type OpenApiDoc } from './doc.js';

export const RESERVED = new Set(['source.yaml', 'fixtures.yaml', 'last-pull.json']);
export const serviceDir = (root: string, service: string) => join(root, 'data/openapi', service);

/** Load every pulled spec file of a service. */
export async function readServiceDocs(root: string, service: string): Promise<{ file: string; doc: OpenApiDoc }[]> {
  const dir = serviceDir(root, service);
  let names: string[] = [];
  try { names = (await readdir(dir)).filter((n) => !RESERVED.has(n) && /\.(ya?ml|json)$/.test(n)); } catch { return []; }
  const out: { file: string; doc: OpenApiDoc }[] = [];
  for (const n of names.sort()) {
    try { out.push({ file: n, doc: await loadDoc(YAML.parse(await readFile(join(dir, n), 'utf8'))) }); } catch { /* broken file: skip */ }
  }
  return out;
}

/** Pull OpenAPI files of one service from GitLab (spec §7.1), store them, record the commit and the diff. */
export async function pullSpecs(
  source: OpenApiSource, gitlab: Pick<GitLabClient, 'listTree' | 'rawFile' | 'headCommit'>, root: string, store: Store,
): Promise<PullResult> {
  const commit = await gitlab.headCommit(source.repo, source.ref);
  const match = picomatch(source.globs);
  const tree = (await gitlab.listTree(source.repo, source.ref)).filter((e) => e.type === 'blob' && /\.(ya?ml|json)$/.test(e.path) && match(e.path));
  const fetched: { name: string; text: string; doc: OpenApiDoc }[] = [];
  for (const e of tree) {
    const text = await gitlab.rawFile(source.repo, source.ref, e.path);
    let raw: unknown;
    try { raw = YAML.parse(text); } catch { continue; }
    if (!isOpenApi(raw)) continue;
    fetched.push({ name: e.path.replace(/\//g, '__'), text, doc: await loadDoc(raw) });
  }
  const before = await readServiceDocs(root, source.service);
  const changes = diffSpecs(before.map((b) => b.doc), fetched.map((f) => f.doc));

  const dir = serviceDir(root, source.service);
  await mkdir(dir, { recursive: true });
  for (const b of before) if (!fetched.some((f) => f.name === b.file)) await rm(join(dir, b.file));
  for (const f of fetched) await writeFile(join(dir, f.name), f.text);
  const result: PullResult = { service: source.service, commit, changes };
  await writeFile(join(dir, 'last-pull.json'), JSON.stringify({ ...result, pulledAt: new Date().toISOString() }, null, 2));

  const current = await store.get<OpenApiSource>('openapiSource', source.service).catch(() => null);
  await store.put('openapiSource', source.service, { ...source, pulledCommit: commit, pulledAt: new Date().toISOString() }, current?.revision ?? null);
  return result;
}
