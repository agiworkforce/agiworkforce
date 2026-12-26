import { create } from 'zustand';
import type { CouncilConfig } from '@agiworkforce/cloud-contracts';

export const DEFAULT_COUNCIL_CHOICE = 'default';

/** The council the next message of one composer goes to. */
export interface ArmedCouncil {
  /** Which entry of the setup sheet it is, so the sheet opens on it again. */
  choice: string;
  /** What the person knows it by. Null for the Default Council. */
  name: string | null;
  /** Null for the Default Council, which the server sets up itself. */
  config: CouncilConfig | null;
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

const objectiveChars = new Map<string, number>();

/** How long the draft is, which the estimate depends on. Read when the setup sheet opens. */
export function noteCouncilDraftLength(draftKey: string, chars: number): void {
  objectiveChars.set(draftKey, chars);
}

export function councilDraftLength(draftKey: string): number {
  return objectiveChars.get(draftKey) ?? 0;
}

export function clearCouncilComposers(): void {
  objectiveChars.clear();
  useCouncilComposerStore.setState({ armed: {}, settingUp: null });
}
