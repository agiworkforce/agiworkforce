/**
 * @file config.ts
 * @module lib/support/handoff/config
 *
 * Support email and polling configuration. Every value fails closed: an
 * unconfigured deployment reports email as unconfigured and never claims an
 * email was sent.
 *
 *   AGI_SUPPORT_FALLBACK_EMAIL     default `support@agiworkforce.com`
 *       Where support mail is addressed. Must be a monitored mailbox.
 *   AGI_SUPPORT_FROM_EMAIL         default `support@agiworkforce.com`
 *       Must be on a Resend-verified sending domain or every send is rejected.
 *   AGI_SUPPORT_HANDOFF_POLL_INTERVAL_MS default `3000`
 *       How often an open support conversation polls its thread.
 *   RESEND_API_KEY                 no default. Absent means
 *       `emailConfigured === false`, surfaced to the caller, never swallowed.
 *
 * Config is read per call rather than captured at module load so tests (and a
 * runtime env change on a warm lambda) observe the current environment.
 */

import 'server-only';

function readInt(key: string, fallback: number, min: number, max: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

const EMAIL_RE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u;

export function isValidEmail(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.length <= 254 && EMAIL_RE.test(trimmed);
}

function readEmail(key: string, fallback: string): string {
  const raw = process.env[key]?.trim();
  return isValidEmail(raw) ? raw : fallback;
}

/** Whether both support addresses were chosen for this deployment, not left to the default below. */
export function supportMailboxConfigured(): boolean {
  return ['AGI_SUPPORT_FROM_EMAIL', 'AGI_SUPPORT_FALLBACK_EMAIL'].every((key) =>
    isValidEmail(process.env[key]),
  );
}

export const DEFAULT_FALLBACK_EMAIL = 'support@agiworkforce.com';

export interface HandoffConfig {
  fallbackEmail: string;
  fromEmail: string;
  pollIntervalMs: number;
  resendApiKey: string | null;
  emailConfigured: boolean;
}

export function getHandoffConfig(): HandoffConfig {
  const resendApiKey = process.env['RESEND_API_KEY']?.trim() || null;
  const fromEmail = readEmail('AGI_SUPPORT_FROM_EMAIL', DEFAULT_FALLBACK_EMAIL);
  const fallbackEmail = readEmail('AGI_SUPPORT_FALLBACK_EMAIL', DEFAULT_FALLBACK_EMAIL);

  return {
    fallbackEmail,
    fromEmail,
    pollIntervalMs: readInt('AGI_SUPPORT_HANDOFF_POLL_INTERVAL_MS', 3000, 1000, 60_000),
    resendApiKey,
    emailConfigured:
      Boolean(resendApiKey) && isValidEmail(fromEmail) && isValidEmail(fallbackEmail),
  };
}
