import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import {
  isLiveVoice,
  isLiveVoiceReasoning,
  LIVE_DEFAULT_VOICE,
  LIVE_VOICE_REASONING,
  type LiveVoiceReasoning,
} from '@features/chat/lib/live-voices';
import type {
  LiveVoiceToolActivity,
  LiveVoiceToolOutcome,
} from '@features/chat/lib/live-voice-session';
import type { LiveVoicePendingApproval } from '@agiworkforce/cloud-contracts';
import {
  INITIAL_VOICE_SESSION_STATE,
  isVoiceSessionActive,
  voiceSessionReducer,
  VOICE_SESSION_EVENT,
  VOICE_SESSION_STATUS,
  type VoiceSessionEvent,
  type VoiceSessionState,
} from '@agiworkforce/unified-chat';

const STORE_NAME = 'agi-web-voice-session';
const STORE_VERSION = 1;

export const VOICE_LANGUAGE_AUTO = '';

export const VOICE_PACE_MIN = 0.5;
export const VOICE_PACE_MAX = 2;
export const VOICE_PACE_DEFAULT = 1;

export function clampVoicePace(pace: number): number {
  if (!Number.isFinite(pace)) return VOICE_PACE_DEFAULT;
  return Math.min(VOICE_PACE_MAX, Math.max(VOICE_PACE_MIN, Math.round(pace * 20) / 20));
}

interface VoiceSessionStoreState {
  session: VoiceSessionState;
  focusMode: boolean;
  dockOpen: boolean;
  settingsOpen: boolean;
  activityMessageId: string | null;
  reasoning: LiveVoiceReasoning;
  language: string;
  voice: string;
  pace: number;
  backendBusy: boolean;
  /** The model the running call delegates searches, tools and thinking to. */
  backendModel: string | null;
  /** The call is in standby: quiet, billed at the lower rate, waiting for speech. */
  standby: boolean;
  toolActivity: readonly LiveVoiceToolActivity[];
  toolApprovals: readonly LiveVoicePendingApproval[];
  toolOutcomes: readonly LiveVoiceToolOutcome[];
  paused: boolean;
  rejoinOffer: VoiceRejoinOffer | null;
  /** The error on screen is a usage limit, which retrying cannot clear. */
  usageLimited: boolean;
  /** The browser blocked the assistant's audio until the user taps. */
  playbackBlocked: boolean;
  /** A provider error during a running call, shown without ending it. */
  providerNotice: string | null;
}

export interface VoiceRejoinOffer {
  surface: string;
  voice: string | null;
  language: string | null;
  pace: number | null;
  startedAt: string;
}

interface VoiceSessionStoreActions {
  resetOnLogout: () => void;
  dispatch: (event: VoiceSessionEvent) => void;
  setVoice: (voice: string) => void;
  setBackendBusy: (backendBusy: boolean) => void;
  setBackendModel: (backendModel: string | null) => void;
  setStandby: (standby: boolean) => void;
  setToolActivity: (toolActivity: readonly LiveVoiceToolActivity[]) => void;
  setToolApprovals: (toolApprovals: readonly LiveVoicePendingApproval[]) => void;
  addToolOutcome: (outcome: LiveVoiceToolOutcome) => void;
  setPaused: (paused: boolean) => void;
  setRejoinOffer: (offer: VoiceRejoinOffer | null) => void;
  setUsageLimited: (usageLimited: boolean) => void;
  setPlaybackBlocked: (playbackBlocked: boolean) => void;
  setProviderNotice: (providerNotice: string | null) => void;
  toggleFocusMode: () => void;
  setDockOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setActivityMessageId: (messageId: string | null) => void;
  setReasoning: (reasoning: LiveVoiceReasoning) => void;
  setLanguage: (language: string) => void;
  setPace: (pace: number) => void;
}

const VOICE_TOOL_OUTCOME_LIMIT = 3;

const PANELS_CLOSED = {
  focusMode: false,
  dockOpen: false,
  settingsOpen: false,
  activityMessageId: null,
} as const;

export const useVoiceSessionStore = create<VoiceSessionStoreState & VoiceSessionStoreActions>()(
  persist(
    (set, get) => ({
      session: INITIAL_VOICE_SESSION_STATE,
      ...PANELS_CLOSED,
      reasoning: LIVE_VOICE_REASONING.instant,
      language: VOICE_LANGUAGE_AUTO,
      voice: LIVE_DEFAULT_VOICE,
      pace: VOICE_PACE_DEFAULT,
      backendBusy: false,
      backendModel: null,
      standby: false,
      toolActivity: [],
      toolApprovals: [],
      toolOutcomes: [],
      paused: false,
      rejoinOffer: null,
      usageLimited: false,
      playbackBlocked: false,
      providerNotice: null,

      resetOnLogout: () =>
        set({
          session: INITIAL_VOICE_SESSION_STATE,
          ...PANELS_CLOSED,
          reasoning: LIVE_VOICE_REASONING.instant,
          language: VOICE_LANGUAGE_AUTO,
          voice: LIVE_DEFAULT_VOICE,
          pace: VOICE_PACE_DEFAULT,
          backendBusy: false,
          backendModel: null,
          standby: false,
          toolActivity: [],
          toolApprovals: [],
          toolOutcomes: [],
          paused: false,
          rejoinOffer: null,
          usageLimited: false,
          playbackBlocked: false,
          providerNotice: null,
        }),

      dispatch: (event) => {
        const session = voiceSessionReducer(get().session, event);
        if (session === get().session) return;
        const usageLimited =
          session.status === VOICE_SESSION_STATUS.error ? get().usageLimited : false;
        set(
          isVoiceSessionActive(session.status)
            ? { session, usageLimited }
            : {
                session,
                usageLimited,
                playbackBlocked: false,
                providerNotice: null,
                backendBusy: false,
                backendModel: null,
                standby: false,
                toolActivity: [],
                toolApprovals: [],
                toolOutcomes: [],
                paused: false,
                rejoinOffer: null,
                ...PANELS_CLOSED,
              },
        );
      },
      setVoice: (voice) => set({ voice: isLiveVoice(voice) ? voice : LIVE_DEFAULT_VOICE }),
      setBackendBusy: (backendBusy) => set({ backendBusy }),
      setBackendModel: (backendModel) => set({ backendModel }),
      setStandby: (standby) => set({ standby }),
      setToolActivity: (toolActivity) => set({ toolActivity }),
      setToolApprovals: (toolApprovals) => set({ toolApprovals }),
      setPaused: (paused) => set({ paused }),
      setRejoinOffer: (rejoinOffer) => set({ rejoinOffer }),
      setUsageLimited: (usageLimited) => set({ usageLimited }),
      setPlaybackBlocked: (playbackBlocked) => set({ playbackBlocked }),
      setProviderNotice: (providerNotice) => set({ providerNotice }),
      addToolOutcome: (outcome) =>
        set((state) => ({
          toolOutcomes: [
            ...state.toolOutcomes.filter((existing) => existing.callId !== outcome.callId),
            outcome,
          ].slice(-VOICE_TOOL_OUTCOME_LIMIT),
        })),

      toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
      setDockOpen: (dockOpen) =>
        set(dockOpen ? { dockOpen, activityMessageId: null } : { dockOpen }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setActivityMessageId: (activityMessageId) =>
        set(activityMessageId ? { activityMessageId, dockOpen: false } : { activityMessageId }),
      setReasoning: (reasoning) =>
        set({
          reasoning: isLiveVoiceReasoning(reasoning) ? reasoning : LIVE_VOICE_REASONING.instant,
        }),
      setLanguage: (language) => set({ language }),
      setPace: (pace) => set({ pace: clampVoicePace(pace) }),
    }),
    {
      name: STORE_NAME,
      version: STORE_VERSION,
      partialize: (state) => ({
        reasoning: state.reasoning,
        language: state.language,
        voice: state.voice,
        pace: state.pace,
      }),
    },
  ),
);

export function useVoiceModeActive(): boolean {
  return useVoiceSessionStore((state) => isVoiceSessionActive(state.session.status));
}

export function enterVoiceSession(): void {
  useVoiceInputStore.getState().cancelListening();
  useVoiceSessionStore.getState().dispatch({ type: VOICE_SESSION_EVENT.enter });
}
