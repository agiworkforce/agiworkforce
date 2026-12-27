import {
  Notification,
  app,
  globalShortcut,
  powerMonitor,
  screen,
  type BrowserWindow,
} from 'electron';
import {
  COMPUTER_USE_STOP_SHORTCUT,
  NO_HOST_SHORTCUT,
  describeAccelerator,
  deviceStepCommand,
  type ComputerUsePauseCause,
  type ComputerUsePhase,
  type ComputerUseStatus,
  type PermissionScope,
} from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { getPreferences, saveSettingsDurably } from '../settingsStore';
import {
  ComputerUseRefused,
  computerUseHelperGone,
  computerUseSupport,
  forgetLastFrame,
  restoreClipboard,
  setClipboardAside,
  stopComputerUseHelper,
} from './computerUseService';
import { recordDesktopEvent } from './desktopTelemetryService';
import { createNativeNotification } from './nativeSurface';
import { getPermissionState, withdrawGrant } from './permissionManager';
import { listForAccessibility, systemPermissionStatus } from './systemPermissions';

const GLOBAL_SCOPE: PermissionScope = { kind: 'global' };
const INPUT_WATCH_INTERVAL_MS = 250;
const SYNTHETIC_INPUT_SETTLE_MS = 1_500;
const IDLE_CLOCK_RESOLUTION_MS = 1_000;
const CURSOR_TOLERANCE = 3;
const QUIET_RUN_LIMIT_MS = 2 * 60_000;
const HELD_STEP_LIMIT_MS = 10 * 60_000;
const APP_SWITCH_SETTLE_MS = 250;
const USER_LET_GO_MS = 3_000;

const OBSERVING_COMMANDS: ReadonlySet<string> = new Set(
  (['device_screenshot', 'device_zoom', 'device_wait'] as const).map(deviceStepCommand),
);

const STOPPED_MESSAGE =
  'The user stopped computer use. Do not try another screen step in this reply; tell them where you got to and what is left.';
const RESUMED_MESSAGE =
  'The user handed control back after using the computer themselves, so the screen may have changed and this step did not run. Take a fresh screenshot and carry on from what it shows.';
const CUT_OFF_MESSAGE =
  'The user took the screen while this step was running, so it was cut off and may be partly done. Take a fresh screenshot and carry on from what it shows.';
const CLOSING_MESSAGE = `The user chose to close or restart ${PRODUCT_NAMES.desktop}, so this step did not run. Do not try another screen step in this reply; tell them where you got to and what is left.`;
const FINISHED_MESSAGE = 'This reply ended while the user had the screen, so the step did not run.';
const DISABLED_MESSAGE = `Computer use is turned off in ${PRODUCT_NAMES.desktop} settings, so this step did not run. Tell the user they can turn it on under Settings, Desktop app.`;

function expiredMessage(begun: boolean): string {
  const step = begun ? 'this step was cut off and may be partly done' : 'this step did not run';
  return phase === 'paused'
    ? `The user has taken over the screen and has not handed it back, so ${step}. Tell them what you were about to do and ask them to hand control back.`
    : `${PRODUCT_NAMES.desktop} is waiting for the user to answer a question it asked them, or to finish a screenshot, so ${step}. Tell them what you were about to do and ask them to answer it.`;
}

type HeldOutcome = 'resume' | 'stopped' | 'finished' | 'expired';

export interface ComputerUseHooks {
  onChange: () => void;
  onNotificationClick: () => void;
  onResumeOwed: (driver: BrowserWindow | null) => void;
}

let hooks: ComputerUseHooks = {
  onChange: () => undefined,
  onNotificationClick: () => undefined,
  onResumeOwed: () => undefined,
};
let phase: ComputerUsePhase = 'idle';
let pausedBy: ComputerUsePauseCause | null = null;
let stopped = false;
let driver: BrowserWindow | null = null;
let stopShortcutHeld = false;
let quietTimer: ReturnType<typeof setTimeout> | null = null;
let inputWatch: ReturnType<typeof setInterval> | null = null;
let busy = 0;
/** Questions about the run that are open, and screenshots the person is taking. */
let openHolds = 0;
/** The person chose to close the app, which goes on until it is gone or that is given up. */
let closing = false;
let lastSyntheticInputAt = 0;
let inputWatchResumesAt = 0;
let cursorBaseline: Electron.Point | null = null;
let resumeOwed = false;
const held = new Set<(outcome: HeldOutcome) => void>();

export function configureComputerUse(next: ComputerUseHooks): void {
  hooks = next;
}

function stopKeyLabel(): string {
  return describeAccelerator(COMPUTER_USE_STOP_SHORTCUT, process.platform);
}

export function computerUseStatus(): ComputerUseStatus {
  const support = computerUseSupport();
  return {
    enabled: getPreferences().computerUseEnabled,
    available: support.supported,
    unavailableReason: support.supported ? null : support.reason,
    grant: getPermissionState('computer.use', GLOBAL_SCOPE),
    phase,
    pausedBy,
    stopShortcut:
      phase !== 'active' || stopShortcutHeld ? COMPUTER_USE_STOP_SHORTCUT : NO_HOST_SHORTCUT,
    system: {
      accessibility: systemPermissionStatus('accessibility'),
      screenRecording: systemPermissionStatus('screen-recording'),
    },
  };
}

export function computerUseEnabled(): boolean {
  return getPreferences().computerUseEnabled;
}

export function computerUsePhase(): ComputerUsePhase {
  return phase;
}

function announce(title: string, body: string): void {
  if (!Notification.isSupported()) return;
  const notification = createNativeNotification({ title, body });
  notification.on('click', () => hooks.onNotificationClick());
  notification.show();
}

function claimStopShortcut(): void {
  if (stopShortcutHeld || openHolds > 0) return;
  try {
    stopShortcutHeld = globalShortcut.register(COMPUTER_USE_STOP_SHORTCUT, () => {
      stopComputerUse();
    });
  } catch {
    stopShortcutHeld = false;
  }
}

function releaseStopShortcut(): void {
  if (!stopShortcutHeld) return;
  globalShortcut.unregister(COMPUTER_USE_STOP_SHORTCUT);
  stopShortcutHeld = false;
}

function stopWatchingInput(): void {
  if (inputWatch) clearInterval(inputWatch);
  inputWatch = null;
  cursorBaseline = null;
}

function watchForUserInput(): void {
  if (phase !== 'active' || busy > 0) return;
  const now = Date.now();
  const watchingSince = Math.max(
    lastSyntheticInputAt + SYNTHETIC_INPUT_SETTLE_MS,
    inputWatchResumesAt,
  );
  if (now < watchingSince) {
    cursorBaseline = null;
    return;
  }
  const cursor = screen.getCursorScreenPoint();
  if (!cursorBaseline) {
    cursorBaseline = cursor;
    return;
  }
  const moved =
    Math.abs(cursor.x - cursorBaseline.x) > CURSOR_TOLERANCE ||
    Math.abs(cursor.y - cursorBaseline.y) > CURSOR_TOLERANCE;
  const touched =
    now - watchingSince >= IDLE_CLOCK_RESOLUTION_MS && powerMonitor.getSystemIdleTime() === 0;
  if (moved || touched) pause('user-input');
}

function touchQuietTimer(): void {
  if (quietTimer) clearTimeout(quietTimer);
  quietTimer = setTimeout(() => {
    quietTimer = null;
    if (held.size > 0 || phase === 'paused' || openHolds > 0) touchQuietTimer();
    else endRun('finished');
  }, QUIET_RUN_LIMIT_MS);
  quietTimer.unref?.();
}

function settleHeld(outcome: HeldOutcome): void {
  for (const settle of [...held]) settle(outcome);
}

function holdUntilHandedBack(): Promise<HeldOutcome> {
  return new Promise((resolve) => {
    const settle = (outcome: HeldOutcome) => {
      clearTimeout(timer);
      held.delete(settle);
      resolve(outcome);
    };
    const timer = setTimeout(() => settle('expired'), HELD_STEP_LIMIT_MS);
    held.add(settle);
  });
}

function onDriverClosed(): void {
  driver = null;
  endRun('finished');
}

function beginRun(window: BrowserWindow | null): void {
  phase = 'active';
  pausedBy = null;
  driver = window && !window.isDestroyed() ? window : null;
  driver?.once('closed', onDriverClosed);
  lastSyntheticInputAt = Date.now();
  inputWatchResumesAt = lastSyntheticInputAt + USER_LET_GO_MS;
  cursorBaseline = null;
  claimStopShortcut();
  inputWatch = setInterval(watchForUserInput, INPUT_WATCH_INTERVAL_MS);
  inputWatch.unref?.();
  recordDesktopEvent({ domain: 'desktop_control', outcome: 'started' });
  announce(
    'AGI is using your computer',
    stopShortcutHeld
      ? `Press ${stopKeyLabel()} to stop it.`
      : `Stop it from the ${PRODUCT_NAMES.desktop} window or its File menu.`,
  );
  hooks.onChange();
}

function endRun(reason: 'finished' | 'stopped'): void {
  const wasRunning = phase !== 'idle';
  if (quietTimer) clearTimeout(quietTimer);
  quietTimer = null;
  releaseStopShortcut();
  stopWatchingInput();
  stopComputerUseHelper();
  settleHeld(reason);
  phase = 'idle';
  pausedBy = null;
  resumeOwed = false;
  stopped = reason === 'stopped';
  if (stopped) {
    touchQuietTimer();
  } else {
    driver?.removeListener('closed', onDriverClosed);
    driver = null;
  }
  if (wasRunning && reason === 'finished') {
    recordDesktopEvent({ domain: 'desktop_control', outcome: 'ok' });
    announce('AGI finished using your computer', 'Your screen is yours again.');
  }
  hooks.onChange();
}

function giveClipboardBack(): void {
  restoreClipboard().catch((error: unknown) => {
    console.warn('[computer-use] the clipboard could not be put back:', error);
  });
}

/**
 * Without the clipboard grant, the clipboard is set aside for as long as the
 * run is active, so no click on Paste or Copy in a menu reaches it; with the
 * grant, it is back in place. Checked on every step, so a grant given or
 * used up during the run takes effect at the next one.
 */
async function matchClipboardToGrant(): Promise<void> {
  if (getPermissionState('clipboard.read', GLOBAL_SCOPE) === 'granted') {
    await restoreClipboard();
    return;
  }
  await setClipboardAside();
}

function pause(cause: ComputerUsePauseCause): void {
  if (phase !== 'active') return;
  phase = 'paused';
  pausedBy = cause;
  giveClipboardBack();
  releaseStopShortcut();
  if (cause === 'user-input') {
    announce(
      'AGI paused',
      `You used the mouse or keyboard, so it stopped where it was. Hand back control in ${PRODUCT_NAMES.desktop} when you want it to carry on.`,
    );
  }
  hooks.onChange();
}

export function refuseScreenStepEarly(): void {
  if (!computerUseEnabled()) throw new ComputerUseRefused('permission', DISABLED_MESSAGE);
  if (stopped) {
    touchQuietTimer();
    throw new ComputerUseRefused('paused', STOPPED_MESSAGE);
  }
  if (closing) throw new ComputerUseRefused('paused', CLOSING_MESSAGE);
}

function screenIsWithUser(): boolean {
  return phase === 'paused' || openHolds > 0;
}

async function awaitHandBack(command: string, begun = false): Promise<void> {
  let outcome: HeldOutcome;
  do outcome = await holdUntilHandedBack();
  while (outcome === 'resume' && screenIsWithUser());
  touchQuietTimer();
  if (outcome === 'stopped') throw new ComputerUseRefused('paused', STOPPED_MESSAGE);
  if (outcome === 'finished') throw new ComputerUseRefused('paused', FINISHED_MESSAGE);
  if (outcome === 'expired') {
    resumeOwed = phase !== 'idle';
    throw new ComputerUseRefused('paused', expiredMessage(begun));
  }
  if (begun) throw new ComputerUseRefused('paused', CUT_OFF_MESSAGE);
  if (!OBSERVING_COMMANDS.has(command)) throw new ComputerUseRefused('paused', RESUMED_MESSAGE);
}

export async function enterScreenStep(
  window: BrowserWindow | null,
  command: string,
): Promise<void> {
  refuseScreenStepEarly();
  touchQuietTimer();
  if (screenIsWithUser()) await awaitHandBack(command);
  if (phase === 'idle') beginRun(window);
  await matchClipboardToGrant();
}

export async function confirmScreenStepStillWanted(
  command: string,
  { begun = false }: { begun?: boolean } = {},
): Promise<void> {
  if (stopped) throw new ComputerUseRefused('paused', STOPPED_MESSAGE);
  if (phase === 'idle') throw new ComputerUseRefused('paused', FINISHED_MESSAGE);
  if (screenIsWithUser()) await awaitHandBack(command, begun);
}

export async function withoutInputWatch<T>(
  action: () => Promise<T>,
  options: { releaseStopShortcut?: boolean } = {},
): Promise<T> {
  busy += 1;
  const released = options.releaseStopShortcut === true && stopShortcutHeld;
  if (released) releaseStopShortcut();
  try {
    return await action();
  } finally {
    busy -= 1;
    lastSyntheticInputAt = Date.now();
    cursorBaseline = null;
    if (released && phase === 'active') claimStopShortcut();
  }
}

/**
 * Keeps computer use off the screen while the person is in `activity`: a step under way
 * is cut off, the clipboard is theirs again before it begins, and no step runs
 * or starts a run until every hold is over. Escape and the mouse belong to it,
 * so they cannot stop or pause the run.
 */
async function holdScreen<T>(activity: () => Promise<T>): Promise<T> {
  openHolds += 1;
  try {
    return await withoutInputWatch(
      async () => {
        if (phase === 'active') stopComputerUseHelper();
        await computerUseHelperGone();
        return activity();
      },
      { releaseStopShortcut: true },
    );
  } finally {
    openHolds -= 1;
    if (openHolds === 0) {
      if (phase === 'active') resumeRun();
      else if (phase === 'idle') settleHeld('resume');
    }
  }
}

/** Brings a window to the front, and gives the way back to the app the person was in. */
function bringForward(window: BrowserWindow | null): () => Promise<void> {
  if (!window || window.isDestroyed() || window.isFocused()) return async () => undefined;
  if (window.isMinimized()) window.restore();
  window.show();
  app.focus({ steal: true });
  return async () => {
    if (process.platform !== 'darwin') return;
    app.hide();
    await new Promise((resolve) => setTimeout(resolve, APP_SWITCH_SETTLE_MS));
  };
}

/**
 * Asks the person whether to go on with something that ends the run, in a window
 * they can see. A yes that has to end the run does so inside `ask`, before a step
 * is let go. A step that waited to start a run gets the same answer.
 */
export async function holdScreenWhileAsking(
  window: BrowserWindow | null,
  ask: () => Promise<boolean>,
): Promise<boolean> {
  return holdScreen(async () => {
    if (!window) app.focus({ steal: true });
    const giveBack = bringForward(window);
    const confirmed = await ask();
    if (confirmed && phase === 'idle') settleHeld('stopped');
    if (!confirmed && phase === 'active') await giveBack();
    return confirmed;
  });
}

/** Gives the person the screen while they take a screenshot. A run that was going on stays paused. */
export async function lendScreen<T>(takeShot: () => Promise<T>): Promise<T> {
  const pausesRun = phase === 'active';
  if (pausesRun) takeOverComputerUse();
  try {
    return await holdScreen(takeShot);
  } finally {
    if (pausesRun && phase === 'paused') {
      announce(
        'AGI paused',
        `You took a screenshot, so it stopped where it was. Hand back control in ${PRODUCT_NAMES.desktop} when you want it to carry on.`,
      );
    }
  }
}

/** Refuses screen steps while the app closes. The result lets them run again when it does not. */
export function closeScreenToAgents(): () => void {
  closing = true;
  return () => {
    closing = false;
  };
}

export async function askUserDuringRun<T>(
  window: BrowserWindow | null,
  ask: () => Promise<T>,
): Promise<T> {
  const giveBack = bringForward(window);
  try {
    return await withoutInputWatch(ask, { releaseStopShortcut: true });
  } finally {
    await giveBack();
  }
}

export function stopComputerUse(): ComputerUseStatus {
  withdrawGrant('computer.use', GLOBAL_SCOPE);
  stopComputerUseHelper();
  recordDesktopEvent({ domain: 'desktop_control', outcome: 'refused', cause: 'cancelled' });
  if (phase !== 'idle' || held.size > 0) endRun('stopped');
  else hooks.onChange();
  return computerUseStatus();
}

export function takeOverComputerUse(): ComputerUseStatus {
  if (phase === 'active') {
    stopComputerUseHelper();
    pause('taken-over');
  } else if (phase === 'paused') {
    pausedBy = 'taken-over';
    hooks.onChange();
  }
  return computerUseStatus();
}

export function handBackComputerUse(): ComputerUseStatus {
  if (phase !== 'paused') return computerUseStatus();
  phase = 'active';
  pausedBy = null;
  resumeRun();
  return computerUseStatus();
}

/** The person had the screen, so what the last picture showed may be gone. */
function resumeRun(): void {
  const owed = resumeOwed && held.size === 0;
  resumeOwed = false;
  forgetLastFrame();
  lastSyntheticInputAt = Date.now();
  inputWatchResumesAt = lastSyntheticInputAt + USER_LET_GO_MS;
  cursorBaseline = null;
  claimStopShortcut();
  settleHeld('resume');
  touchQuietTimer();
  hooks.onChange();
  if (owed) hooks.onResumeOwed(driver);
}

export function finishComputerUse(window: BrowserWindow | null): ComputerUseStatus {
  if (driver && window && driver !== window) return computerUseStatus();
  if (phase === 'paused') return computerUseStatus();
  if (phase !== 'idle' || stopped || held.size > 0) endRun('finished');
  return computerUseStatus();
}

export function setComputerUseEnabled(enabled: boolean): ComputerUseStatus {
  // Turning it off stops the run first, so a switch that cannot be saved still ends what is going on.
  if (!enabled) stopComputerUse();
  saveSettingsDurably({ computerUseEnabled: enabled });
  if (enabled) listForAccessibility();
  hooks.onChange();
  return computerUseStatus();
}

export function shutDownComputerUse(): void {
  releaseStopShortcut();
  stopWatchingInput();
  stopComputerUseHelper();
}
