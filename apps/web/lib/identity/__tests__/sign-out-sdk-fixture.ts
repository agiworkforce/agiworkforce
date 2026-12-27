import { vi, type Mock } from 'vitest';
import type { SessionEndingClient } from '../end-session';

/**
 * `blocked`: nothing reaches the sign-in service. `answer-lost`: the request arrives, its answer does
 * not. `silent`: the request arrives and the answer waits for `answer()`. `refused`: the service
 * answers with an error.
 */
type Line = 'open' | 'blocked' | 'answer-lost' | 'silent' | 'refused';

interface SignOutSdk {
  clerk: SessionEndingClient & { signOut: Mock };
  state: {
    line: Line;
    /** Our own server, which the SDK asks to clear its cache before it signs out. */
    ourServer: boolean;
    /** The sessions the sign-in service still has. */
    readonly alive: string[];
  };
  move: Mock<(to: string) => Promise<unknown>>;
  /** Lets the line work again, with everything that was still waiting on it. */
  answer: () => Promise<void>;
}

/**
 * Behaves as clerk-js 6.42.2 under @clerk/nextjs 7.9.24 was seen to, in the browser and in a probe
 * of the installed package: `signOut` waits for our server without end, drops its session before it
 * asks the service, and swallows a request that never arrived. `reload` tries again for a long time,
 * and updates the client without the session the SDK shows. A request that ends a session does both.
 */
export function signOutSdk(sessionIds: string[] = ['session-1']): SignOutSdk {
  let service = [...sessionIds];
  const waiting: (() => void)[] = [];
  const listeners = new Set<() => void>();
  const state = {
    line: 'open' as Line,
    ourServer: true,
    get alive() {
      return service;
    },
  };
  const unreachable = () => Object.assign(new Error('Failed to fetch'), { code: 'network_error' });
  const held = () => new Promise<void>((resolve) => void waiting.push(resolve));
  const emit = () => {
    for (const listener of [...listeners]) listener();
  };
  const move = vi.fn(async (_to: string): Promise<unknown> => undefined);

  const listed = () =>
    service.map((id) => ({ id, status: 'active', remove: () => endAtService([id]) }));
  const client = {
    sessions: listed(),
    get signedInSessions() {
      return this.sessions;
    },
    removeSessions: () => endAtService(service),
    reload: async () => {
      if (state.line === 'blocked' || state.line === 'silent') await held();
      client.sessions = listed();
    },
  };
  async function endAtService(ids: readonly string[]): Promise<void> {
    if (state.line === 'blocked') throw unreachable();
    if (state.line === 'refused') throw Object.assign(new Error('refused'), { status: 500 });
    const { line } = state;
    service = service.filter((id) => !ids.includes(id));
    if (line === 'answer-lost') throw unreachable();
    if (line === 'silent') await held();
    client.sessions = listed();
    if (clerk.session && !service.includes(clerk.session.id)) clerk.session = null;
    emit();
  }

  const signOut = vi.fn(
    async (
      first?: (() => unknown) | { redirectUrl?: string },
      second?: { redirectUrl?: string },
    ) => {
      if (client.sessions.length === 0) return;
      if (!state.ourServer) await new Promise(() => undefined);
      clerk.session = undefined;
      emit();
      await endAtService(service).catch((error: { code?: string }) => {
        if (error.code !== 'network_error') throw error;
      });
      if (typeof first === 'function') await first();
      else await move((first ?? second)?.redirectUrl ?? '/');
    },
  );
  const clerk = {
    loaded: true,
    client,
    session: (sessionIds[0] ? { id: sessionIds[0] } : null) as { id: string } | null | undefined,
    signOut,
    setActive: async () => {
      clerk.session = null;
      emit();
    },
    addListener: (listener: () => void) => {
      listeners.add(listener);
      listener();
      return () => void listeners.delete(listener);
    },
    on: vi.fn(),
    off: vi.fn(),
    redirectWithAuth: move,
    buildAfterSignOutUrl: () => '/',
  };
  return {
    clerk,
    state,
    move,
    answer: async () => {
      state.line = 'open';
      for (const resume of waiting.splice(0)) resume();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}
