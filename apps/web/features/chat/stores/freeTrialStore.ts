'use client';

import { create } from 'zustand';
import {
  FREE_ACCOUNT_CAP_REFUSAL_REASON,
  classifyManagedQuotaErrorCode,
} from '@agiworkforce/types';

interface FreeTrialState {
  limitReached: boolean;
  markLimitReached: () => void;
  clearLimitReached: () => void;
  reset: () => void;
}

export function isFreeTrialErrorCode(code: string | undefined): boolean {
  return classifyManagedQuotaErrorCode(code)?.kind === 'free_trial';
}

/**
 * Whether a refusal says that the account used up its own Free allowance. A Free program stop, such
 * as the daily limit everyone shares, comes with the same code and a reason of its own; an older
 * server sends no reason.
 */
export function isOwnFreeLimit(refusal: {
  code?: string | undefined;
  reason?: string | undefined;
}): boolean {
  return (
    refusal.code === 'free_trial_token_budget_reached' &&
    (refusal.reason === undefined || refusal.reason === FREE_ACCOUNT_CAP_REFUSAL_REASON)
  );
}

export const useFreeTrialStore = create<FreeTrialState>()((set) => ({
  limitReached: false,
  markLimitReached: () => set({ limitReached: true }),
  clearLimitReached: () => set({ limitReached: false }),
  reset: () => set({ limitReached: false }),
}));
