import { z } from 'zod';
import { SLUG } from '../ids.js';

export const EnvironmentSchema = z.object({
  id: z.string().regex(SLUG),
  name: z.string().min(1),
  appOrigin: z.url(),
  apiBaseUrl: z.url(),
  keycloak: z.object({
    issuer: z.url(),
    clientId: z.string().min(1),
    loginMode: z.enum(['direct', 'redirect']),
  }),
  landingPath: z.string().startsWith('/'),
  allowMutations: z.boolean().default(false),
});
export type Environment = z.infer<typeof EnvironmentSchema>;
