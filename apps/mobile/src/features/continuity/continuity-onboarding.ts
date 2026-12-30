import { create } from 'zustand';
import { storage } from '@/lib/mmkv';

const CONTINUITY_ONBOARDING_KEY_PREFIX = 'continuity-onboarding:v1:';

function storageKeyForOwner(ownerId: string): string {
  return `${CONTINUITY_ONBOARDING_KEY_PREFIX}${encodeURIComponent(ownerId)}`;
}

export function hasAcknowledgedContinuityOnboarding(ownerId: string): boolean {
  if (!ownerId) return false;
  return storage.getBoolean(storageKeyForOwner(ownerId)) === true;
}

export function acknowledgeContinuityOnboarding(ownerId: string): void {
  if (!ownerId) return;
  storage.set(storageKeyForOwner(ownerId), true);
}

interface ContinuityIntroRequest {
  requested: boolean;
  setRequested: (requested: boolean) => void;
}

/** True while someone has asked to see the introduction again. */
export const useContinuityIntroRequest = create<ContinuityIntroRequest>()((set) => ({
  requested: false,
  setRequested: (requested) => set({ requested }),
}));

export function openContinuityIntro(): void {
  useContinuityIntroRequest.getState().setRequested(true);
}
