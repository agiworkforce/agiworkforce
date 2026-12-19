import { useSyncExternalStore } from 'react';
import { useModelStore } from '@shared/stores/model-store';

const STORAGE_KEY = 'agi-last-picked-model';
const PLACED_KEY = 'agi-model-placed-without-pick';

let lastPickedModelId: string | null = null;
let picked = false;
let displaced = false;
let hydrating = false;
let unsubscribe: (() => void) | null = null;
const listeners = new Set<() => void>();

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, modelId: string | null): void {
  try {
    if (modelId === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, modelId);
  } catch {
    return;
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

function recordPick(modelId: string): void {
  lastPickedModelId = modelId;
  picked = true;
  displaced = false;
  writeStored(STORAGE_KEY, modelId);
  writeStored(PLACED_KEY, null);
}

/**
 * The persisted model store holds whatever was last on screen. On a fresh page
 * load, a selection this module placed without a pick (an open chat's model, a
 * plan check) leaves the stored pick owed to the next new chat; any other
 * selection was picked where this tracker was not running and becomes the pick.
 */
export function trackLastPickedModel(): void {
  if (unsubscribe) return;
  const stored = readStored(STORAGE_KEY);
  const onScreen = useModelStore.getState().selectedModelId;
  if (stored !== null && stored !== onScreen && readStored(PLACED_KEY) !== onScreen) {
    recordPick(onScreen);
  } else {
    picked = stored !== null;
    lastPickedModelId = stored ?? onScreen;
    displaced = stored !== null && stored !== onScreen;
  }
  unsubscribe = useModelStore.subscribe((state, previous) => {
    if (hydrating || state.selectedModelId === previous.selectedModelId) return;
    recordPick(state.selectedModelId);
    notify();
  });
}

export function selectWithoutPicking(
  select: () => void,
  options: { displaces?: boolean } = {},
): void {
  trackLastPickedModel();
  hydrating = true;
  try {
    select();
  } finally {
    hydrating = false;
  }
  writeStored(PLACED_KEY, useModelStore.getState().selectedModelId);
  if (options.displaces !== false) {
    displaced = useModelStore.getState().selectedModelId !== lastPickedModelId;
  }
}

export function hasPickedModel(): boolean {
  return picked;
}

/** The pick a selection made for the person replaced, until they pick again or it is restored. */
export function displacedPick(): string | null {
  return displaced ? lastPickedModelId : null;
}

function subscribePick(listener: () => void): () => void {
  trackLastPickedModel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function pickedModelSnapshot(): string | null {
  return picked ? lastPickedModelId : null;
}

function noPickOnServer(): null {
  return null;
}

export function useLastPickedModelId(): string | null {
  return useSyncExternalStore(subscribePick, pickedModelSnapshot, noPickOnServer);
}

export function resetLastPickedModelForTest(): void {
  unsubscribe?.();
  unsubscribe = null;
  lastPickedModelId = null;
  picked = false;
  displaced = false;
  hydrating = false;
  writeStored(STORAGE_KEY, null);
  writeStored(PLACED_KEY, null);
}
