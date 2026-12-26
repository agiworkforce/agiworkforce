import { vi, type Mock } from 'vitest';
import type { SessionEndingClient } from '../end-session';

interface SignOutSdk {
  clerk: SessionEndingClient;
  state: { requestsArrive: boolean; alive: { id: string }[] };
  move: Mock<(to: string) => Promise<unknown>>;
}

/**
 * Signs out the way the SDK does (read in clerk-js 6.42.2 `signOut`): a request that never arrived
 * is swallowed, and the callback, or its own move when there is none, runs all the same. For a
 * session that is not the active one, here the first, neither runs.
 */
export function signOutSdk(sessionIds: string[] = ['session-1']): SignOutSdk {
  const state = { requestsArrive: true, alive: sessionIds.map((id) => ({ id })) };
  const move = vi.fn(async (_to: string): Promise<unknown> => undefined);
  type Options = { sessionId?: string; redirectUrl?: string };
  const signOut = vi.fn(async (first?: (() => unknown) | Options, second?: Options) => {
    const callback = typeof first === 'function' ? first : undefined;
    const options = (typeof first === 'object' ? first : second) ?? {};
    if (state.alive.length === 0) return;
    const { sessionId } = options;
    const active = sessionId === undefined || sessionId === state.alive[0]?.id;
    if (state.requestsArrive) {
      state.alive =
        sessionId === undefined ? [] : state.alive.filter((session) => session.id !== sessionId);
    }
    if (!active) return;
    if (callback) await callback();
    else await move(options.redirectUrl ?? '/');
  });
  const clerk = {
    loaded: true,
    on: vi.fn(),
    off: vi.fn(),
    signOut,
    redirectWithAuth: move,
    buildAfterSignOutUrl: () => '/',
    get client() {
      return { sessions: state.alive, signedInSessions: state.alive };
    },
  };
  return { clerk, state, move };
}
