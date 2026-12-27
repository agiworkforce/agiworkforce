/**
 * A session cookie is there, and no lookup has said whose it is: `checking` while
 * one may still answer, `unavailable` once it failed or took too long.
 */
export type UnconfirmedSession = 'checking' | 'unavailable';

export type SessionStanding = UnconfirmedSession | 'signed-in' | 'signed-out';

export interface SessionStandingState {
  user: unknown;
  initialized: boolean;
  unconfirmedSession?: UnconfirmedSession | null;
}

/** Who a page may take the person for. Only `signed-out` is a visitor. */
export function sessionStanding(state: SessionStandingState): SessionStanding {
  if (state.user) return 'signed-in';
  if (state.unconfirmedSession) return state.unconfirmedSession;
  return state.initialized ? 'signed-out' : 'checking';
}
