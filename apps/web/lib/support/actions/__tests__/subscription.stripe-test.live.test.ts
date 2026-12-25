import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import Stripe from 'stripe';
import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * Cancel at the period end and resume through the support assistant, against
 * Stripe TEST mode and the local database: a real test-mode subscription on the
 * catalog's Premium monthly price, the assistant's cards, the customer's confirm,
 * and the result read back from Stripe and the database. The subscription is
 * canceled at the end so it never renews. Same opt-in as the refund journey.
 */

const databaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
// test/setup.ts pins STRIPE_SECRET_KEY to a placeholder, so the real test-mode key comes in under its own name.
const stripeKey = process.env['AGI_STRIPE_TEST_SECRET_KEY'] ?? '';
const live =
  process.env['AGI_TEST_STRIPE_SUPPORT_REFUND'] === '1' &&
  stripeKey.startsWith('sk_test_') &&
  (() => {
    try {
      return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(databaseUrl).hostname);
    } catch {
      return false;
    }
  })();

const scope = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));
if (live) process.env['STRIPE_SECRET_KEY'] = stripeKey;
type NeonDbModule = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => scope.db,
}));

const database = live ? new PostgresDatabaseAdapter({ connectionString: databaseUrl }) : null;
scope.db = database;
const stripe = live ? new Stripe(stripeKey) : (null as unknown as Stripe);
const cleanup: string[] = [];
afterAll(async () => {
  for (const id of cleanup) await stripe.subscriptions.cancel(id).catch(() => undefined);
  await database?.dispose();
});

const { createSupportToolInvoker } = await import('@/lib/support/tools');
const { issueSupportActionToken } = await import('../issue');
const { confirmSupportAction } = await import('../service');

interface StoredPlan {
  cancel_at_period_end: boolean;
  plan_tier: string;
  status: string;
}

/** The account's stored plan once it satisfies `accept`, or the last read after 90 seconds. */
async function storedPlan(userId: string, accept: (row: StoredPlan) => boolean) {
  const deadline = Date.now() + 90_000;
  let row: StoredPlan | undefined;
  for (;;) {
    [row] = await database!.query<StoredPlan>(
      'select cancel_at_period_end, plan_tier, status from public.subscriptions where user_id = $1',
      [userId],
    );
    if ((row && accept(row)) || Date.now() > deadline) return row;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}

async function confirmCard(userId: string, conversationId: string, proposalId: string) {
  const opened = await issueSupportActionToken({
    db: database!,
    userId,
    conversationId,
    proposalId,
  });
  return confirmSupportAction({
    db: database!,
    userId,
    proposalId,
    confirmationToken: opened.confirmationToken!,
    surface: 'web',
  });
}

// llm-guardrail-allow: needs AGI_TEST_STRIPE_SUPPORT_REFUND=1, an sk_test_ key in AGI_STRIPE_TEST_SECRET_KEY and a loopback AGI_LIVE_DATABASE_URL; it creates Stripe test-mode charges and refunds, so it never runs by default.
describe.skipIf(!live)(
  'cancel at period end and resume through the assistant, in Stripe test mode',
  () => {
    it('schedules the end, then keeps the plan, each verified in Stripe and stored', async () => {
      const db = database!;
      const [price] = (await stripe.prices.list({ lookup_keys: ['agi_premium_monthly'] })).data;
      expect(
        price,
        'the test-mode catalog needs agi_premium_monthly (pnpm billing:stripe-sync --dry-run shows it)',
      ).toBeTruthy();

      const userId = `user_supportcancel_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const customer = await stripe.customers.create({
        description: 'support cancel test-mode journey',
        metadata: { qa: 'support-cancel', user_id: userId },
      });
      const method = await stripe.paymentMethods.attach('pm_card_visa', { customer: customer.id });
      await stripe.customers.update(customer.id, {
        invoice_settings: { default_payment_method: method.id },
      });
      await db.execute('insert into public.profiles (id, stripe_customer_id) values ($1, $2)', [
        userId,
        customer.id,
      ]);
      const subscription = await stripe.subscriptions.create({
        customer: customer.id,
        items: [{ price: price!.id }],
        metadata: { user_id: userId, plan_tier: 'premium', qa: 'support-cancel' },
      });
      cleanup.push(subscription.id);
      expect(subscription.status).toBe('active');
      const item = subscription.items.data[0]!;
      await db.execute(
        `insert into public.subscriptions
         (user_id, plan_tier, status, stripe_customer_id, stripe_subscription_id, stripe_price_id,
          current_period_start, current_period_end)
       values ($1, 'premium', 'active', $2, $3, $4, to_timestamp($5), to_timestamp($6))
       on conflict (user_id) do nothing`,
        [
          userId,
          customer.id,
          subscription.id,
          price!.id,
          item.current_period_start,
          item.current_period_end,
        ],
      );
      const [conversation] = await db.query<{ id: string }>(
        `insert into public.support_handoff_sessions
         (reference_id, owner_user_id, owner_session_key, surface, status)
       values ($1, $2, $2, 'web-app', 'active') returning id`,
        [`SUP-${randomUUID().slice(0, 8)}`, userId],
      );
      const conversationId = conversation!.id;
      const invoker = await createSupportToolInvoker({
        db,
        conversationId,
        viewer: { kind: 'customer', userId, sessionKey: userId },
      });

      const preview = await invoker.invoke(
        'subscription.plan_change_preview',
        { plan: 'max', billingInterval: 'monthly' },
        { idempotencyKey: 'preview-read-1' },
      );
      expect(preview.findings).toMatchObject({
        current_plan: 'Premium',
        direction: 'upgrade',
        checkout_url: '/settings/billing',
      });
      expect(preview.proposal).toBeUndefined();

      const cancelCard = await invoker.invoke(
        'subscription.cancel_at_period_end',
        {},
        { idempotencyKey: 'cancel-card-1' },
      );
      expect(cancelCard.status).toBe('succeeded');
      const ends = new Date(item.current_period_end * 1000).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      expect(cancelCard.proposal).toMatchObject({ reversible: true });
      expect(cancelCard.proposal!.facts).toEqual(
        expect.arrayContaining([{ label: 'Plan ends', value: ends }]),
      );
      await confirmCard(userId, conversationId, cancelCard.proposal!.proposalId);

      const canceled = await stripe.subscriptions.retrieve(subscription.id);
      expect(canceled.cancel_at_period_end || canceled.cancel_at !== null).toBe(true);
      expect(canceled.status).toBe('active');
      // The stored row converges on Stripe: this write, then the subscription webhooks
      // (stripe listen to the dev server), which may land late and in any order.
      expect(await storedPlan(userId, (row) => row.cancel_at_period_end === true)).toEqual({
        cancel_at_period_end: true,
        plan_tier: 'premium',
        status: 'active',
      });

      // A second cancel card is refused: the plan already ends.
      const again = await invoker.invoke(
        'subscription.cancel_at_period_end',
        {},
        { idempotencyKey: 'cancel-card-2' },
      );
      expect(again).toMatchObject({ status: 'refused' });

      const resumeCard = await invoker.invoke(
        'subscription.resume',
        {},
        { idempotencyKey: 'resume-card-1' },
      );
      expect(resumeCard.status).toBe('succeeded');
      await confirmCard(userId, conversationId, resumeCard.proposal!.proposalId);
      const resumed = await stripe.subscriptions.retrieve(subscription.id);
      expect(resumed.cancel_at_period_end).toBe(false);
      expect(resumed.cancel_at).toBeNull();
      expect(await storedPlan(userId, (row) => row.cancel_at_period_end === false)).toMatchObject({
        cancel_at_period_end: false,
      });

      const events = await db.query<{ action: string; outcome: string }>(
        `select payload->>'actionId' as action, payload->>'outcome' as outcome
         from public.support_handoff_messages
        where session_id = $1 and event_type = 'action_completed' order by seq`,
        [conversationId],
      );
      expect(events).toEqual([
        { action: 'cancel_subscription_at_period_end', outcome: 'ok' },
        { action: 'resume_subscription', outcome: 'ok' },
      ]);
      const runs = await db.query<{ tool: string }>(
        `select tool from public.support_tool_runs
        where session_id = $1 and actor_kind = 'customer' order by started_at`,
        [conversationId],
      );
      expect(runs.map((run) => run.tool)).toEqual([
        'subscription.cancel_at_period_end',
        'subscription.resume',
      ]);

      // The plan payment itself, refunded through the assistant. The plan's period is unused
      // and the payment is days old, so the policy refunds it automatically and the plan ends.
      // The assessment reads the period's usage from the allowance the invoice.paid webhook
      // provisions; wait for it so the policy sees an unused period, not a missing one.
      const allowanceDeadline = Date.now() + 90_000;
      for (;;) {
        const [allowance] = await db.query<{ id: string }>(
          'select id from public.token_credits where user_id = $1 limit 1',
          [userId],
        );
        if (allowance) break;
        if (Date.now() > allowanceDeadline) {
          throw new Error(
            'The invoice.paid webhook (stripe listen to :3200) never provisioned the plan',
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 3_000));
      }
      const transactions = await invoker.invoke(
        'billing.transactions',
        {},
        { idempotencyKey: 'tx-read-plan' },
      );
      const [planPayment] = transactions.findings['payments'] as { ref: string; kind: string }[];
      expect(planPayment).toMatchObject({ kind: 'plan' });
      const refundCard = await invoker.invoke(
        'refund.request',
        { chargeRef: planPayment!.ref, reason: 'not_as_expected' },
        { idempotencyKey: 'refund-plan-card' },
      );
      expect(refundCard, JSON.stringify(refundCard)).toMatchObject({ status: 'succeeded' });
      expect(refundCard.proposal!.effects).toEqual(
        expect.arrayContaining([
          'When this plan payment is refunded, the plan it paid for ends at once and the account returns to Free.',
        ]),
      );
      await confirmCard(userId, conversationId, refundCard.proposal!.proposalId);
      const [refunded] = await db.query<{ status: string; assessment: string }>(
        'select status, assessment from public.billing_refund_requests where user_id = $1',
        [userId],
      );
      expect(refunded).toEqual({ status: 'refunded', assessment: 'unused_within_policy' });
      // Read back: Stripe ended the subscription, and the refund webhook ended the stored plan.
      expect((await stripe.subscriptions.retrieve(subscription.id)).status).toBe('canceled');
      expect(await storedPlan(userId, (row) => row.status === 'canceled')).toEqual({
        cancel_at_period_end: false,
        status: 'canceled',
        plan_tier: 'free',
      });
    }, 240_000);

    it('applies a paid subscription the webhook never delivered, then explains an unpaid one', async () => {
      const db = database!;
      const [price] = (await stripe.prices.list({ lookup_keys: ['agi_premium_monthly'] })).data;
      const userId = `user_supportresync_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      // No profile names this customer yet, so the subscription webhooks cannot find the
      // account: the stored plan stays Free while Stripe shows Premium paid.
      const customer = await stripe.customers.create({
        description: 'support resync test-mode journey',
        metadata: { qa: 'support-resync' },
      });
      const method = await stripe.paymentMethods.attach('pm_card_visa', { customer: customer.id });
      await stripe.customers.update(customer.id, {
        invoice_settings: { default_payment_method: method.id },
      });
      const subscription = await stripe.subscriptions.create({
        customer: customer.id,
        items: [{ price: price!.id }],
        metadata: { qa: 'support-resync' },
      });
      cleanup.push(subscription.id);
      expect(subscription.status).toBe('active');
      await new Promise((resolve) => setTimeout(resolve, 8_000));
      await db.execute('insert into public.profiles (id, stripe_customer_id) values ($1, $2)', [
        userId,
        customer.id,
      ]);
      const [conversation] = await db.query<{ id: string }>(
        `insert into public.support_handoff_sessions
         (reference_id, owner_user_id, owner_session_key, surface, status)
       values ($1, $2, $2, 'web-app', 'active') returning id`,
        [`SUP-${randomUUID().slice(0, 8)}`, userId],
      );
      const invoker = await createSupportToolInvoker({
        db,
        conversationId: conversation!.id,
        viewer: { kind: 'customer', userId, sessionKey: userId },
      });
      const before = await invoker.invoke(
        'billing.subscription',
        {},
        { idempotencyKey: 'sub-before' },
      );
      expect(before.findings).toMatchObject({ plan_tier: 'free' });

      const resync = await invoker.invoke(
        'billing.resync_subscription',
        {},
        { idempotencyKey: 'resync-1' },
      );
      expect(resync, JSON.stringify(resync)).toMatchObject({
        status: 'succeeded',
        findings: { result: 'applied', plan_before: 'Free', plan_after: 'Premium' },
      });
      expect(await storedPlan(userId, (row) => row.plan_tier === 'premium')).toMatchObject({
        plan_tier: 'premium',
        status: 'active',
      });
      const [event] = await db.query<{ body: string; facts: unknown }>(
        `select body, payload->'facts' as facts from public.support_handoff_messages
        where session_id = $1 and event_type = 'action_completed'
          and payload->>'actionId' = 'billing.resync_subscription'`,
        [conversation!.id],
      );
      expect(event?.facts).toEqual([
        { label: 'Plan before', value: 'Free' },
        { label: 'Plan now', value: 'Premium' },
      ]);
      const again = await invoker.invoke(
        'billing.resync_subscription',
        {},
        { idempotencyKey: 'resync-2' },
      );
      expect(again.findings).toMatchObject({ result: 'already_in_sync' });

      // The failure variant: an account whose customer never paid for a plan.
      const unpaidUser = `user_supportresync_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const unpaidCustomer = await stripe.customers.create({
        description: 'support resync unpaid test-mode journey',
        metadata: { qa: 'support-resync' },
      });
      await db.execute('insert into public.profiles (id, stripe_customer_id) values ($1, $2)', [
        unpaidUser,
        unpaidCustomer.id,
      ]);
      const [unpaidConversation] = await db.query<{ id: string }>(
        `insert into public.support_handoff_sessions
         (reference_id, owner_user_id, owner_session_key, surface, status)
       values ($1, $2, $2, 'web-app', 'active') returning id`,
        [`SUP-${randomUUID().slice(0, 8)}`, unpaidUser],
      );
      const unpaid = await (
        await createSupportToolInvoker({
          db,
          conversationId: unpaidConversation!.id,
          viewer: { kind: 'customer', userId: unpaidUser, sessionKey: unpaidUser },
        })
      ).invoke('billing.resync_subscription', {}, { idempotencyKey: 'resync-unpaid' });
      expect(unpaid).toMatchObject({
        status: 'refused',
        errorCode: 'nothing_paid',
        findings: { stripe_subscription_found: false, offer_a_person: true },
      });
    }, 240_000);
  },
);
