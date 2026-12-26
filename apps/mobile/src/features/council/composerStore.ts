import { create } from 'zustand';
import type { CouncilTextSize } from '@agiworkforce/client-runtime';
import type { CouncilConfig, CouncilSpendLimit } from '@agiworkforce/cloud-contracts';

export const DEFAULT_COUNCIL_CHOICE = 'default';

export interface CouncilChoice {
  /** Which entry of the setup sheet it is, so the sheet opens on it again. */
  choice: string;
  /** What the person knows it by. Null for the Default Council. */
  name: string | null;
  /** Null for the Default Council, which the server sets up itself. */
  config: CouncilConfig | null;
}

/** What an estimate counted: how much text, and the chat as it was then. */
export interface CouncilCounted extends CouncilTextSize {
  chat: string;
}

/** The council the next message of one composer goes to. */
export interface ArmedCouncil extends CouncilChoice {
  /** The most the person was told it may use. Null when the configuration sets it, or none was stated. */
  limit: CouncilSpendLimit | null;
  /** What the estimate behind that limit counted. */
  counted: CouncilCounted;
}

/** A start that got no answer. Sent again under its ids, it returns the council it may have begun. */
export interface UnansweredStart {
  userMessageId: string;
  assistantMessageId: string;
  objective: string;
  council: ArmedCouncil;
}

interface CouncilComposerState {
  armed: Record<string, ArmedCouncil>;
  /** The composer whose setup sheet is open. */
  settingUp: string | null;
  /** The last unanswered start of each chat, until its council reaches the chat or it is refused. */
  unanswered: Record<string, UnansweredStart>;
  arm: (draftKey: string, council: ArmedCouncil) => void;
  disarm: (draftKey: string) => void;
  openSetup: (draftKey: string) => void;
  closeSetup: () => void;
}

/** Kept in memory only: Council is chosen for one message and is never on when the app opens. */
export const useCouncilComposerStore = create<CouncilComposerState>((set) => ({
  armed: {},
  settingUp: null,
  unanswered: {},
  arm: (draftKey, council) =>
    set((state) => ({ armed: { ...state.armed, [draftKey]: council }, settingUp: null })),
  disarm: (draftKey) =>
    set((state) => {
      if (!state.armed[draftKey]) return state;
      const { [draftKey]: _removed, ...armed } = state.armed;
      return { armed };
    }),
  openSetup: (draftKey) => set({ settingUp: draftKey }),
  closeSetup: () => set({ settingUp: null }),
}));

const drafts = new Map<string, string>();

/** What is written so far, whose size the estimate depends on. Read when the setup sheet opens. */
export function noteCouncilDraft(draftKey: string, text: string): void {
  drafts.set(draftKey, text);
}

export function councilDraft(draftKey: string): string {
  return drafts.get(draftKey) ?? '';
}

export function rememberUnansweredStart(conversationId: string, start: UnansweredStart): void {
  useCouncilComposerStore.setState((state) => ({
    unanswered: { ...state.unanswered, [conversationId]: start },
  }));
}

export function forgetUnansweredStart(conversationId: string): void {
  useCouncilComposerStore.setState((state) => {
    if (!state.unanswered[conversationId]) return state;
    const { [conversationId]: _answered, ...unanswered } = state.unanswered;
    return { unanswered };
  });
}

export function clearCouncilComposers(): void {
  drafts.clear();
  useCouncilComposerStore.setState({ armed: {}, settingUp: null, unanswered: {} });
}
