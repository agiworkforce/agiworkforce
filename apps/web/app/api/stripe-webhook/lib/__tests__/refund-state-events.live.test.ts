import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

import type { Stripe } from '@/lib/stripe-types';

type LoggerModule = typeof import('@/lib/logger');
type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');

/**
 * refund.* webhooks against a real database, inside one transaction like the
 * webhook route runs them: a refund that finishes late is recorded once and
 * posted once to the conversation the request came from, a late 'pending' never
 * undoes a final state, and a refund that fails after it succeeded reopens the
 * request and the refund review. Rolled back. Opt in with
 * AGI_TEST_LIVE_SUPPORT_TOOLS=1 and a loopback AGI_LIVE_DATABASE_URL.
 */

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const live =
  process.env['AGI_TEST_LIVE_SUPPORT_TOOLS'] === '1' &&
  (() => {
    try {
      return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(liveDatabaseUrl).hostname);
    } catch {
      return false;
    }
  })();

const scope = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));
type NeonDbModule = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => scope.db,
}));

/** What Stripe holds now for a refund id; by default the event's own copy. */
const stripeNow = vi.hoisted(() => ({ override: new Map<string, string>() }));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  retrieveStripeRefund: vi.fn(async () => null),
}));

const { handleRefundStateChanged } = await import('../refund-events');
const provider = await import('@/lib/server/payments/stripe-provider');

/** Deliver a refund event whose copy Stripe agrees with, unless the test overrides it. */
async function deliver(tx: DatabaseAdapter, event: Stripe.Refund): Promise<void> {
  vi.mocked(provider.retrieveStripeRefund).mockResolvedValueOnce({
    refund: {
      reference: event.id,
      status: stripeNow.override.get(event.id) ?? event.status ?? null,
      amount: { currency: 'usd', minorUnits: event.amount },
    },
    chargeReference: event.charge as string,
    failureReason: event.failure_reason ?? null,
    requestId: event.metadata?.['refund_request_id'] ?? null,
    metadata: { ...(event.metadata ?? {}) },
  } as never);
  await handleRefundStateChanged(tx, event);
}

class RollBack extends Error {}
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
scope.db = database;
afterAll(async () => {
  await database?.dispose();
});

async function inRolledBackTransaction(run: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  try {
    await database!.transaction(async (tx) => {
      await run(tx);
      throw new RollBack();
    });
  } catch (error) {
    if (!(error instanceof RollBack)) throw error;
  }
}

async function seedRequest(
  tx: DatabaseAdapter,
  state: { status: 'pending' | 'refunded'; refundId: string },
) {
  const userId = `user_refundevent_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await tx.execute('insert into public.profiles (id) values ($1)', [userId]);
  const [conversation] = await tx.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status)
     values ($1, $2, $2, 'web-app', 'active') returning id`,
    [`SUP-${randomUUID().slice(0, 8)}`, userId],
  );
  const chargeId = `ch_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const refunded = state.status === 'refunded';
  const [request] = await tx.query<{ id: string }>(
    `insert into public.billing_refund_requests
       (user_id, charge_id, charge_kind, charge_amount_cents, charge_currency, charge_created_at,
        reason, assessment, assessed_refund_cents, status, refund_amount_cents, stripe_refund_id,
        decided_by, decided_at, requested_via, support_session_id, provider_refund_id,
        provider_refund_status)
     values ($1, $2, 'top_up', 1500, 'usd', now(), 'accidental_purchase', 'unused_within_policy',
             1500, $3, $4, $5, $6, $7, 'support_assistant', $8, $9, $10)
     returning id`,
    [
      userId,
      chargeId,
      state.status,
      refunded ? 1500 : null,
      refunded ? state.refundId : null,
      refunded ? 'automatic' : null,
      refunded ? new Date().toISOString() : null,
      conversation!.id,
      state.refundId,
      refunded ? 'succeeded' : 'pending',
    ],
  );
  return { userId, chargeId, conversationId: conversation!.id, requestId: request!.id };
}

function refund(
  seeded: { chargeId: string; requestId: string },
  id: string,
  status: string,
): Stripe.Refund {
  return {
    id,
    object: 'refund',
    amount: 1500,
    currency: 'usd',
    charge: seeded.chargeId,
    status,
    failure_reason: status === 'failed' ? 'expired_or_canceled_card' : null,
    metadata: { refund_request_id: seeded.requestId },
  } as unknown as Stripe.Refund;
}

async function stateOf(tx: DatabaseAdapter, seeded: { requestId: string; conversationId: string }) {
  const [request] = await tx.query<{
    status: string;
    provider_refund_status: string | null;
    stripe_refund_id: string | null;
    support_ticket_id: string | null;
  }>(
    `select status, provider_refund_status, stripe_refund_id, support_ticket_id
       from public.billing_refund_requests where id = $1`,
    [seeded.requestId],
  );
  const events = await tx.query<{ state: string }>(
    `select payload->>'state' as state from public.support_handoff_messages
      where session_id = $1 and event_type = 'refund_update' order by seq`,
    [seeded.conversationId],
  );
  return { request: request!, events: events.map((event) => event.state) };
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT_TOOLS=1 and AGI_LIVE_DATABASE_URL at a loopback Postgres holding the migration chain through 0482; every write runs in a transaction that is rolled back.
describe.skipIf(!live)('refund webhooks reconcile refund requests (live database)', () => {
  it('records a late success once and posts it once, however often it is delivered', async () => {
    await inRolledBackTransaction(async (tx) => {
      const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const seeded = await seedRequest(tx, { status: 'pending', refundId });
      await deliver(tx, refund(seeded, refundId, 'succeeded'));
      await deliver(tx, refund(seeded, refundId, 'succeeded'));
      const { request, events } = await stateOf(tx, seeded);
      expect(request).toMatchObject({
        status: 'refunded',
        provider_refund_status: 'succeeded',
        stripe_refund_id: refundId,
      });
      expect(events).toEqual(['refunded']);
      const notifications = await tx.query<{ dedupe_key: string }>(
        'select dedupe_key from public.support_notifications where session_id = $1',
        [seeded.conversationId],
      );
      expect(notifications.map((row) => row.dedupe_key)).toEqual([
        `refund_update:${seeded.requestId}:refunded`,
      ]);
    });
  });

  it('keeps a final state when a pending report arrives late', async () => {
    await inRolledBackTransaction(async (tx) => {
      const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const seeded = await seedRequest(tx, { status: 'pending', refundId });
      await deliver(tx, refund(seeded, refundId, 'succeeded'));
      await deliver(tx, refund(seeded, refundId, 'pending'));
      const { request } = await stateOf(tx, seeded);
      expect(request).toMatchObject({ status: 'refunded', provider_refund_status: 'succeeded' });
    });
  });

  it('reopens a refund that failed after it succeeded and opens the refund review', async () => {
    await inRolledBackTransaction(async (tx) => {
      const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const seeded = await seedRequest(tx, { status: 'refunded', refundId });
      await deliver(tx, refund(seeded, refundId, 'failed'));
      const { request, events } = await stateOf(tx, seeded);
      expect(request).toMatchObject({
        status: 'pending',
        provider_refund_status: 'failed',
        stripe_refund_id: null,
      });
      expect(request.support_ticket_id).not.toBeNull();
      expect(events).toEqual(['failed']);
      const [ticket] = await tx.query<{ escalation_reason: string; category: string }>(
        'select escalation_reason, category from public.support_tickets where id = $1',
        [request.support_ticket_id],
      );
      expect(ticket).toEqual({ escalation_reason: 'refund_review', category: 'refund' });
    });
  });

  it('never records a failed refund as refunded when a stale success arrives after it', async () => {
    await inRolledBackTransaction(async (tx) => {
      const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const seeded = await seedRequest(tx, { status: 'pending', refundId });
      await deliver(tx, refund(seeded, refundId, 'failed'));
      await deliver(tx, refund(seeded, refundId, 'succeeded'));
      const { request, events } = await stateOf(tx, seeded);
      expect(request).toMatchObject({ status: 'pending', provider_refund_status: 'failed' });
      expect(events).not.toContain('refunded');
    });
  });

  it('believes Stripe over the event when an event claims success Stripe does not hold', async () => {
    await inRolledBackTransaction(async (tx) => {
      const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const seeded = await seedRequest(tx, { status: 'pending', refundId });
      stripeNow.override.set(refundId, 'pending');
      await deliver(tx, refund(seeded, refundId, 'succeeded'));
      const { request } = await stateOf(tx, seeded);
      expect(request).toMatchObject({ status: 'pending', provider_refund_status: 'pending' });
    });
  });

  it('does nothing for a refund whose request was erased with its account', async () => {
    await inRolledBackTransaction(async (tx) => {
      const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const seeded = await seedRequest(tx, { status: 'pending', refundId });
      // Account erasure removes the profile, which cascades to the request.
      await tx.execute('delete from public.billing_refund_requests where id = $1', [
        seeded.requestId,
      ]);
      await expect(deliver(tx, refund(seeded, refundId, 'succeeded'))).resolves.toBeUndefined();
      const [left] = await tx.query<{ n: string }>(
        'select count(*) as n from public.billing_refund_requests where id = $1',
        [seeded.requestId],
      );
      expect(Number(left?.n)).toBe(0);
      const events = await tx.query(
        `select 1 from public.support_handoff_messages where session_id = $1 and event_type = 'refund_update'`,
        [seeded.conversationId],
      );
      expect(events).toEqual([]);
    });
  });

  it.each([
    ['succeeded', 'declined'],
    ['failed', 'refunded'],
  ] as const)(
    'keeps a request detached at erasure closed when Stripe reports it %s',
    async (providerStatus, closedAs) => {
      await inRolledBackTransaction(async (tx) => {
        const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const seeded = await seedRequest(tx, {
          status: closedAs === 'refunded' ? 'refunded' : 'pending',
          refundId,
        });
        // As account erasure leaves it (D-2026-12-13-12): closed, detached, free text cleared.
        if (closedAs === 'declined') {
          await tx.execute(
            `update public.billing_refund_requests
                set status = 'declined', decided_by = 'automatic', decided_at = now(),
                    decision_note = 'account deleted'
              where id = $1`,
            [seeded.requestId],
          );
        }
        await tx.execute(
          `update public.billing_refund_requests
              set user_id = null, details = null, support_session_id = null
            where id = $1`,
          [seeded.requestId],
        );
        await tx.execute('delete from public.profiles where id = $1', [seeded.userId]);

        await expect(
          deliver(tx, refund(seeded, refundId, providerStatus)),
        ).resolves.toBeUndefined();

        const [request] = await tx.query<{
          status: string;
          user_id: string | null;
          provider_refund_status: string | null;
        }>(
          'select status, user_id, provider_refund_status from public.billing_refund_requests where id = $1',
          [seeded.requestId],
        );
        expect(request).toEqual({
          status: closedAs,
          user_id: null,
          provider_refund_status: providerStatus,
        });
        const notices = await tx.query(
          `select 1 from public.notifications where dedupe_key like $1`,
          [`refund-request:${seeded.requestId}:%`],
        );
        expect(notices).toEqual([]);
      });
    },
  );

  it('ignores a refund that names another charge than its request', async () => {
    await inRolledBackTransaction(async (tx) => {
      const refundId = `re_test${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const seeded = await seedRequest(tx, { status: 'pending', refundId });
      await handleRefundStateChanged(
        tx,
        refund(
          { chargeId: 'ch_someoneelse123', requestId: seeded.requestId },
          refundId,
          'succeeded',
        ),
      );
      const { request, events } = await stateOf(tx, seeded);
      expect(request.status).toBe('pending');
      expect(events).toEqual([]);
    });
  });
});
