import type { BrowserPaneBounds } from './browser-pane';
import type { HostPreferences } from './host-bridge';

/**
 * What the hosted page may ask about AGI Code: show it, hide it, open one of
 * its threads or its settings, or press one of the buttons of the screen the page draws while
 * it is not there. Every answer is an `AgiCodeState`, which says how the
 * program is doing and nothing about where it listens, how it is signed in, or
 * what the threads in it hold.
 */
export const AGI_CODE_COMMANDS = [
  'agi_code_show',
  'agi_code_hide',
  'agi_code_open_thread',
  'agi_code_open_settings',
  'agi_code_act',
] as const;

export type AgiCodeCommand = (typeof AGI_CODE_COMMANDS)[number];

/** `copy-details` puts them on the clipboard itself, so the page never holds them. */
export const AGI_CODE_ACTIONS = ['retry', 'copy-details', 'open-app'] as const;

export type AgiCodeAction = (typeof AGI_CODE_ACTIONS)[number];

export const AGI_CODE_STATUSES = [
  'stopped',
  'starting',
  'ready',
  'open-elsewhere',
  'failed',
] as const;

export type AgiCodeStatus = (typeof AGI_CODE_STATUSES)[number];

export const AGI_CODE_FAILURES = [
  'missing',
  'start-failed',
  'start-timeout',
  'stopped',
  'not-accepted',
] as const;

export type AgiCodeFailure = (typeof AGI_CODE_FAILURES)[number];

export interface AgiCodeState {
  /** Whether AGI Code covers the place the page gave it. Until then the page draws there. */
  visible: boolean;
  status: AgiCodeStatus;
  /** Why the status is `failed`, and null otherwise. */
  failure: AgiCodeFailure | null;
}

export const STOPPED_AGI_CODE: AgiCodeState = { visible: false, status: 'stopped', failure: null };

export type AgiCodeBounds = BrowserPaneBounds;

/** Smaller than this, a person could not read what a button in the view approves. */
export const AGI_CODE_MIN_SIZE = 320;

/** Moves the keyboard between the view and the page around it, as in browsers and editors. */
export const AGI_CODE_SWITCH_KEY = 'F6';

const THREAD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,199}$/;

export function isAgiCodeThreadId(value: unknown): value is string {
  return typeof value === 'string' && THREAD_ID_PATTERN.test(value);
}

export function isAgiCodeAction(value: unknown): value is AgiCodeAction {
  return AGI_CODE_ACTIONS.some((action) => action === value);
}

/**
 * Whether this app has AGI Code and whether the person turned it on. The
 * preference is the one answer to both: an app that does not carry AGI Code
 * leaves it out.
 */
export type AgiCodeSetting = 'absent' | 'off' | 'on';

export function agiCodeSetting(preferences: Pick<HostPreferences, 'agiCode'>): AgiCodeSetting {
  if (preferences.agiCode === undefined) return 'absent';
  return preferences.agiCode ? 'on' : 'off';
}
