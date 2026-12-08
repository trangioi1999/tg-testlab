import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import YAML from 'yaml';
import type { Endpoint, OpenApiOverview, OpenApiSource, Project, PullResult, Workflow } from '@tg/shared';
import type { AppDeps } from '../app.js';
import { StoreError } from '../store/store.js';
import { operations, opKey } from './doc.js';
import { generateSmoke, planSmoke, type SmokeFixtures } from './generate.js';
import { pullSpecs, readServiceDocs, serviceDir } from './pull.js';

async function sources(deps: AppDeps): Promise<OpenApiSource[]> {
  const project = await deps.store.get<Project>('project', 'project').catch(() => null);
  const stored = (await deps.store.list<OpenApiSource>('openapiSource')).items.map((i) => i.data);
  const byService = new Map(stored.map((s) => [s.service, s]));
  for (const b of project?.data.backend ?? []) {
    if (!byService.has(b.service)) byService.set(b.service, { service: b.service, repo: b.repo, ref: 'develop', globs: b.openapi });
  }
  return [...byService.values()];
}

async function fixtures(root: string, service: string): Promise<SmokeFixtures> {
  try {
    const raw = YAML.parse(await readFile(join(serviceDir(root, service), 'fixtures.yaml'), 'utf8')) as Partial<SmokeFixtures> | null;
    return { role: raw?.role ?? 'maker', operations: raw?.operations ?? {} };
  } catch {
    return { role: 'maker', operations: {} };
  }
}

async function lastPull(root: string, service: string): Promise<PullResult | null> {
  try { return JSON.parse(await readFile(join(serviceDir(root, service), 'last-pull.json'), 'utf8')) as PullResult; } catch { return null; }
}

/** Write tests/api/<service>.spec.ts from the pulled specs and fixtures.yaml. */
export async function regenerate(deps: AppDeps, service: string): Promise<string> {
  const docs = await readServiceDocs(deps.rootDir, service);
  const fx = await fixtures(deps.rootDir, service);
  const cases = docs.flatMap((d) => planSmoke(d.doc, fx));
  const rel = `tests/api/${service}.spec.ts`;
  await mkdir(join(deps.rootDir, 'tests/api'), { recursive: true });
  await writeFile(join(deps.rootDir, rel), generateSmoke(service, cases, fx.role));
  return rel;
}

export async function pullAll(deps: AppDeps, only?: string): Promise<PullResult[]> {
  const gitlab = deps.gitlab ? await deps.gitlab() : null;
  if (!gitlab) throw new StoreError('AUTH_FAILED', 'Chưa kết nối GitLab: đặt token trong Cài đặt.');
  const out: PullResult[] = [];
  for (const src of (await sources(deps)).filter((s) => !only || s.service === only)) {
    const r = await pullSpecs(src, gitlab, deps.rootDir, deps.store);
    const testFile = await regenerate(deps, src.service);
    await deps.git.commitPaths([`data/openapi/${src.service}`, testFile], `data: pull openapi ${src.service} @ ${r.commit.slice(0, 8)}`);
    out.push(r);
  }
  return out;
}

export async function overview(deps: AppDeps): Promise<OpenApiOverview> {
  const workflows = (await deps.store.list<Workflow>('workflow')).items.map((i) => i.data);
  const res: OpenApiOverview = { services: [], endpoints: {} };
  for (const src of await sources(deps)) {
    const docs = await readServiceDocs(deps.rootDir, src.service);
    const fx = await fixtures(deps.rootDir, src.service);
    const last = await lastPull(deps.rootDir, src.service);
    const changes = new Map((last?.changes ?? []).map((c) => [`${c.method} ${c.path}`, c]));
    const eps: Endpoint[] = docs.flatMap((d) => operations(d.doc)).map((o) => {
      const key = opKey(o);
      const ch = changes.get(key);
      const needsData = o.params.some((p) => p.in === 'path' && p.example === undefined && !fx.operations[key]?.params?.[p.name]);
      const test: Endpoint['test'] = needsData ? 'needs-data' : ch?.kind === 'added' ? 'new' : ch?.breaking ? 'regenerate' : 'yes';
      return { method: o.method, path: o.path, tag: o.tag, test, workflows: workflows.filter((w) => w.steps.some((s) => s.captured?.apis.includes(key))).map((w) => w.name) };
    });
    res.endpoints[src.service] = eps;
    res.services.push({
      service: src.service, files: docs.length, endpoints: eps.length, changed: last?.changes.length ?? 0,
      ...(src.pulledCommit ? { pulledCommit: src.pulledCommit } : {}), ...(src.pulledAt ? { pulledAt: src.pulledAt } : {}),
    });
  }
  return res;
}
