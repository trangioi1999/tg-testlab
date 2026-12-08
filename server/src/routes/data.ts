import type { FastifyPluginAsync } from 'fastify';
import { ROUTES, type Environment, type Project, type Roles, type TestCase, type Workflow } from '@tg/shared';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { saveAndCommit } from './save.js';

const Body = z.object({ data: z.unknown(), baseRevision: z.string().nullable() });
const Id = z.object({ id: z.string() });
const Key = z.object({ key: z.string() });

/** Project, environments, roles, workflows, test cases: plain revisioned CRUD. */
export const dataRoutes: FastifyPluginAsync<{ deps: AppDeps }> = async (app, { deps }) => {
  app.get(ROUTES.getProject.path, () => deps.store.get<Project>('project', 'project'));
  app.put(ROUTES.saveProject.path, (req) => {
    const b = Body.parse(req.body);
    return saveAndCommit(deps, 'project', 'project', b.data as Project, b.baseRevision);
  });

  app.get(ROUTES.listEnvironments.path, () => deps.store.list<Environment>('environment'));
  app.put(ROUTES.saveEnvironment.path, (req) => {
    const b = Body.parse(req.body);
    return saveAndCommit(deps, 'environment', Id.parse(req.params).id, b.data as Environment, b.baseRevision);
  });

  app.get(ROUTES.getRoles.path, () => deps.store.get<Roles>('roles', 'roles'));
  app.put(ROUTES.saveRoles.path, (req) => {
    const b = Body.parse(req.body);
    return saveAndCommit(deps, 'roles', 'roles', b.data as Roles, b.baseRevision);
  });

  app.get(ROUTES.listWorkflows.path, () => deps.store.list<Workflow>('workflow'));
  app.get(ROUTES.getWorkflow.path, (req) => deps.store.get<Workflow>('workflow', Id.parse(req.params).id));
  app.put(ROUTES.saveWorkflow.path, (req) => {
    const b = Body.parse(req.body);
    return saveAndCommit(deps, 'workflow', Id.parse(req.params).id, b.data as Workflow, b.baseRevision);
  });

  app.get(ROUTES.listTestCases.path, () => deps.store.list<TestCase>('testCase'));
  app.put(ROUTES.saveTestCase.path, (req) => {
    const b = Body.parse(req.body);
    return saveAndCommit(deps, 'testCase', Key.parse(req.params).key, b.data as TestCase, b.baseRevision);
  });
};
