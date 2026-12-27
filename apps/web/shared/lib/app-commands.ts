'use client';

import { isSelfServePaidPlanTier, type SelfServePaidPlanTier } from '@agiworkforce/types';
import { accountIsCovered } from './account-cover';

/**
 * Commands one part of the app asks another to carry out.
 *
 * These open overlays the chat surface and the app shell own and render,
 * reachable from a native menu item or any other caller. Naming the events in
 * one place is what makes them a contract instead of matching strings.
 */
export const APP_COMMANDS = [
  'open-search',
  'toggle-sidebar',
  'open-shortcuts',
  'open-upgrade',
  'find',
  'find-next',
  'find-previous',
  'find-in-files',
  'toggle-changes',
  'toggle-files',
  'focus-follow-up',
  'new-project',
  'previous-chat',
  'next-chat',
  'previous-tab',
  'next-tab',
  'new-tab',
  'reopen-closed-tab',
  'focus-first-tab',
  'close-active-tab',
  'close-other-tabs',
  'close-tabs-to-the-right',
  'focus-second-tab',
  'focus-third-tab',
  'focus-fourth-tab',
  'focus-fifth-tab',
  'focus-sixth-tab',
  'focus-seventh-tab',
  'focus-eighth-tab',
  'new-temporary-chat',
  'open-feedback',
  'toggle-terminal',
  'toggle-side-chat',
  'stop-running-turns',
] as const;

export type AppCommand = (typeof APP_COMMANDS)[number];

function eventName(command: AppCommand): string {
  return `agi:${command}`;
}

export const UPGRADE_REASON_MAX_LENGTH = 300;

export interface UpgradeCommandDetail {
  reason?: string;
  targetTier?: SelfServePaidPlanTier;
}

/**
 * The detail crosses a window event, so a receiver trusts nothing in it: only a
 * non-empty string reason of bounded length and a known plan tier survive.
 */
export function upgradeCommandDetailFrom(detail: unknown): UpgradeCommandDetail | undefined {
  if (typeof detail !== 'object' || detail === null) return undefined;
  const { reason, targetTier } = detail as { reason?: unknown; targetTier?: unknown };
  const trimmed = typeof reason === 'string' ? reason.trim() : '';
  const validReason = trimmed.length > 0 && trimmed.length <= UPGRADE_REASON_MAX_LENGTH;
  const tier =
    typeof targetTier === 'string' && isSelfServePaidPlanTier(targetTier) ? targetTier : undefined;
  if (!validReason && tier === undefined) return undefined;
  return {
    ...(validReason ? { reason: trimmed } : {}),
    ...(tier !== undefined ? { targetTier: tier } : {}),
  };
}

export function upgradeDialogArgsFrom(
  detail: unknown,
): [targetTier: SelfServePaidPlanTier | null, context: { reason: string } | undefined] {
  const validated = upgradeCommandDetailFrom(detail);
  return [
    validated?.targetTier ?? null,
    validated?.reason === undefined ? undefined : { reason: validated.reason },
  ];
}

/**
 * Whether a mounted surface carried the command out. One given while the account is covered is
 * dropped, and counts as done so that nothing falls back to another way.
 */
export function emitAppCommand(command: AppCommand, detail?: UpgradeCommandDetail): boolean {
  if (typeof window === 'undefined') return false;
  if (accountIsCovered()) return true;
  const event =
    detail === undefined || Object.keys(detail).length === 0
      ? new Event(eventName(command), { cancelable: true })
      : new CustomEvent(eventName(command), { cancelable: true, detail });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

export function onAppCommand(command: AppCommand, handler: (detail?: unknown) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (event: Event) => {
    event.preventDefault();
    const detail = event instanceof CustomEvent ? (event.detail as unknown) : undefined;
    if (detail === undefined || detail === null) handler();
    else handler(detail);
  };
  window.addEventListener(eventName(command), listener);
  return () => window.removeEventListener(eventName(command), listener);
}

export const PLANS_PAGE_PATH = '/pricing';

/**
 * Opens the in-app plan dialog where a surface hosts one, and the plans page
 * where none does. In the desktop shell /pricing leaves for the system browser,
 * which may not be signed in.
 */
export function openUpgrade(navigate: (href: string) => void, detail?: UpgradeCommandDetail): void {
  if (!emitAppCommand('open-upgrade', detail)) navigate(PLANS_PAGE_PATH);
}
