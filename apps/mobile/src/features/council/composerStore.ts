import { create } from 'zustand';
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

/** The council the next message of one composer goes to. */
export interface ArmedCouncil extends CouncilChoice {
  /** The most the person was told it may use. Null when the configuration sets it, or none was stated. */
  limit: CouncilSpendLimit | null;
}

interface CouncilComposerState {
  armed: Record<string, ArmedCouncil>;
  /** The composer whose setup sheet is open. */
  settingUp: string | null;
  arm: (draftKey: string, council: ArmedCouncil) => void;
  disarm: (draftKey: string) => void;
  openSetup: (draftKey: string) => void;
  closeSetup: () => void;
}

/** Kept in memory only: Council is chosen for one message and is never on when the app opens. */
export const useCouncilComposerStore = create<CouncilComposerState>((set) => ({
  armed: {},
  settingUp: null,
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

export interface UnansweredStart {
  userMessageId: string;
  assistantMessageId: string;
  objective: string;
  config: CouncilConfig | null;
}

const unansweredStarts = new Map<string, UnansweredStart>();

/** The last start of a chat that got no answer. Sent again under its ids, it returns the council it may have begun. */
export function unansweredStart(conversationId: string): UnansweredStart | undefined {
  return unansweredStarts.get(conversationId);
}

export function rememberUnansweredStart(conversationId: string, start: UnansweredStart): void {
  unansweredStarts.set(conversationId, start);
}

export function forgetUnansweredStart(conversationId: string): void {
  unansweredStarts.delete(conversationId);
}

export function clearCouncilComposers(): void {
  drafts.clear();
  unansweredStarts.clear();
  useCouncilComposerStore.setState({ armed: {}, settingUp: null });
}
