import { create } from 'zustand';
import type { UpdateInstallFeedback } from './update-install';

interface ReadyUpdateState {
  /** Restarts into the update that is waiting. Null while none is. */
  restart: (() => void) | null;
  feedback: UpdateInstallFeedback | null;
  /** How many lists on the page have a row for it. */
  rows: number;
}

/** An update that waits for a restart, shown in the list where there is one. */
export const useReadyUpdate = create<ReadyUpdateState>()(() => ({
  restart: null,
  feedback: null,
  rows: 0,
}));
