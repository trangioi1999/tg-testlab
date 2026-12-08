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
    /**
     * Where login and Service Agreement requests are sent from. 'server' (default): from Node.
     * 'page': from inside the app tab (like the extension's postFormInTab), for gateways that check Origin/cookies.
     */
    requestsFrom: z.enum(['server', 'page']).optional(),
  }),
  landingPath: z.string().startsWith('/'),
  allowMutations: z.boolean().default(false),
});
export type Environment = z.infer<typeof EnvironmentSchema>;
