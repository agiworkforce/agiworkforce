import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import {
  replayUndeliveredStripeEvents,
  requeueUnreportedEvents,
  type ReplayedEvent,
  type StripeEventReplaySummary,
} from '@/app/api/stripe-webhook/lib/replay-events';
import { deploymentEnvironment } from '@/lib/config/runtime-environment';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { clearIncident, notifyIncident } from '@/lib/server/incident/dispatch';
import { getStripeWebhookDb } from '@/lib/server/neon-db';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_EVENTS_PER_RUN = 500;
/** Leaves the last event room to finish, and the report room to go out, inside maxDuration. */
const RUN_BUDGET_MS = 220_000;
const MAX_REPORTED_EVENTS = 50;
const INCIDENT_KEY = 'stripe-events';

function eventLines(title: string, events: readonly ReplayedEvent[]): string[] {
  if (events.length === 0) return [];
  const listed = events.slice(0, MAX_REPORTED_EVENTS).map((event) => `${event.id} · ${event.type}`);
  const rest = events.length - listed.length;
  return ['', title, ...listed, ...(rest > 0 ? [`and ${rest} more`] : [])];
}

function buildReport(summary: StripeEventReplaySummary): { subject: string; text: string } {
  const environment = deploymentEnvironment();
  const open = summary.failed.length + summary.needsPerson.length;
  return {
    subject: `[AGI CRITICAL] ${environment} Stripe events not applied · ${open || summary.deferred}`,
    text: [
      `Environment: ${environment}`,
      `Missing events applied this run: ${summary.replayed}`,
      `Left for the next run by the limit of one run, or still being applied: ${summary.deferred}`,
      ...(summary.listingTruncated
        ? [
            'The oldest events were not seen: Stripe lists them for 30 days, and one run reads a',
            "limited number. Compare Stripe's older payments with the product by hand.",
          ]
        : []),
      '',
      'These events are not applied here, and Stripe does not send them again. A',
      'customer may have paid and still be without the plan or credits they bought.',
      ...eventLines('FAILED AGAIN, TRIED ON THE NEXT RUN', summary.failed),
      ...eventLines('REFUSED, A PERSON DECIDES (NOT TRIED AGAIN)', summary.needsPerson),
      '',
      'NEXT STEP',
      "select event_id, status, attempts, last_error, updated_at\n  from processed_stripe_events\n where status in ('failed', 'unprocessable')\n order by updated_at desc limit 50;",
    ].join('\n'),
  };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized Stripe event replay request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // After a restore the caller names the moment of the backup: docs/runbooks/database-backup-restore.md.
  const since = new URL(request.url).searchParams.get('since');
  const restoredTo = since ? new Date(since) : undefined;
  if (restoredTo && !(restoredTo.getTime() <= Date.now())) {
    return NextResponse.json({ error: 'since is not the time of a backup' }, { status: 400 });
  }

  const stripe = getStripeClientOrNull();
  if (!stripe) {
    logger.warn('STRIPE_SECRET_KEY is not set; undelivered Stripe events were not replayed');
    return NextResponse.json({ replayed: 0, reason: 'stripe_not_configured' });
  }

  const db = getStripeWebhookDb();
  let summary: StripeEventReplaySummary;
  try {
    summary = await replayUndeliveredStripeEvents({
      db,
      stripe,
      maxEvents: MAX_EVENTS_PER_RUN,
      deadlineMs: Date.now() + RUN_BUDGET_MS,
      ...(restoredTo ? { restoredTo } : {}),
    });
  } catch (error) {
    logger.error(
      {
        event: 'stripe_event_replay_failed',
        error: error instanceof Error ? error.message : String(error),
      },
      'Undelivered Stripe events could not be read',
    );
    const environment = deploymentEnvironment();
    await notifyIncident({
      key: INCIDENT_KEY,
      severity: 'critical',
      subject: `[AGI CRITICAL] ${environment} undelivered Stripe events could not be read`,
      text: [
        `Environment: ${environment}`,
        'The replay of undelivered Stripe events stopped before it applied anything.',
        'Payments whose events were lost stay unapplied until it runs.',
        '',
        'NEXT STEP',
        'Check that the Stripe key may read events and prices, and that the database answers.',
      ].join('\n'),
      publishStatus: false,
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }

  const counts = {
    outstanding: summary.outstanding,
    replayed: summary.replayed,
    failed: summary.failed.length,
    needsPerson: summary.needsPerson.length,
    deferred: summary.deferred,
    listingTruncated: summary.listingTruncated,
  };
  if (summary.replayed > 0) {
    logger.warn(
      { event: 'stripe_events_replayed', ...counts },
      'Stripe events that were missing here have been applied',
    );
  }

  const needsReport =
    summary.failed.length > 0 ||
    summary.needsPerson.length > 0 ||
    summary.deferred > 0 ||
    summary.listingTruncated;
  if (!needsReport) {
    await clearIncident(INCIDENT_KEY);
    return NextResponse.json({ ...counts, delivery: 'not_needed' });
  }

  const report = buildReport(summary);
  const dispatched = await notifyIncident({
    key: INCIDENT_KEY,
    severity: 'critical',
    ...report,
    publishStatus: false,
  });
  logger.error(
    { event: 'stripe_events_not_applied', ...counts, delivery: dispatched.delivery },
    'Missing Stripe events are still not applied',
  );
  if (dispatched.delivery !== 'delivered') {
    await requeueUnreportedEvents(db, summary.needsPerson);
  }
  return NextResponse.json(
    { ...counts, delivery: dispatched.delivery },
    { status: dispatched.delivery === 'delivered' ? 200 : 500 },
  );
}
