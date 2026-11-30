'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import type { AgentPresence, ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

import { agentsApi, type AgentsApi } from '../services/agents-client';

/** How long a roster read stays fresh before a new mount or focus reads it again. */
const ROSTER_FRESH_MS = 30_000;
/** How often the roster is re-read while one of the agents is doing something. */
const ROSTER_BUSY_POLL_MS = 10_000;

const BUSY_PRESENCES: ReadonlySet<AgentPresence> = new Set(['working', 'needs_input']);

interface AgentRosterState {
  agents: ManagedCloudAgent[] | null;
  error: unknown;
  loadedAt: number;
  inFlight: Promise<ManagedCloudAgent[]> | null;
  refresh: (api?: AgentsApi) => Promise<ManagedCloudAgent[]>;
  /** Puts one agent's new state in the roster at once, as after a create or a rename. */
  upsert: (agent: ManagedCloudAgent) => void;
  remove: (agentId: string) => void;
}

/**
 * The person's agents with their presence and thread, read once and shared by
 * the sidebar, the Agents home, the chat page and the task board, so the status
 * dot, the header pill and the roster never disagree and the list is fetched
 * once per screen rather than once per consumer.
 */
export const useAgentRosterStore = create<AgentRosterState>((set, get) => ({
  agents: null,
  error: null,
  loadedAt: 0,
  inFlight: null,
  refresh: (api = agentsApi) => {
    const running = get().inFlight;
    if (running) return running;
    const request = api
      .list()
      .then((agents) => {
        set({ agents, error: null, loadedAt: Date.now(), inFlight: null });
        return agents;
      })
      .catch((error: unknown) => {
        set({ error, loadedAt: Date.now(), inFlight: null });
        throw error;
      });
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
    if (!enabled || !busy) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshQuietly();
    }, ROSTER_BUSY_POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, enabled]);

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
