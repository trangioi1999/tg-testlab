import {
  EnvironmentSchema, OpenApiSourceSchema, ProjectSchema, RolesSchema, SLUG, TEST_CASE_KEY, TestCaseSchema,
  TestUserSchema, USERNAME, WorkflowSchema,
} from '@tg/shared';
import type { z } from 'zod';
import { StoreError, type EntityKind } from './store.js';

interface KindDef {
  schema: z.ZodType;
  /** Directory (repo-relative) for collections, or the file for singletons. */
  location: (scope?: string) => string;
  singleton: boolean;
  idPattern: RegExp;
  /** Field of the entity that must equal the id. */
  idField?: string;
  scoped: boolean;
}

export const KINDS: Record<EntityKind, KindDef> = {
  project: { schema: ProjectSchema, location: () => 'data/project.yaml', singleton: true, idPattern: /.*/, scoped: false },
  roles: { schema: RolesSchema, location: () => 'data/roles.yaml', singleton: true, idPattern: /.*/, scoped: false },
  environment: { schema: EnvironmentSchema, location: () => 'data/environments', singleton: false, idPattern: SLUG, idField: 'id', scoped: false },
  user: { schema: TestUserSchema, location: (env) => `data/users/${env}`, singleton: false, idPattern: USERNAME, idField: 'username', scoped: true },
  workflow: { schema: WorkflowSchema, location: () => 'data/workflows', singleton: false, idPattern: SLUG, idField: 'id', scoped: false },
  testCase: { schema: TestCaseSchema, location: () => 'data/test-cases', singleton: false, idPattern: TEST_CASE_KEY, idField: 'key', scoped: false },
  /** One file per service, next to the pulled spec files: data/openapi/<service>/source.yaml */
  openapiSource: { schema: OpenApiSourceSchema, location: () => 'data/openapi', singleton: false, idPattern: SLUG, idField: 'service', scoped: false },
};

export function checkScope(def: KindDef, scope: string | undefined): void {
  if (!def.scoped) return;
  if (!scope || !SLUG.test(scope)) throw new StoreError('VALIDATION', `Môi trường không hợp lệ: "${scope ?? ''}"`);
}

export function checkId(def: KindDef, id: string): void {
  if (def.singleton) return;
  if (!def.idPattern.test(id) || id.includes('..') || id.includes('/')) {
    throw new StoreError('VALIDATION', `Mã không hợp lệ: "${id}"`);
  }
}

export function fileOf(kind: EntityKind, id: string, scope?: string): string {
  const def = KINDS[kind];
  checkScope(def, scope);
  if (def.singleton) return def.location();
  checkId(def, id);
  if (kind === 'openapiSource') return `${def.location()}/${id}/source.yaml`;
  return `${def.location(scope)}/${id}.yaml`;
}
