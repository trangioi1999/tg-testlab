/**
 * Everything specific to how the BPA web app stores its session.
 *
 * [Giả định] Placeholders until the BPA User Switcher extension source is available (spec §15).
 * Only this file should change when the real names are known; the engine and the fake BPA read from here.
 */

/** sessionStorage keys holding the Keycloak tokens. */
export const TOKEN_KEYS = {
  access: 'access_token',
  refresh: 'refresh_token',
  idToken: 'id_token',
  /** epoch ms */
  expiresAt: 'expires_at',
} as const;

/** localStorage keys for the chosen Service Agreement. */
export const CONTEXT_KEYS = {
  contextId: 'contextId',
  isLoggedIn: 'isLoggedIn',
} as const;

/** sessionStorage flags that stop SynchronizeSessionService from pulling a session from another tab or logging out. */
export const SYNC_FLAGS: Record<string, string> = {
  got_session_data_st: 'synced',
  checked_terminate_session: 'true',
};

/** Paths relative to Environment.apiBaseUrl. */
export const SA_PATHS = {
  me: '/users/me',
  serviceAgreements: '/service-agreements',
  userContext: '/user-context',
} as const;

/** Response header carrying the contextId after POST user-context; also sent on later API calls. */
export const CONTEXT_HEADER = 'x-user-context';

/** Body of POST user-context. */
export const userContextBody = (serviceAgreementId: string): unknown => ({ serviceAgreementId });

/** Service-agreement list item → id and display name. */
export function readServiceAgreement(raw: unknown): { id: string; name: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = r['id'] ?? r['serviceAgreementId'];
  const name = r['name'] ?? r['displayName'];
  return typeof id === 'string' && typeof name === 'string' ? { id, name } : null;
}

/** Every storage key the app uses for a session, cleared on switch (both storages). */
export const SESSION_KEYS: string[] = [
  ...Object.values(TOKEN_KEYS),
  ...Object.values(CONTEXT_KEYS),
  ...Object.keys(SYNC_FLAGS),
];
