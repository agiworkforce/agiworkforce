import 'server-only';

import { escapeHtml } from '@/lib/html-escape';
import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';
import { getHandoffConfig } from '@/lib/support/handoff/config';
import { sendSupportEmail } from '@/lib/support/handoff/resend-client';

/** A marker outlives any billing interval, so a yearly price does not raise its alert at every renewal. */
const ALERT_MARKER_TTL_SECONDS = 400 * 24 * 60 * 60;

export interface BillingFault {
  /** Names the fault, so it is raised once. */
  key: string;
  event: string;
  /** For the log, where the alert cannot be delivered. */
  summary: string;
  subject: string;
  lines: readonly string[];
  nextStep: string;
  detail: Record<string, string | null>;
}

async function claimAlert(key: string): Promise<boolean> {
  const store = getKeyValueStore();
  if (!store) return true;
  try {
    return await store.set(key, 'claimed', {
      onlyIfAbsent: true,
      ttlSeconds: ALERT_MARKER_TTL_SECONDS,
    });
  } catch (error) {
    logger.warn({ error, marker: key }, 'Billing alert marker unavailable; the alert may repeat');
    return true;
  }
}

async function releaseAlert(key: string): Promise<void> {
  try {
    await getKeyValueStore()?.delete(key);
  } catch (error) {
    logger.error({ error, marker: key }, 'Billing alert marker could not be released');
  }
}

/**
 * A billing fault a person must settle reaches the same mailbox as the other
 * billing incidents, once per fault. An alert that reaches no one gives its
 * marker back, and the next event that finds the fault raises it again. It never
 * throws: what the event writes must be written either way.
 */
export async function raiseBillingFault(fault: BillingFault): Promise<void> {
  const markerKey = `agi:billing:${fault.key}`;
  if (!(await claimAlert(markerKey))) return;

  logger.error({ event: fault.event, ...fault.detail }, fault.summary);
  try {
    const environment = process.env['VERCEL_ENV'] ?? process.env['NODE_ENV'] ?? 'unknown';
    const text = [
      `Environment: ${environment}`,
      ...fault.lines,
      '',
      'NEXT STEP',
      fault.nextStep,
    ].join('\n');
    const sent = await sendSupportEmail({
      to: getHandoffConfig().fallbackEmail,
      subject: `[AGI WARNING] ${environment} ${fault.subject}`,
      text,
      html: `<pre style="font-family:ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
      idempotencyKey: fault.key,
    });
    if (sent.delivered) return;
    logger.error(
      { event: `${fault.event}_alert_undeliverable`, ...fault.detail, reason: sent.reason },
      'A billing alert could not be delivered',
    );
  } catch (error) {
    logger.error({ error, event: fault.event, ...fault.detail }, 'A billing alert failed');
  }
  await releaseAlert(markerKey);
}
