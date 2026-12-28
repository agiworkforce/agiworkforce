import {
  MAX_SUPPORT_ACCESS_TTL_MS,
  SUPPORT_ACCESS_SCOPES_WITH_A_PAGE,
} from '@agiworkforce/cloud-contracts';

import { formatDateTime, formatDurationMs } from './operator-format';

const STATUS_WORDS: Readonly<Record<string, string>> = {
  pending: 'Waiting for approval',
  approved: 'Approved',
  denied: 'Denied',
  revoked: 'Revoked',
  expired: 'Ended',
};

const PAGE_WORDS: Readonly<Record<(typeof SUPPORT_ACCESS_SCOPES_WITH_A_PAGE)[number], string>> = {
  background_jobs: "why this workspace's background jobs failed, under Operations",
};

export const ACCESS_WINDOW_HOURS = MAX_SUPPORT_ACCESS_TTL_MS / 3_600_000;

/** `customer_consent` as a person says it. */
export function plainCode(code: string): string {
  return code.replaceAll('_', ' ');
}

interface AccessTimes {
  status: string;
  expires_at: string | null;
  revoked_at: string | null;
}

/** Over by this computer's clock, which can be wrong: a reason to ask the server, no answer. */
export function mayHaveEnded(access: AccessTimes, now: number): boolean {
  return (
    access.status === 'approved' &&
    access.expires_at !== null &&
    Date.parse(access.expires_at) <= now
  );
}

/** When an access ends or ended: its own end, or the moment it was taken back. */
export function accessEnd(access: AccessTimes): string | null {
  if (access.status === 'revoked' && access.revoked_at)
    return `on ${formatDateTime(access.revoked_at)}`;
  return access.expires_at ? `until ${formatDateTime(access.expires_at)}` : null;
}

export function supportAccessStatus(status: string): string {
  return STATUS_WORDS[status] ?? plainCode(status);
}

export function scopeList(scopes: readonly string[]): string {
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(scopes.map(plainCode));
}

/** What an access to these scopes opens in the console today, and what it does not. */
export function whatAccessOpens(scopes: readonly string[]): string {
  const opened = SUPPORT_ACCESS_SCOPES_WITH_A_PAGE.filter((scope) => scopes.includes(scope));
  const closed = scopes.filter((scope) => !(opened as readonly string[]).includes(scope));
  const sentences = opened.map((scope) => `It shows ${PAGE_WORDS[scope]}.`);
  if (closed.length > 0) {
    sentences.push(`No page of the console shows ${scopeList(closed)} yet.`);
  }
  return sentences.join(' ');
}

/** How long an access lasts when it is approved now, given what the request has left. */
export function accessLasts(leftMs: number, defaultMs: number): string {
  return leftMs < defaultMs
    ? `for the next ${formatDurationMs(Math.max(0, leftMs))}. Access ends ${ACCESS_WINDOW_HOURS} hours after it was asked for.`
    : 'for the next hour.';
}
