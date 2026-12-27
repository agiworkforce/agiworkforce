import { Notification, globalShortcut } from 'electron';
import { getShortcuts, saveSettings, saveSettingsDurably } from './settingsStore';
import { createNativeNotification } from './runtime/nativeSurface';
import type { HostShortcutStatus } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  SHORTCUT_CHOICES,
  SHORTCUT_KEYS,
  SHORTCUT_LABELS,
  acceleratorIdentity,
  describeAccelerator,
  duplicateShortcutKeys,
  isShortcutOff,
  isUsableAccelerator,
  shortcutMayBeOff,
  type GarnishShortcuts,
  type ShortcutKey,
} from './garnishCore';

export interface GarnishShortcutHandlers {
  onQuickAsk: () => void;
  onNewChat: () => void;
  onScreenshot: () => void;
  onWindowShot: () => void;
  onVoice: () => void;
  onVoiceNewChat: () => void;
  onPasteLast: () => void;
  onStop: () => void;
}

export type ShortcutStatus = HostShortcutStatus;

export interface ShortcutRegistration {
  key: ShortcutKey;
  /** The chord in force, which for a shortcut that is never off can be another than the chosen one. */
  accelerator: string;
  /** The chosen chord another app holds, when `accelerator` is in force in its place. */
  insteadOf?: string;
  status: ShortcutStatus;
}

const TAKEN_NOTIFICATION_TITLE = 'Shortcut unavailable';
const DUPLICATE_STATUS_DETAIL = `is already assigned to another ${PRODUCT_NAMES.desktop} shortcut`;
const TAKEN_STATUS_DETAIL = 'is already in use by another app';
const MALFORMED_STATUS_DETAIL = 'is not a valid accelerator';
function menuFallbackDetail(platform: NodeJS.Platform): string {
  return `Use the ${PRODUCT_NAMES.desktop} ${platform === 'darwin' ? 'menu bar' : 'tray menu'} instead.`;
}

let warnedAboutConflict = false;
let registrations: ShortcutRegistration[] = [];
let registeredHandlers: GarnishShortcutHandlers | null = null;
/** For each shortcut that lost its chosen chord, what the person was last told is in force. */
const announcedInstead = new Map<ShortcutKey, string>();

export function shortcutStatusDetail(status: ShortcutStatus): string | null {
  if (status === 'duplicate') return DUPLICATE_STATUS_DETAIL;
  if (status === 'taken') return TAKEN_STATUS_DETAIL;
  if (status === 'malformed') return MALFORMED_STATUS_DETAIL;
  return null;
}

function warnOnce(accelerator: string, label: string, detail: string): void {
  console.warn(
    `[shortcuts] could not register the ${label} shortcut (${accelerator}), it ${detail}.`,
  );
  if (warnedAboutConflict) return;
  warnedAboutConflict = true;
  if (!Notification.isSupported()) return;
  createNativeNotification({
    title: TAKEN_NOTIFICATION_TITLE,
    body: `${accelerator} ${detail}. ${menuFallbackDetail(process.platform)}`,
  }).show();
}

function claim(accelerator: string, handler: () => void): boolean {
  try {
    return globalShortcut.register(accelerator, handler);
  } catch (error) {
    console.warn(`[shortcuts] accelerator rejected (${accelerator}):`, error);
    return false;
  }
}

/**
 * The chords to try for a shortcut, the chosen one first. One that is never
 * off goes on to the others offered for it, except those another shortcut of
 * this app is set to.
 */
function chordsToTry(key: ShortcutKey, shortcuts: GarnishShortcuts): string[] {
  const chosen = shortcuts[key];
  if (shortcutMayBeOff(key)) return [chosen];
  const spokenFor = new Set(
    SHORTCUT_KEYS.filter((other) => other !== key).map((other) =>
      acceleratorIdentity(shortcuts[other]),
    ),
  );
  return [
    chosen,
    ...SHORTCUT_CHOICES[key].filter(
      (chord) => chord !== chosen && !spokenFor.has(acceleratorIdentity(chord)),
    ),
  ];
}

function registerOne(
  key: ShortcutKey,
  shortcuts: GarnishShortcuts,
  handler: () => void,
): ShortcutRegistration {
  const accelerator = shortcuts[key];
  if (isShortcutOff(accelerator)) return { key, accelerator, status: 'off' };
  if (duplicateShortcutKeys(shortcuts).includes(key)) {
    return { key, accelerator, status: 'duplicate' };
  }
  const inForce = chordsToTry(key, shortcuts).find(
    (chord) => isUsableAccelerator(chord) && claim(chord, handler),
  );
  if (inForce === accelerator) return { key, accelerator, status: 'registered' };
  if (inForce !== undefined) {
    return { key, accelerator: inForce, insteadOf: accelerator, status: 'registered' };
  }
  return { key, accelerator, status: isUsableAccelerator(accelerator) ? 'taken' : 'malformed' };
}

function handlersByKey(handlers: GarnishShortcutHandlers): Record<ShortcutKey, () => void> {
  return {
    quickAskShortcut: handlers.onQuickAsk,
    newChatShortcut: handlers.onNewChat,
    screenshotShortcut: handlers.onScreenshot,
    windowShotShortcut: handlers.onWindowShot,
    voiceShortcut: handlers.onVoice,
    voiceNewChatShortcut: handlers.onVoiceNewChat,
    pasteLastShortcut: handlers.onPasteLast,
    stopShortcut: handlers.onStop,
  };
}

function claimAll(handlers: GarnishShortcutHandlers): void {
  const shortcuts = getShortcuts();
  const handlerFor = handlersByKey(handlers);
  registeredHandlers = handlers;
  registrations = SHORTCUT_KEYS.map((key) => registerOne(key, shortcuts, handlerFor[key]));
}

function releaseAll(): void {
  for (const registration of registrations) {
    if (registration.status === 'registered') globalShortcut.unregister(registration.accelerator);
  }
  registrations = [];
  registeredHandlers = null;
  warnedAboutConflict = false;
}

function notify(title: string, body: string): void {
  console.warn(`[shortcuts] ${title}. ${body}`);
  if (Notification.isSupported()) createNativeNotification({ title, body }).show();
}

/** Tells the person which chord a shortcut that is never off answers to, each time that changes. */
function announceAlwaysOn({ key, accelerator, status }: ShortcutRegistration): void {
  const label = SHORTCUT_LABELS[key];
  const chosen = getShortcuts()[key];
  const chord = (value: string): string => describeAccelerator(value, process.platform);
  const inForce = status === 'registered' ? accelerator : '';
  if (inForce === chosen) {
    if (announcedInstead.delete(key)) {
      notify(`${label} shortcut is back`, `${label} is ${chord(chosen)} again.`);
    }
    return;
  }
  if (announcedInstead.get(key) === inForce) return;
  announcedInstead.set(key, inForce);
  if (inForce === '') {
    notify(
      `${label} has no shortcut`,
      `${chord(chosen)} and the other shortcuts offered for it are in use by other apps. ${menuFallbackDetail(process.platform)}`,
    );
    return;
  }
  notify(
    `${label} shortcut changed`,
    `${chord(chosen)} ${TAKEN_STATUS_DETAIL}, so ${label} is ${chord(inForce)} until it is free.`,
  );
}

function announceConflicts(): void {
  for (const registration of registrations) {
    if (!shortcutMayBeOff(registration.key)) {
      announceAlwaysOn(registration);
      continue;
    }
    const detail = shortcutStatusDetail(registration.status);
    if (detail) warnOnce(registration.accelerator, SHORTCUT_LABELS[registration.key], detail);
  }
}

export function registerGarnishShortcuts(
  handlers: GarnishShortcutHandlers,
): ShortcutRegistration[] {
  claimAll(handlers);
  announceConflicts();
  return registrations;
}

export function shortcutRegistrations(): ShortcutRegistration[] {
  return registrations;
}

/** The chosen shortcuts, with the chord in force where another app holds the chosen one. */
export function shortcutsInForce(): GarnishShortcuts {
  const shortcuts = { ...getShortcuts() };
  for (const { key, accelerator, insteadOf } of registrations) {
    if (insteadOf !== undefined && insteadOf === shortcuts[key]) shortcuts[key] = accelerator;
  }
  return shortcuts;
}

export function unregisterGarnishShortcuts(): void {
  releaseAll();
  announcedInstead.clear();
}

/**
 * Asks again for each chosen chord another app held. Nothing tells this app
 * when a chord is let go, so the callers are the moments a person comes back:
 * waking, unlocking, and a window of this app gaining focus. Answers whether
 * anything changed; a chord still held is not announced again.
 */
export function retryTakenShortcuts(): boolean {
  if (registeredHandlers === null) return false;
  const shortcuts = getShortcuts();
  const handlerFor = handlersByKey(registeredHandlers);
  let changed = false;
  registrations = registrations.map((held) => {
    const { key } = held;
    if (held.insteadOf !== undefined) {
      if (!claim(held.insteadOf, handlerFor[key])) return held;
      globalShortcut.unregister(held.accelerator);
      changed = true;
      return { key, accelerator: held.insteadOf, status: 'registered' };
    }
    if (held.status !== 'taken') return held;
    const next = registerOne(key, shortcuts, handlerFor[key]);
    if (next.status === 'taken') return held;
    changed = true;
    return next;
  });
  if (changed) announceConflicts();
  return changed;
}

function chordHeldBy(key: ShortcutKey): string | null {
  const held = registrations.find((registration) => registration.key === key);
  return held?.status === 'registered' ? held.accelerator : null;
}

function lostShortcutMessage(key: ShortcutKey, kept: boolean): string {
  const now = chordHeldBy(key);
  const instead =
    now === null ? '' : `, so it is ${describeAccelerator(now, process.platform)} now`;
  const outcome = kept
    ? 'The shortcut it had is kept.'
    : `The shortcut it had could not be restored either${instead}.`;
  return `${SHORTCUT_LABELS[key]} could not take that shortcut: it ${TAKEN_STATUS_DETAIL}. ${outcome} Choose another one.`;
}

/**
 * A shortcut that is never off has to end a change on the chord asked for. A
 * chord another app holds is saved like any other and reports `taken`, which
 * for Stop Agents would leave another chord, or none at all. Answers with what
 * to tell the person when the change did not take, after putting the old
 * chords back.
 */
export function changeGarnishShortcuts(
  patch: Partial<GarnishShortcuts>,
  handlers: GarnishShortcutHandlers,
): string | null {
  const previous = getShortcuts();
  const held = new Map(SHORTCUT_KEYS.map((key) => [key, chordHeldBy(key)]));
  try {
    saveSettingsDurably(patch);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  releaseAll();
  claimAll(handlers);
  const lost = SHORTCUT_KEYS.find(
    (key) =>
      !shortcutMayBeOff(key) &&
      (patch[key] === undefined
        ? held.get(key) !== null && chordHeldBy(key) === null
        : chordHeldBy(key) !== patch[key]),
  );
  if (lost === undefined) {
    for (const key of SHORTCUT_KEYS) if (patch[key] !== undefined) announcedInstead.delete(key);
    announceConflicts();
    return null;
  }

  saveSettings(previous);
  releaseAll();
  claimAll(handlers);
  announceConflicts();
  const now = chordHeldBy(lost);
  return lostShortcutMessage(lost, now !== null && now === (held.get(lost) ?? previous[lost]));
}
