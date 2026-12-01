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
const STORE_VERSION = 1;

const EFFORT_CYCLE: EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export interface ThinkingPreference {
  enabled: boolean;
  effort: EffortChoice;
}

interface ThinkingState {
  enabled: boolean;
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
        enabled: false,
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
        // chosen and is kept.
        migrate: (persisted, version) => {
          const state = (persisted ?? {}) as Partial<ThinkingState>;
          if (version < 1 && state.effort === UNVERSIONED_STORE_DEFAULT) state.effort = null;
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
