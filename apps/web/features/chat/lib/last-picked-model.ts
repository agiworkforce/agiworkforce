import {
  getDefaultAutoRoutingProfile,
  isAutoModeModelId,
  isRoutingProfileChoice,
  type RoutingProfileChoice,
} from '@agiworkforce/types';

/**
 * What the person last chose in the picker, kept apart from the model the
 * store holds now, which also follows the chat they have open. The store calls
 * `noteModelChoice` and `noteRoutingChoice` from its setters, so a choice made
 * on any page is recorded whether or not the chat page has mounted yet; writes
 * the app makes for itself run inside `selectWithoutPicking`.
 */
const MODEL_KEY = 'agi-last-picked-model';
const PROFILE_KEY = 'agi-last-picked-routing-profile';

let loaded = false;
let lastPickedModelId: string | null = null;
let lastPickedProfile: RoutingProfileChoice | null = null;
let applying = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === MODEL_KEY || event.key === PROFILE_KEY || event.key === null) loaded = false;
  });
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function load(): void {
  if (loaded) return;
  loaded = true;
  lastPickedModelId = read(MODEL_KEY);
  const profile = read(PROFILE_KEY);
  lastPickedProfile = isRoutingProfileChoice(profile) ? profile : null;
}

export interface LastPick {
  modelId: string;
  routingProfile: RoutingProfileChoice;
}

/** Returns whether the write counted as the person's choice (the app's own writes do not). */
export function noteModelChoice(modelId: string): boolean {
  if (applying > 0) return false;
  load();
  lastPickedModelId = modelId;
  write(MODEL_KEY, modelId);
  // Choosing Auto by its id is choosing plain Auto; a routing choice is made after it.
  if (isAutoModeModelId(modelId)) {
    lastPickedProfile = 'auto';
    write(PROFILE_KEY, 'auto');
  }
  return true;
}

export function noteRoutingChoice(profile: RoutingProfileChoice): void {
  if (applying > 0) return;
  load();
  lastPickedProfile = profile;
  write(PROFILE_KEY, profile);
  // Fast, Best and Economy are choices under Auto, so choosing one is choosing Auto.
  lastPickedModelId = getDefaultAutoRoutingProfile().id;
  write(MODEL_KEY, lastPickedModelId);
}

/**
 * Runs a store write that is the app's own doing (a chat's saved model, a
 * default, a correction) so it is not mistaken for a choice the person made.
 */
export function selectWithoutPicking(select: () => void): void {
  applying += 1;
  try {
    select();
  } finally {
    applying -= 1;
  }
}

/**
 * A choice made in the picker. Choosing Auto or Fast while Auto is already
 * selected changes no model id, so the store's setters never see it.
 */
export function recordPickedModel(modelId: string): void {
  noteModelChoice(modelId);
}

export function getLastPick(): LastPick | null {
  load();
  if (lastPickedModelId === null) return null;
  return { modelId: lastPickedModelId, routingProfile: lastPickedProfile ?? 'auto' };
}

export function getLastPickedModelId(): string | null {
  load();
  return lastPickedModelId;
}

export function resetLastPickedModelForTest(): void {
  loaded = false;
  lastPickedModelId = null;
  lastPickedProfile = null;
  applying = 0;
  try {
    window.localStorage.removeItem(MODEL_KEY);
    window.localStorage.removeItem(PROFILE_KEY);
  } catch {
    return;
  }
}
