// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getOrganizationMonthToDateSpendCents } from '@/lib/services/cogs-ledger-service';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';
import { ORGANIZATION_SCOPED_TABLES } from '@/lib/server/organization-erasure';

vi.mock('server-only', () => ({}));

/**
 * 0436 against PostgreSQL: the organization spend ceiling under many members on
 * many devices at once. Every device is its own connection running as app_rls,
 * the role production requests run under, so row-level security applies as it
 * does there. A barrier releases every device into its reservation together,
 * and the test checks every device was waiting on it, so the reservations
 * really overlapped. Each case builds a fresh organization; committed rows
 * never collide. Against the chain without 0436 the hook admits everything and
 * these cases fail.
 */
const connectionString = process.env['AGI_ORG_SPEND_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The organization spend fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const MEMBERS = 4;
const DEVICES_PER_MEMBER = 3;
const DEVICES = MEMBERS * DEVICES_PER_MEMBER;
const MEMBER_ALLOCATION = 1_000_000_000;
const MICROUSD_PER_CENT = 10_000;
const BARRIER_KEY = 7_437_001;

let control: DatabaseAdapter;
let devices: DatabaseAdapter[] = [];

interface Organization {
  id: string;
  owner: string;
  members: string[];
}

function hashFor(label: string): string {
  let hex = '';
  for (const char of label) hex += char.charCodeAt(0).toString(16).padStart(2, '0');
  return hex.padEnd(64, '0').slice(0, 64);
}

async function openOrganization(input: {
  tier?: string | null;
  seats?: number;
  spendLimitCents?: number;
  usageCredits?: boolean;
}): Promise<Organization> {
  const id = randomUUID();
  const owner = `org-owner-${id}`;
  const members = Array.from({ length: MEMBERS }, (_, index) => `org-member-${index}-${id}`);
  await control.transaction(async (tx) => {
    await tx.execute(
      `insert into public.organizations (id, name, slug, owner_user_id, licensed_seats, billing_plan_tier)
       values ($1, 'Fixture', $2, $3, $4, $5)`,
      [id, `fixture-${id}`, owner, input.seats ?? MEMBERS + 1, input.tier ?? null],
    );
    for (const userId of [owner, ...members]) {
      await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
      await tx.execute(
        `insert into public.organization_members (organization_id, user_id, role)
         values ($1, $2, $3)`,
        [id, userId, userId === owner ? 'owner' : 'member'],
      );
      await tx.execute(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd,
            top_up_allocated_cents, top_up_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', $2, $3, $4, $5)`,
        [
          userId,
          MEMBER_ALLOCATION / MICROUSD_PER_CENT,
          MEMBER_ALLOCATION,
          input.usageCredits ? MEMBER_ALLOCATION / MICROUSD_PER_CENT / 2 : 0,
          input.usageCredits ? MEMBER_ALLOCATION / 2 : 0,
        ],
      );
      if (input.usageCredits) {
        await tx.execute(
          `insert into public.subscriptions (user_id, plan_tier, status, overage_enabled)
           values ($1, 'enterprise', 'active', true)`,
          [userId],
        );
      }
    }
    if (input.spendLimitCents !== undefined) {
      await tx.execute(
        `insert into public.organization_spend_limits (organization_id, monthly_cap_cents, enforcement)
         values ($1, $2, 'block')`,
        [id, input.spendLimitCents],
      );
    }
  });
  return { id, owner, members };
}

/** Binds the transaction to one member as production does: app_rls, the member's id, and a workspace (or none, for personal scope). */
async function actAs(tx: DatabaseAdapter, userId: string, organizationId: string | null) {
  await tx.execute('set local role app_rls');
  await tx.query(
    `select set_config('request.jwt.claim.sub', $1, true),
            set_config('request.jwt.claim.org_id', $2, true)`,
    [userId, organizationId ?? ''],
  );
  await setPlanBreakerAllowance(tx);
}

async function race<T>(work: (tx: DatabaseAdapter, device: number) => Promise<T>): Promise<T[]> {
  const [barrier] = await control.query<{ locked: boolean }>(
    `select pg_try_advisory_lock($1) as locked`,
    [BARRIER_KEY],
  );
  expect(barrier?.locked).toBe(true);
  const runs = devices.map((db, device) =>
    db.transaction(async (tx) => {
      await tx.query(`select pg_advisory_xact_lock_shared($1)`, [BARRIER_KEY]);
      return work(tx, device);
    }),
  );
  let waiting = 0;
  for (let poll = 0; poll < 400 && waiting < DEVICES; poll += 1) {
    const [row] = await control.query<{ waiting: string }>(
      `select count(*) as waiting from pg_locks
        where locktype = 'advisory' and not granted and objid = $1`,
      [BARRIER_KEY],
    );
    waiting = Number(row?.waiting ?? 0);
    if (waiting < DEVICES) await new Promise((resolve) => setTimeout(resolve, 25));
  }
  await control.query(`select pg_advisory_unlock($1)`, [BARRIER_KEY]);
  expect(waiting).toBe(DEVICES);
  return Promise.all(runs);
}

function deviceMember(org: Organization, device: number): string {
  return org.members[device % MEMBERS]!;
}

/** A third of the devices send personal scope, which must not move spend off the organization. */
function deviceScope(org: Organization, device: number): string | null {
  return device % 3 === 0 ? null : org.id;
}

async function reserve(
  tx: DatabaseAdapter,
  userId: string,
  key: string,
  estimate: number,
): Promise<string> {
  const [row] = await tx.query<{ reservation_decision: string }>(
    `select * from public.reserve_managed_usage_request_with_limits_microusd(
       $1, $2, $3, 'openai', 'fixture-model', $4, $5, 900, null, null, null, false)`,
    [userId, key, hashFor(key), estimate, `lease-${key}`],
  );
  return row?.reservation_decision ?? 'none';
}

async function reserveOnUsageCredits(
  tx: DatabaseAdapter,
  userId: string,
  key: string,
  estimate: number,
): Promise<string> {
  const [row] = await tx.query<{ reservation_decision: string }>(
    `select * from public.reserve_managed_usage_request_on_extra_usage_microusd(
       $1, $2, $3, 'openai', 'fixture-model', $4, $5, 900, false)`,
    [userId, key, hashFor(key), estimate, `lease-${key}`],
  );
  return row?.reservation_decision ?? 'none';
}

async function extendStep(
  tx: DatabaseAdapter,
  userId: string,
  key: string,
  step: number,
  estimate: number,
): Promise<string> {
  const [row] = await tx.query<{ extension_decision: string }>(
    `select * from public.extend_managed_usage_request_provider_step_microusd(
       $1, $2, $3, $4, $5, $6, null, null, null, false)`,
    [userId, key, hashFor(key), `lease-${key}`, `provider:${step}`, estimate],
  );
  return row?.extension_decision ?? 'none';
}

/**
 * A turn in flight: reserved, started, and its first provider call covered by
 * the reservation. Its later steps must run in the workspace scope it was
 * reserved in, as a real turn's do; row-level security hides it from another.
 */
async function startTurn(
  userId: string,
  key: string,
  estimate: number,
  scope: string | null = null,
): Promise<void> {
  await control.transaction(async (tx) => {
    await actAs(tx, userId, scope);
    expect(await reserve(tx, userId, key, estimate)).toBe('acquired');
    await tx.query(`select * from public.mark_managed_usage_provider_started($1, $2, $3, $4)`, [
      userId,
      key,
      hashFor(key),
      `lease-${key}`,
    ]);
    expect(await extendStep(tx, userId, key, 1, estimate)).toBe('covered');
  });
}

async function bookedHolds(org: Organization): Promise<number> {
  const [row] = await control.query<{ held: string }>(
    `select coalesce(sum(estimated_cost_microusd), 0) as held
       from public.managed_usage_requests
      where user_id = any($1::text[])
        and status in ('reserving', 'reserved', 'provider_started')`,
    [[org.owner, ...org.members]],
  );
  return Number(row?.held ?? 0);
}

async function requestCount(org: Organization): Promise<number> {
  const [row] = await control.query<{ total: string }>(
    `select count(*) as total from public.managed_usage_requests where user_id = any($1::text[])`,
    [[org.owner, ...org.members]],
  );
  return Number(row?.total ?? 0);
}

async function withContract(
  org: Organization,
  contract: {
    includedCents?: number;
    blockCents?: number;
    overagePriceId?: string | null;
    overageCapCents?: number | null;
    oldestOpenDueDaysAgo?: number | null;
    paidInvoice?: boolean;
    activationBlocked?: boolean;
    ended?: boolean;
  },
): Promise<void> {
  await control.transaction(async (tx) => {
    await tx.execute(
      `insert into public.organization_billing_contracts
         (organization_id, stripe_product_id, committed_seats, included_usage_cents_per_period,
          committed_usage_block_cents, overage_stripe_price_id, overage_cap_cents_per_period,
          oldest_open_invoice_id, oldest_open_invoice_due_at, activation_blocked_reason, ended_at)
       values ($1, 'prod_fixture', $2, $3, $4, $5, $6, $7,
               case when $8::integer is null then null else now() - make_interval(days => $8::integer) end,
               $9, case when $10::boolean then now() else null end)`,
      [
        org.id,
        MEMBERS + 1,
        contract.includedCents ?? 0,
        contract.blockCents ?? 0,
        contract.overagePriceId ?? null,
        contract.overageCapCents ?? null,
        contract.oldestOpenDueDaysAgo == null ? null : `in_open_${org.id}`,
        contract.oldestOpenDueDaysAgo ?? null,
        contract.activationBlocked ? 'missing_signed_order' : null,
        contract.ended ?? false,
      ],
    );
    if (contract.paidInvoice) {
      await tx.execute(
        `insert into public.organization_billing_invoices
           (stripe_invoice_id, organization_id, status, amount_due_cents, amount_paid_cents, currency, paid_at)
         values ($1, $2, 'paid', 100000, 100000, 'usd', now() - interval '20 days')`,
        [`in_paid_${org.id}`, org.id],
      );
    }
  });
}

async function ceilingOf(org: Organization) {
  const [row] = await control.query<{
    governed: boolean;
    billing_state: string;
    ceiling_microusd: string | null;
    ceiling_source: string | null;
  }>(`select * from public.organization_spend_ceiling_microusd($1)`, [org.id]);
  return {
    governed: row?.governed,
    state: row?.billing_state,
    ceiling: row?.ceiling_microusd === null ? null : Number(row?.ceiling_microusd),
    source: row?.ceiling_source,
  };
}

async function singleReserve(
  userId: string,
  key: string,
  estimate: number,
): Promise<{ decision: string; error: string | null }> {
  return control.transaction(async (tx) => {
    await actAs(tx, userId, null);
    const [row] = await tx.query<{ reservation_decision: string; error_code: string | null }>(
      `select * from public.reserve_managed_usage_request_with_limits_microusd(
         $1, $2, $3, 'openai', 'fixture-model', $4, $5, 900, null, null, null, false)`,
      [userId, key, hashFor(key), estimate, `lease-${key}`],
    );
    return { decision: row?.reservation_decision ?? 'none', error: row?.error_code ?? null };
  });
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain through 0438; commits rows under fresh organizations.
describe.skipIf(!connectionString)('organization spend ceiling under concurrent members', () => {
  beforeAll(async () => {
    const open = () =>
      createDatabaseClient({
        provider: 'postgres',
        connectionString: connectionString!,
        poolSize: 1,
        statementTimeoutMs: 30_000,
      });
    control = open();
    devices = Array.from({ length: DEVICES }, open);
  });

  afterAll(async () => {
    await Promise.all([control, ...devices].map((db) => db?.dispose()));
  });

  it('books no more than the ceiling when every member reserves on every device at once', async () => {
    // A $10 blocking limit and $3 turns: three fit, whoever sends them.
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const hold = 3_000_000;
    const decisions = await race(async (tx, device) => {
      const member = deviceMember(org, device);
      await actAs(tx, member, deviceScope(org, device));
      return reserve(tx, member, `race-${device}-${org.id.slice(0, 8)}`, hold);
    });

    expect(decisions.filter((decision) => decision === 'acquired')).toHaveLength(3);
    expect(decisions.filter((decision) => decision === 'organization_spend_cap')).toHaveLength(
      DEVICES - 3,
    );
    expect(await bookedHolds(org)).toBe(3 * hold);
    expect(await bookedHolds(org)).toBeLessThanOrEqual(1_000 * MICROUSD_PER_CENT);
  });

  it('admits concurrent provider steps of running turns only while the ceiling has room', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const turn = 600_000;
    // One running turn per device: twelve turns hold 7,200,000 of 10,000,000.
    const keys = Array.from(
      { length: DEVICES },
      (_, device) => `step-${device}-${org.id.slice(0, 8)}`,
    );
    for (const [device, key] of keys.entries()) {
      await startTurn(deviceMember(org, device), key, turn, deviceScope(org, device));
    }
    const step = 1_000_000;
    const decisions = await race(async (tx, device) => {
      const member = deviceMember(org, device);
      await actAs(tx, member, deviceScope(org, device));
      return extendStep(tx, member, keys[device]!, 2, step);
    });

    // 7,200,000 + two steps is 9,200,000; a third would pass 10,000,000.
    expect(decisions.filter((decision) => decision === 'extended')).toHaveLength(2);
    expect(decisions.filter((decision) => decision === 'organization_spend_cap')).toHaveLength(
      DEVICES - 2,
    );
    expect(await bookedHolds(org)).toBe(DEVICES * turn + 2 * step);
    expect(await bookedHolds(org)).toBeLessThanOrEqual(1_000 * MICROUSD_PER_CENT);
  });

  it('holds reservations, steps and usage-credit turns to one ceiling when they race together', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000, usageCredits: true });
    const turn = 500_000;
    const stepKeys = Array.from(
      { length: 4 },
      (_, index) => `mixed-step-${index}-${org.id.slice(0, 8)}`,
    );
    for (const [index, key] of stepKeys.entries()) {
      await startTurn(org.members[index]!, key, turn, deviceScope(org, index));
    }
    const hold = 1_500_000;
    const decisions = await race(async (tx, device) => {
      const member = deviceMember(org, device);
      await actAs(tx, member, deviceScope(org, device));
      const key = `mixed-${device}-${org.id.slice(0, 8)}`;
      if (device < 4) return extendStep(tx, member, stepKeys[device]!, 2, hold);
      if (device < 8) return reserveOnUsageCredits(tx, member, key, hold);
      return reserve(tx, member, key, hold);
    });

    // 2,000,000 in flight leaves room for five more holds of 1,500,000.
    const admitted = decisions.filter(
      (decision) => decision === 'acquired' || decision === 'extended',
    );
    expect(admitted).toHaveLength(5);
    expect(await bookedHolds(org)).toBe(4 * turn + 5 * hold);
    expect(await bookedHolds(org)).toBeLessThanOrEqual(1_000 * MICROUSD_PER_CENT);
  });

  it('counts finished spend as well as holds', async () => {
    const org = await openOrganization({ spendLimitCents: 100 });
    const member = org.members[0]!;
    const key = `settled-${org.id.slice(0, 8)}`;
    await startTurn(member, key, 400_000);
    await control.transaction(async (tx) => {
      await actAs(tx, member, null);
      await tx.query(
        `select * from public.finalize_managed_usage_request_microusd($1, $2, $3, $4, 'completed', $5, '{}'::jsonb)`,
        [member, key, hashFor(key), `lease-${key}`, 700_000],
      );
    });
    // 700,000 settled; 400,000 more would pass the 1,000,000 ceiling.
    expect(
      (await singleReserve(org.members[1]!, `after-${org.id.slice(0, 8)}`, 400_000)).decision,
    ).toBe('organization_spend_cap');
    expect(
      (await singleReserve(org.members[1]!, `fits-${org.id.slice(0, 8)}`, 300_000)).decision,
    ).toBe('acquired');
  });

  it('refuses and books nothing when the organization lock cannot be taken', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const member = org.members[0]!;
    await control.query(
      `select pg_advisory_lock(hashtextextended('managed-usage-org:' || $1::text, 0))`,
      [org.id],
    );
    try {
      await expect(
        devices[0]!.transaction(async (tx) => {
          await tx.execute(`set local lock_timeout = '300ms'`);
          await actAs(tx, member, org.id);
          return reserve(tx, member, `locked-${org.id.slice(0, 8)}`, 1_000);
        }),
      ).rejects.toThrow(/lock timeout/i);
    } finally {
      await control.query(
        `select pg_advisory_unlock(hashtextextended('managed-usage-org:' || $1::text, 0))`,
        [org.id],
      );
    }
    expect(await requestCount(org)).toBe(0);
  });

  it('refuses and books nothing when the spend configuration cannot be read', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const member = org.members[0]!;
    class RolledBack extends Error {}
    await expect(
      control.transaction(async (tx) => {
        await tx.execute(`delete from public.organization_spend_policy`);
        await actAs(tx, member, org.id);
        await reserve(tx, member, `noconfig-${org.id.slice(0, 8)}`, 1_000);
        throw new RolledBack();
      }),
    ).rejects.toThrow(/organization spend policy is not configured/);
    expect(await requestCount(org)).toBe(0);
  });

  it('admits a member of an organization with no ceiling without counting it', async () => {
    const org = await openOrganization({ tier: 'team' });
    expect(await ceilingOf(org)).toMatchObject({ governed: false, state: 'not_invoiced' });
    expect(
      (await singleReserve(org.members[0]!, `team-${org.id.slice(0, 8)}`, 50_000_000)).decision,
    ).toBe('acquired');
  });

  it('gives an Enterprise contract with no usage value the default ceiling per seat, never unlimited', async () => {
    const org = await openOrganization({ tier: 'enterprise' });
    await withContract(org, { paidInvoice: true });
    // Five seats at the seeded 10,000,000 per seat.
    expect(await ceilingOf(org)).toEqual({
      governed: true,
      state: 'active',
      ceiling: 50_000_000,
      source: 'default',
    });
  });

  it('uses the contract ceiling and adds overage only where the contract caps it', async () => {
    const capped = await openOrganization({ tier: 'enterprise' });
    await withContract(capped, {
      includedCents: 20_000,
      blockCents: 5_000,
      overagePriceId: 'price_overage',
      overageCapCents: 10_000,
      paidInvoice: true,
    });
    expect(await ceilingOf(capped)).toMatchObject({ state: 'active', ceiling: 350_000_000 });

    const uncapped = await openOrganization({ tier: 'enterprise' });
    await withContract(uncapped, {
      includedCents: 20_000,
      overagePriceId: 'price_overage',
      paidInvoice: true,
    });
    expect(await ceilingOf(uncapped)).toMatchObject({ state: 'active', ceiling: 200_000_000 });
  });

  it('holds an organization whose first invoice is unpaid to the activation ceiling', async () => {
    const org = await openOrganization({ tier: 'enterprise' });
    await withContract(org, { includedCents: 1_000_000, oldestOpenDueDaysAgo: -20 });
    expect(await ceilingOf(org)).toEqual({
      governed: true,
      state: 'activation_pending',
      ceiling: 50_000_000,
      source: 'activation',
    });
    const refused = await singleReserve(org.members[0]!, `act-${org.id.slice(0, 8)}`, 60_000_000);
    expect(refused).toEqual({
      decision: 'organization_activation_limit',
      error: 'ORGANIZATION_ACTIVATION_LIMIT_REACHED',
    });
    expect(await requestCount(org)).toBe(0);
  });

  it('keeps an overdue organization working until the suspension threshold, then refuses all spend', async () => {
    const overdue = await openOrganization({ tier: 'enterprise' });
    await withContract(overdue, {
      includedCents: 100_000,
      oldestOpenDueDaysAgo: 5,
      paidInvoice: true,
    });
    expect(await ceilingOf(overdue)).toMatchObject({
      state: 'invoice_overdue',
      ceiling: 1_000_000_000,
    });
    expect(
      (await singleReserve(overdue.members[0]!, `od-${overdue.id.slice(0, 8)}`, 1_000)).decision,
    ).toBe('acquired');

    const suspended = await openOrganization({ tier: 'enterprise' });
    await withContract(suspended, {
      includedCents: 100_000,
      oldestOpenDueDaysAgo: 20,
      paidInvoice: true,
    });
    expect(await ceilingOf(suspended)).toMatchObject({ state: 'suspended', ceiling: 0 });
    expect(
      await singleReserve(suspended.members[0]!, `sus-${suspended.id.slice(0, 8)}`, 1),
    ).toEqual({
      decision: 'organization_billing_restricted',
      error: 'ORGANIZATION_BILLING_RESTRICTED',
    });
    expect(await requestCount(suspended)).toBe(0);
    // Suspension refuses spend only: the organization and its members are untouched.
    const [kept] = await control.query<{ members: string }>(
      `select count(*) as members from public.organization_members where organization_id = $1`,
      [suspended.id],
    );
    expect(Number(kept?.members)).toBe(MEMBERS + 1);
  });

  it('holds an unsigned order to the activation ceiling and refuses spend for an ended contract', async () => {
    const unsigned = await openOrganization({ tier: 'enterprise' });
    await withContract(unsigned, {
      includedCents: 100_000,
      activationBlocked: true,
      paidInvoice: true,
    });
    expect(await ceilingOf(unsigned)).toEqual({
      governed: true,
      state: 'activation_pending',
      ceiling: 50_000_000,
      source: 'activation',
    });

    const ended = await openOrganization({ tier: 'enterprise' });
    await withContract(ended, { includedCents: 100_000, ended: true, paidInvoice: true });
    expect(await ceilingOf(ended)).toMatchObject({ state: 'suspended', source: 'contract_ended' });
  });

  it('activates on an invoice paid out of band or a reconciled bank transfer', async () => {
    const outOfBand = await openOrganization({ tier: 'enterprise' });
    await withContract(outOfBand, { includedCents: 100_000 });
    await control.execute(
      `insert into public.organization_billing_invoices
         (stripe_invoice_id, organization_id, status, amount_due_cents, amount_paid_cents, currency)
       values ($1, $2, 'paid', 100000, 0, 'usd')`,
      [`in_oob_${outOfBand.id}`, outOfBand.id],
    );
    expect(await ceilingOf(outOfBand)).toMatchObject({ state: 'active', ceiling: 1_000_000_000 });

    const wire = await openOrganization({ tier: 'enterprise' });
    await withContract(wire, { includedCents: 100_000, oldestOpenDueDaysAgo: -10 });
    await control.execute(
      `insert into public.organization_billing_invoices
         (stripe_invoice_id, organization_id, status, amount_due_cents, amount_paid_cents, currency)
       values ($1, $2, 'open', 100000, 0, 'usd')`,
      [`in_open_${wire.id}`, wire.id],
    );
    expect(await ceilingOf(wire)).toMatchObject({ state: 'activation_pending' });
    await control.execute(
      `insert into public.enterprise_offline_payment_records
         (organization_id, stripe_invoice_id, method, amount_cents, currency, remittance_reference,
          received_on, reported_by, reconciled_at, reconciled_by)
       values ($1, $2, 'wire', 100000, 'usd', 'wire-ref-1', current_date, 'org-owner', now(), 'operator')`,
      [wire.id, `in_open_${wire.id}`],
    );
    expect(await ceilingOf(wire)).toMatchObject({ state: 'active' });
  });

  it('records the 80% and 100% crossings once per month', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const member = org.members[0]!;
    expect((await singleReserve(member, `a80-${org.id.slice(0, 8)}`, 8_500_000)).decision).toBe(
      'acquired',
    );
    expect((await singleReserve(member, `b80-${org.id.slice(0, 8)}`, 1_000_000)).decision).toBe(
      'acquired',
    );
    expect((await singleReserve(member, `c80-${org.id.slice(0, 8)}`, 1_000_000)).decision).toBe(
      'organization_spend_cap',
    );
    const alerts = await control.query<{ threshold_pct: number; used_microusd: string }>(
      `select threshold_pct, used_microusd from public.organization_spend_ceiling_alerts
        where organization_id = $1 order by threshold_pct`,
      [org.id],
    );
    expect(alerts.map((alert) => [alert.threshold_pct, Number(alert.used_microusd)])).toEqual([
      [80, 8_500_000],
      [100, 9_500_000],
    ]);
  });

  it('erases the crossing record with the workspace, before the organization row goes', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const member = org.members[0]!;
    expect((await singleReserve(member, `e80-${org.id.slice(0, 8)}`, 8_500_000)).decision).toBe(
      'acquired',
    );
    const count = async () => {
      const [row] = await control.query<{ rows: number }>(
        `select count(*)::int as rows from public.organization_spend_ceiling_alerts
          where organization_id = $1`,
        [org.id],
      );
      return row?.rows;
    };
    expect(await count()).toBe(1);

    const entry = ORGANIZATION_SCOPED_TABLES.find(
      ({ table }) => table === 'organization_spend_ceiling_alerts',
    );
    expect(entry).toBeDefined();
    await control.execute(`delete from public.${entry!.table} where ${entry!.column} = $1`, [
      org.id,
    ]);

    expect(await count()).toBe(0);
    const [kept] = await control.query<{ rows: number }>(
      `select count(*)::int as rows from public.organizations where id = $1`,
      [org.id],
    );
    expect(kept?.rows).toBe(1);
  });
  it('reports each organization and its members against the ceiling to the operator (0437)', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const [heavy, light] = [org.members[0]!, org.members[1]!];
    expect((await singleReserve(heavy, `ov-a-${org.id.slice(0, 8)}`, 6_000_000)).decision).toBe(
      'acquired',
    );
    expect((await singleReserve(light, `ov-b-${org.id.slice(0, 8)}`, 2_500_000)).decision).toBe(
      'acquired',
    );

    const [overview] = await control.query<{
      billing_state: string;
      ceiling_microusd: string;
      settled_microusd: string;
      held_microusd: string;
      used_pct: string;
      highest_alert_pct: number | null;
      members_with_spend: string;
    }>(`select * from public.organization_spend_overview() where organization_id = $1`, [org.id]);
    expect(overview).toMatchObject({ billing_state: 'not_invoiced', highest_alert_pct: 80 });
    expect(Number(overview?.ceiling_microusd)).toBe(10_000_000);
    expect(Number(overview?.held_microusd)).toBe(8_500_000);
    expect(Number(overview?.used_pct)).toBe(85);
    expect(Number(overview?.members_with_spend)).toBe(2);

    const members = await control.query<{ user_id: string; held_microusd: string }>(
      `select * from public.organization_member_spend_microusd($1, null, 10)`,
      [org.id],
    );
    expect(members.map((member) => [member.user_id, Number(member.held_microusd)])).toEqual([
      [heavy, 6_000_000],
      [light, 2_500_000],
    ]);
  });
  it('caps and bills an organization on delivered provider cost, not on failures AGI absorbs', async () => {
    const org = await openOrganization({ tier: 'enterprise' });
    const member = org.members[0]!;
    const events: Array<[number, string, Record<string, unknown>]> = [
      [1_200, 'delivered', {}],
      [300, 'undelivered', {}],
      [450, 'delivered', { absorbedReason: 'provider_failed_after_output' }],
    ];
    for (const [index, [cents, outcome, metadata]] of events.entries()) {
      await control.execute(
        `insert into public.provider_cost_events
           (organization_id, user_id, capability, provider, unit_basis, units,
            provider_cost_cents, source_ref, task_outcome, metadata)
         values ($1, $2, 'chat', 'openai', 'token', 1000, $3, $4, $5, $6::jsonb)`,
        [org.id, member, cents, `fixture:${org.id}:${index}`, outcome, JSON.stringify(metadata)],
      );
    }

    expect(await getOrganizationMonthToDateSpendCents(org.id, control)).toBe(1_200);
  });
  it('counts a charge settled with no request, such as a late settlement, toward the ceiling (0438)', async () => {
    const org = await openOrganization({ spendLimitCents: 1_000 });
    const member = org.members[0]!;
    expect((await singleReserve(member, `late-a-${org.id.slice(0, 8)}`, 6_000_000)).decision).toBe(
      'acquired',
    );
    // What settleCreditsDurably sends for a turn that delivered after its lease
    // was recovered: a deduction with no managed_usage_request_id.
    await control.transaction(async (tx) => {
      await actAs(tx, member, null);
      const [settled] = await tx.query<{ settlement_status: string; deduction_success: boolean }>(
        `select * from public.enqueue_credit_settlement_microusd($1, $2, $3, $4::jsonb, $5)`,
        [
          member,
          3_500_000,
          'Managed usage late settlement after recovery',
          JSON.stringify({ idempotency_key: `late-${org.id}`, request_hash: 'a'.repeat(64) }),
          `late-settlement:${org.id}`,
        ],
      );
      expect(settled).toMatchObject({ settlement_status: 'succeeded', deduction_success: true });
    });

    // 6,000,000 held plus 3,500,000 settled late leaves 500,000 of 10,000,000.
    expect(
      (await singleReserve(org.members[1]!, `late-b-${org.id.slice(0, 8)}`, 1_000_000)).decision,
    ).toBe('organization_spend_cap');
    expect(
      (await singleReserve(org.members[1]!, `late-c-${org.id.slice(0, 8)}`, 500_000)).decision,
    ).toBe('acquired');
    const members = await control.query<{ user_id: string; settled_microusd: string }>(
      `select * from public.organization_member_spend_microusd($1, null, 10) where user_id = $2`,
      [org.id, member],
    );
    expect(Number(members[0]?.settled_microusd)).toBe(3_500_000);
  });
  it('enforces the workspace policy cap at reservation, at the billed price', async () => {
    const org = await openOrganization({});
    await control.execute(
      `insert into public.organization_admin_policies (organization_id, metadata)
       values ($1, jsonb_build_object('monthlySpendCapCents', 100))`,
      [org.id],
    );
    expect(await ceilingOf(org)).toMatchObject({
      governed: true,
      ceiling: 1_000_000,
      source: 'workspace_policy',
    });
    expect(
      (await singleReserve(org.members[0]!, `pol-a-${org.id.slice(0, 8)}`, 1_200_000)).decision,
    ).toBe('organization_spend_cap');
    expect(
      (await singleReserve(org.members[0]!, `pol-b-${org.id.slice(0, 8)}`, 900_000)).decision,
    ).toBe('acquired');
  });
});
