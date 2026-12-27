'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { pollWhileWatched } from '@agiworkforce/client-runtime';
import type { AgentPresence, ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

import { useChatStore } from '@shared/stores/web-chat-store';
import {
  clerkSessionEnded,
  hasClerkSessionCookie,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';

import { agentsApi, type AgentsApi } from '../services/agents-client';

/** How long a roster read stays fresh before a new mount or focus reads it again. */
const ROSTER_FRESH_MS = 30_000;
/** How often the roster is re-read while one of the agents is doing something. */
const ROSTER_BUSY_POLL_MS = 10_000;

// Working outranks a deliverable that only waits to be reviewed, so a turn in
// flight shows Working over it; Needs input and Paused stay as they are.
const YIELDS_TO_WORKING: ReadonlySet<AgentPresence> = new Set(['idle', 'ready_for_review']);
const BUSY_PRESENCES: ReadonlySet<AgentPresence> = new Set(['working', 'needs_input']);

interface AgentRosterState {
  agents: ManagedCloudAgent[] | null;
  /** Whether the account may give an agent its own cloud computer; false until read. */
  cloudComputerAvailable: boolean;
  error: unknown;
  loadedAt: number;
  inFlight: Promise<ManagedCloudAgent[]> | null;
  refresh: (api?: AgentsApi) => Promise<ManagedCloudAgent[]>;
  /** Puts one agent's new state in the roster at once, as after a create or a rename. */
  upsert: (agent: ManagedCloudAgent) => void;
  remove: (agentId: string) => void;
  /** Forgets threads that left the chat list, so a link opens a new thread instead of a deleted one. */
  forgetThreads: (conversationIds: ReadonlySet<string>) => void;
  /** Shows a turn of the agent's thread as work at once, before the next roster read. */
  markWorking: (agentId: string) => void;
  /** Forgets the account's roster; a read still in flight for it publishes nothing. */
  reset: () => void;
}

/** Carries no message, so a caller shows its own wording for a read that did not land. */
class RosterAccountChangedError extends Error {
  override name = 'AbortError';
}

/** Whoever is signed in now; nothing is read for a visitor. */
function readForCurrentAccount(api: AgentsApi): Promise<ManagedCloudAgent[]> {
  if (!hasClerkSessionCookie()) return Promise.reject(new RosterAccountChangedError());
  return useAgentRosterStore.getState().refresh(api);
}

/** Moves on at every reset: a read keeps the one it started under and lands only while it holds. */
let rosterAccountEpoch = 0;

/**
 * The account the roster belongs to now, as a token: an action that awaits the
 * network takes it first and writes into the roster afterwards only while it
 * still matches, so a reply for the previous account never lands in the next.
 */
export function currentRosterAccount(): number {
  return rosterAccountEpoch;
}

function subscribeToRosterAccount(listener: () => void): () => void {
  return useAgentRosterStore.subscribe(listener);
}

/** The roster's account token, re-rendering the caller at every reset so it can drop the previous account's state. */
export function useRosterAccount(): number {
  return useSyncExternalStore(subscribeToRosterAccount, currentRosterAccount, currentRosterAccount);
}

/**
 * Whether a roster can be read now: `signed-in` once the session cookie is
 * there, `signed-out` only in the state Clerk treats as signed out, and
 * `unknown` before hydration and while a handshake is still resolving.
 */
export type RosterSession = 'signed-in' | 'signed-out' | 'unknown';

function rosterSession(): RosterSession {
  if (hasClerkSessionCookie()) return 'signed-in';
  return clerkSessionEnded() ? 'signed-out' : 'unknown';
}

function unknownRosterSession(): RosterSession {
  return 'unknown';
}

/** The session as the roster sees it, kept current by the shared session watcher. */
export function useRosterSession(): RosterSession {
  return useSyncExternalStore(subscribeToClerkSessionChange, rosterSession, unknownRosterSession);
}

const EMPTY_ROSTER: Pick<
  AgentRosterState,
  'agents' | 'cloudComputerAvailable' | 'error' | 'loadedAt' | 'inFlight'
> = {
  agents: null,
  cloudComputerAvailable: false,
  error: null,
  loadedAt: 0,
  inFlight: null,
};

/**
 * The person's agents with their presence and thread, read once and shared by
 * the sidebar, the Agents home, the chat page and the task board, so the status
 * dot, the header pill and the roster never disagree and the list is fetched
 * once per screen rather than once per consumer.
 */
export const useAgentRosterStore = create<AgentRosterState>((set, get) => ({
  ...EMPTY_ROSTER,
  refresh: (api = agentsApi) => {
    const running = get().inFlight;
    if (running) return running;
    const epoch = rosterAccountEpoch;
    const request = api.roster().then(
      ({ agents, cloudComputerAvailable }) => {
        if (epoch !== rosterAccountEpoch) return readForCurrentAccount(api);
        set({ agents, cloudComputerAvailable, error: null, loadedAt: Date.now(), inFlight: null });
        return agents;
      },
      (error: unknown) => {
        if (epoch !== rosterAccountEpoch) return readForCurrentAccount(api);
        set({ error, loadedAt: Date.now(), inFlight: null });
        throw error;
      },
    );
    set({ inFlight: request });
    return request;
  },
  upsert: (agent) =>
    set((state) => {
      const current = state.agents ?? [];
      const known = current.some((entry) => entry.id === agent.id);
      return {
        agents: known
          ? current.map((entry) => (entry.id === agent.id ? { ...entry, ...agent } : entry))
          : [agent, ...current],
      };
    }),
  remove: (agentId) =>
    set((state) => ({
      agents: state.agents ? state.agents.filter((entry) => entry.id !== agentId) : state.agents,
    })),
  forgetThreads: (conversationIds) =>
    set((state) => {
      if (!state.agents?.some((agent) => conversationIds.has(agent.threadConversationId ?? ''))) {
        return {};
      }
      return {
        agents: state.agents.map((agent) =>
          conversationIds.has(agent.threadConversationId ?? '')
            ? { ...agent, threadConversationId: null }
            : agent,
        ),
      };
    }),
  markWorking: (agentId) =>
    set((state) => ({
      agents: state.agents
        ? state.agents.map((agent) =>
            agent.id === agentId && YIELDS_TO_WORKING.has(agent.presence ?? 'idle')
              ? { ...agent, presence: 'working' }
              : agent,
          )
        : state.agents,
    })),
  reset: () => {
    rosterAccountEpoch += 1;
    set(EMPTY_ROSTER);
  },
}));

function refreshQuietly(api?: AgentsApi): void {
  useAgentRosterStore
    .getState()
    .refresh(api)
    .catch(() => undefined);
}

function stale(): boolean {
  return Date.now() - useAgentRosterStore.getState().loadedAt > ROSTER_FRESH_MS;
}

/**
 * Keeps the roster current while a consumer is mounted: read on mount when
 * stale, again when the window regains focus, and every few seconds while an
 * agent is working or waiting, so its dot changes without a reload.
 */
export function useAgentRoster(enabled = true): ManagedCloudAgent[] | null {
  const agents = useAgentRosterStore((state) => state.agents);
  const busy = useAgentRosterStore((state) =>
    (state.agents ?? []).some((agent) => agent.presence && BUSY_PRESENCES.has(agent.presence)),
  );
  const working = useAgentRosterStore((state) =>
    (state.agents ?? []).some((agent) => agent.presence === 'working'),
  );
  const forgotten = useAgentRosterStore((state) => state.loadedAt === 0 && !state.inFlight);
  const session = useRosterSession();

  useEffect(() => {
    if (enabled && forgotten && session === 'signed-in') refreshQuietly();
  }, [enabled, forgotten, session]);

  useEffect(() => {
    if (!enabled) return;
    if (stale()) refreshQuietly();
    const onFocus = () => {
      if (stale()) refreshQuietly();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && stale()) refreshQuietly();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    return useChatStore.subscribe((state, previous) => {
      if (state.conversations === previous.conversations) return;
      const kept = new Set(state.conversations.map((conversation) => conversation.id));
      const gone = new Set(
        previous.conversations.map((conversation) => conversation.id).filter((id) => !kept.has(id)),
      );
      if (gone.size > 0) useAgentRosterStore.getState().forgetThreads(gone);
    });
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !busy) return;
    return pollWhileWatched(() => refreshQuietly(), {
      intervalMs: ROSTER_BUSY_POLL_MS,
      selfAdvancing: working,
    });
  }, [busy, enabled, working]);

  return agents;
}

/** The agent whose home thread this conversation is, when the roster knows one. */
export function useAgentForThread(conversationId: string | null | undefined) {
  return useAgentRosterStore((state) =>
    conversationId
      ? ((state.agents ?? []).find((agent) => agent.threadConversationId === conversationId) ??
        null)
      : null,
  );
}

/**
 * Keeps an agent's status honest while its thread has a turn in flight in this
 * tab: Working as soon as the turn starts, and a fresh read once it ends, so
 * the header pill and the sidebar dot follow the turn without a reload.
 */
export function useAgentTurnPresence(agentId: string | null, turnActive: boolean): void {
  const wasActive = useRef(false);
  useEffect(() => {
    if (!agentId) {
      wasActive.current = false;
      return;
    }
    if (turnActive) {
      useAgentRosterStore.getState().markWorking(agentId);
    } else if (wasActive.current) {
      refreshQuietly();
    }
    wasActive.current = turnActive;
  }, [agentId, turnActive]);
}
