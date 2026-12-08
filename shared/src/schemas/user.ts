import { z } from 'zod';
import { USERNAME } from '../ids.js';

export const TestUserSchema = z.object({
  username: z.string().regex(USERNAME, 'Username chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang'),
  displayName: z.string().min(1),
  attributes: z.record(z.string(), z.string()).default({}),
  passwordRef: z.string().min(1),
  defaultContext: z.string().optional(),
});
export type TestUser = z.infer<typeof TestUserSchema>;

/** role -> envId -> username */
export const RolesSchema = z.object({
  roles: z.record(z.string(), z.record(z.string(), z.string().regex(USERNAME))),
});
export type Roles = z.infer<typeof RolesSchema>;

export const UserHealthSchema = z.object({
  status: z.enum(['ok', 'auth_failed', 'locked', 'no_sa', 'unchecked']),
  message: z.string().optional(),
  checkedAt: z.string().optional(),
});
export type UserHealth = z.infer<typeof UserHealthSchema>;
