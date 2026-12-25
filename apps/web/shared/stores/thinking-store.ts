import { create } from 'zustand';
import { devtools, persist, createJSONStorage } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type { Effort } from '@agiworkforce/types';

export type EffortLevel = Effort;

/**
 * No pick yet: each model starts on its own chat default from the catalog
 * (`chatDefaultEffort`), so one global literal never overrides the per-model
 * default. A person's pick replaces it and wins from then on.
 */
export type EffortChoice = EffortLevel | null;

/** The effort the store held before it could hold "no pick" (version 0). */
const UNVERSIONED_STORE_DEFAULT: EffortLevel = 'medium';
const STORE_VERSION = 2;

const EFFORT_CYCLE: EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/**
 * `enabled: null` is a switch nobody touched: each model starts where its catalog row says
 * (`resolveRequestedThinking`), and a person's pick replaces it.
 */
export interface ThinkingPreference {
  enabled: boolean | null;
  effort: EffortChoice;
}

interface ThinkingState {
  enabled: boolean | null;
  effort: EffortChoice;
  fast: boolean;
  byConversation: Record<string, ThinkingPreference>;
  choiceTimeByConversation: Record<string, number>;
}

interface ThinkingActions {
  setEnabled: (enabled: boolean) => void;
  toggle: () => void;
  setEffort: (level: EffortLevel) => void;
  cycleEffort: () => void;
  setFast: (fast: boolean) => void;
  setConversationEnabled: (conversationId: string, enabled: boolean) => void;
  setConversationEffort: (conversationId: string, effort: EffortLevel) => void;
  clearConversationPreference: (conversationId: string) => void;
  adoptConversationPreference: (fromId: string, toId: string) => void;
  restoreConversationPreference: (
    conversationId: string,
    saved: ThinkingPreference,
    savedAt: number,
  ) => void;
}

export type ThinkingStore = ThinkingState & ThinkingActions;

export const useThinkingStore = create<ThinkingStore>()(
  devtools(
    persist(
      immer<ThinkingStore>((set) => ({
        enabled: null,
        effort: null,
        fast: false,
        byConversation: {},
        choiceTimeByConversation: {},

        setConversationEnabled: (conversationId, enabled) =>
          set((state) => {
            const current = state.byConversation[conversationId] ?? state;
            state.byConversation[conversationId] = {
              enabled,
              effort: enabled && current.effort === 'none' ? null : current.effort,
            };
            state.choiceTimeByConversation[conversationId] = Date.now();
          }),

        setConversationEffort: (conversationId, effort) =>
          set((state) => {
            state.byConversation[conversationId] = { enabled: effort !== 'none', effort };
            state.choiceTimeByConversation[conversationId] = Date.now();
          }),

        clearConversationPreference: (conversationId) =>
          set((state) => {
            delete state.byConversation[conversationId];
            delete state.choiceTimeByConversation[conversationId];
          }),

        adoptConversationPreference: (fromId, toId) =>
          set((state) => {
            if (fromId === toId) return;
            const preference = state.byConversation[fromId];
            if (preference && !state.byConversation[toId]) {
              state.byConversation[toId] = preference;
              const choiceTime = state.choiceTimeByConversation[fromId];
              if (choiceTime !== undefined) state.choiceTimeByConversation[toId] = choiceTime;
            }
            delete state.byConversation[fromId];
            delete state.choiceTimeByConversation[fromId];
          }),

        restoreConversationPreference: (conversationId, saved, savedAt) =>
          set((state) => {
            const chosenAt = state.choiceTimeByConversation[conversationId] ?? 0;
            if (state.byConversation[conversationId] && chosenAt > savedAt) return;
            state.byConversation[conversationId] = saved;
            state.choiceTimeByConversation[conversationId] = savedAt;
          }),

        setFast: (fast) =>
          set((state) => {
            state.fast = fast;
          }),

        setEnabled: (enabled) =>
          set((state) => {
            state.enabled = enabled;
            if (enabled && state.effort === 'none') state.effort = null;
          }),

        toggle: () =>
          set((state) => {
            if (!state.enabled) {
              state.enabled = true;
              state.effort = 'low';
            } else {
              state.enabled = false;
            }
          }),

        setEffort: (level) =>
          set((state) => {
            state.effort = level;
            state.enabled = level !== 'none';
          }),

        cycleEffort: () =>
          set((state) => {
            if (!state.enabled) {
              state.enabled = true;
              state.effort = 'low';
              return;
            }
            const currentIndex = state.effort === null ? -1 : EFFORT_CYCLE.indexOf(state.effort);
            const nextIndex = currentIndex + 1;
            if (nextIndex >= EFFORT_CYCLE.length) {
              state.enabled = false;
            } else {
              state.effort = EFFORT_CYCLE[nextIndex]!;
            }
          }),
      })),
      {
        name: 'agi-thinking-store',
        version: STORE_VERSION,
        // Version 0 always held an effort, so its shipped default cannot be
        // told from a pick; it becomes "no pick". Any other stored stop was
        // chosen and is kept. Before version 2 an untouched switch was stored as
        // off, and off did nothing on the models that start on, so a stored off
        // becomes "no pick" unless the person had turned thinking on for all
        // chats and off in one.
        migrate: (persisted, version) => {
          const state = (persisted ?? {}) as Partial<ThinkingState>;
          if (version < 1 && state.effort === UNVERSIONED_STORE_DEFAULT) state.effort = null;
          if (version < 2 && !state.enabled) {
            state.enabled = null;
            state.byConversation = Object.fromEntries(
              Object.entries(state.byConversation ?? {}).map(([id, preference]) => [
                id,
                preference.enabled ? preference : { ...preference, enabled: null },
              ]),
            );
          }
          return state as ThinkingState;
        },
        storage: createJSONStorage(() => {
          if (typeof window === 'undefined') {
            return {
              getItem: () => null,
              setItem: () => undefined,
              removeItem: () => undefined,
            };
          }
          return localStorage;
        }),
      },
    ),
    { name: 'ThinkingStore', enabled: process.env.NODE_ENV !== 'production' },
  ),
);
