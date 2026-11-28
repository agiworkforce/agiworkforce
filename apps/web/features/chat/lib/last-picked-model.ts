import { useModelStore } from '@shared/stores/model-store';

const STORAGE_KEY = 'agi-last-picked-model';

let lastPickedModelId: string | null = null;
let picked = false;
let displaced = false;
let hydrating = false;
let unsubscribe: (() => void) | null = null;

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(modelId: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, modelId);
  } catch {
    return;
  }
}

export function trackLastPickedModel(): void {
  if (unsubscribe) return;
  const stored = readStored();
  picked = stored !== null;
  lastPickedModelId = stored ?? useModelStore.getState().selectedModelId;
  unsubscribe = useModelStore.subscribe((state, previous) => {
    if (hydrating || state.selectedModelId === previous.selectedModelId) return;
    lastPickedModelId = state.selectedModelId;
    picked = true;
    displaced = false;
    writeStored(state.selectedModelId);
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
  if (options.displaces !== false) {
    displaced = useModelStore.getState().selectedModelId !== lastPickedModelId;
  }
}

export function hasPickedModel(): boolean {
  return picked;
}

export function consumeDisplacedPick(): string | null {
  if (!displaced) return null;
  displaced = false;
  return lastPickedModelId;
}

export function resetLastPickedModelForTest(): void {
  unsubscribe?.();
  unsubscribe = null;
  lastPickedModelId = null;
  picked = false;
  displaced = false;
  hydrating = false;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}
