import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  recordAuditEvent: vi.fn(async () => undefined),
  sendSpendAlertEmail: vi.fn(async () => ({ delivered: true, providerMessageId: 'msg' })),
  recordNotification: vi.fn(async () => ({ recorded: true })),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => {
    throw new Error('tests pass the database explicitly');
  },
}));
vi.mock('@/lib/security-audit', () => ({ recordAuditEvent: mocks.recordAuditEvent }));
vi.mock('@/lib/services/notification-service', () => ({
  recordNotification: mocks.recordNotification,
}));
vi.mock('@/lib/services/notification-email-service', () => ({
  sendSpendAlertEmail: mocks.sendSpendAlertEmail,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { formatCredits } from '@agiworkforce/types';
import {
  announceSpendCeilingCrossings,
  dispatchSpendAlertIfDue,
  dueSpendAlertKind,
} from '../spend-alert-service';
import type { SpendState } from '../spend-limit-service';

const ORG = '11111111-1111-4111-8111-111111111111';

function state(overrides: Partial<SpendState> = {}): SpendState {
  return {
    configured: true,
    monthlyCapCredits: 20_000,
    enforcement: 'notify',
    alertThresholdPct: 80,
    spentCredits: 17_000,
    usedPct: 85,
    overCap: false,
    overThreshold: true,
    ceiling: null,
    ...overrides,
  };
}

function harness({ alreadySent = false, membersFail = false } = {}) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('insert into public.organization_spend_alerts')) {
      return alreadySent ? [] : [{ period_start: '2026-09-01' }];
    }
    if (sql.includes('from public.organization_members')) {
      if (membersFail) throw new Error('database unavailable');
      return [
        { user_id: 'owner-1', role: 'owner', email: 'owner@example.com', workspace_name: 'Acme' },
        { user_id: 'admin-1', role: 'admin', email: 'admin@example.com', workspace_name: 'Acme' },
        {
          user_id: 'member-1',
          role: 'member',
          email: 'member@example.com',
          workspace_name: 'Acme',
        },
        { user_id: 'admin-2', role: 'admin', email: null, workspace_name: 'Acme' },
      ];
    }
    return [];
  });
  const execute = vi.fn(async () => 1);
  return { db: { query, execute } as unknown as DatabaseAdapter, query, execute };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sendSpendAlertEmail.mockResolvedValue({ delivered: true, providerMessageId: 'msg' });
});

describe('dueSpendAlertKind', () => {
  it('announces nothing for an unconfigured or off limit', () => {
    expect(dueSpendAlertKind(state({ configured: false }))).toBeNull();
    expect(dueSpendAlertKind(state({ enforcement: 'off' }))).toBeNull();
    expect(dueSpendAlertKind(state({ overThreshold: false }))).toBeNull();
  });

  it('prefers the cap over the threshold once both are crossed', () => {
    expect(dueSpendAlertKind(state())).toBe('threshold');
    expect(dueSpendAlertKind(state({ overCap: true, enforcement: 'block' }))).toBe('cap');
  });
});

describe('dispatchSpendAlertIfDue', () => {
  it('emails owners and admins once, audits the crossing and records the delivery', async () => {
    const h = harness();

    const outcome = await dispatchSpendAlertIfDue(ORG, state(), h.db);

    expect(outcome).toEqual({ dispatched: true, kind: 'threshold', recipientsNotified: 2 });
    const recipients = mocks.sendSpendAlertEmail.mock.calls.map(
      (call) => (call as unknown as [{ to: string }])[0].to,
    );
    expect(recipients.sort()).toEqual(['admin@example.com', 'owner@example.com']);
    expect((mocks.sendSpendAlertEmail.mock.calls[0] as unknown as [unknown])[0]).toMatchObject({
      workspaceName: 'Acme',
      spent: formatCredits(17_000),
      cap: formatCredits(20_000),
      thresholdPct: 80,
    });
    const email = (
      mocks.sendSpendAlertEmail.mock.calls[0] as unknown as [Record<string, unknown>]
    )[0];
    expect(JSON.stringify(email)).not.toContain('$');
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: ORG,
        eventType: 'spend_cap_exceeded',
        detail: expect.objectContaining({ status: 'threshold_reached', scope: 'notify' }),
      }),
    );
    expect(h.execute).toHaveBeenCalledWith(expect.stringContaining('set recipients_notified'), [
      ORG,
      '2026-09-01',
      'threshold',
      2,
    ]);
  });

  it('writes an in-app notice for every owner and admin, including one with no email on file', async () => {
    const h = harness();
    await dispatchSpendAlertIfDue(ORG, state({ overCap: true, enforcement: 'block' }), h.db);

    const calls = mocks.recordNotification.mock.calls as unknown as Array<
      [unknown, { userId: string; category: string; severity: string; dedupeKey: string }]
    >;
    expect(calls.map(([, notice]) => notice.userId).sort()).toEqual([
      'admin-1',
      'admin-2',
      'owner-1',
    ]);
    expect(calls[0]![1]).toMatchObject({
      category: 'billing',
      severity: 'error',
      dedupeKey: `spend-alert:${ORG}:2026-09-01:cap`,
    });
  });

  it('warns in the app that a blocking limit will refuse requests', async () => {
    const h = harness();
    await dispatchSpendAlertIfDue(ORG, state({ enforcement: 'block' }), h.db);

    const calls = mocks.recordNotification.mock.calls as unknown as Array<
      [unknown, { message: string }]
    >;
    expect(calls[0]![1].message).toBe(
      "Members' cloud requests will be refused when the limit is reached.",
    );
  });

  it('keys the send on workspace, month, kind and recipient so a retry cannot double-send', async () => {
    const h = harness();
    await dispatchSpendAlertIfDue(ORG, state({ overCap: true, enforcement: 'block' }), h.db);

    const keys = mocks.sendSpendAlertEmail.mock.calls.map(
      (call) => (call as unknown as [{ idempotencyKey: string }])[0].idempotencyKey,
    );
    expect(keys).toContain(`spend-alert:${ORG}:2026-09-01:cap:owner-1`);
  });

  it('sends nothing when the crossing was already announced this month', async () => {
    const h = harness({ alreadySent: true });

    const outcome = await dispatchSpendAlertIfDue(ORG, state(), h.db);

    expect(outcome).toEqual({ dispatched: false, reason: 'already_sent' });
    expect(mocks.sendSpendAlertEmail).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
    expect(mocks.recordNotification).not.toHaveBeenCalled();
  });

  it('claims nothing when no crossing is due', async () => {
    const h = harness();

    const outcome = await dispatchSpendAlertIfDue(ORG, state({ overThreshold: false }), h.db);

    expect(outcome).toEqual({ dispatched: false, reason: 'not_due' });
    expect(h.query).not.toHaveBeenCalled();
  });

  it('counts only delivered emails', async () => {
    mocks.sendSpendAlertEmail.mockResolvedValueOnce({
      delivered: false,
      reason: 'not_configured',
      detail: 'x',
    } as never);
    const h = harness();

    const outcome = await dispatchSpendAlertIfDue(ORG, state(), h.db);

    expect(outcome).toMatchObject({ dispatched: true, recipientsNotified: 1 });
  });

  it('only notifies active members', async () => {
    const h = harness();

    await dispatchSpendAlertIfDue(ORG, state(), h.db);

    const membersQuery = h.query.mock.calls
      .map(([sql]) => sql)
      .find((sql) => sql.includes('from public.organization_members'));
    expect(membersQuery).toContain("m.status = 'active'");
  });

  it('releases the claim when the recipient lookup fails so a later evaluation can retry', async () => {
    const h = harness({ membersFail: true });

    await expect(dispatchSpendAlertIfDue(ORG, state(), h.db)).rejects.toThrow(
      'database unavailable',
    );

    expect(h.execute).toHaveBeenCalledWith(
      expect.stringContaining('delete from public.organization_spend_alerts'),
      [ORG, '2026-09-01', 'threshold'],
    );
  });

  it('releases the claim when an email fails for a retryable reason', async () => {
    mocks.sendSpendAlertEmail.mockResolvedValueOnce({
      delivered: false,
      reason: 'network',
      detail: 'reset',
      retryable: true,
    } as never);
    const h = harness();

    const outcome = await dispatchSpendAlertIfDue(ORG, state(), h.db);

    expect(outcome).toMatchObject({ dispatched: true, recipientsNotified: 1 });
    expect(h.execute).toHaveBeenCalledWith(
      expect.stringContaining('delete from public.organization_spend_alerts'),
      [ORG, '2026-09-01', 'threshold'],
    );
  });

  it('keeps the claim when no email transport is configured', async () => {
    mocks.sendSpendAlertEmail.mockResolvedValue({
      delivered: false,
      reason: 'not_configured',
      detail: 'x',
    } as never);
    const h = harness();

    await dispatchSpendAlertIfDue(ORG, state(), h.db);

    expect(h.execute).not.toHaveBeenCalledWith(
      expect.stringContaining('delete from public.organization_spend_alerts'),
      expect.anything(),
    );
  });
});

describe('announceSpendCeilingCrossings', () => {
  function ceilingHarness(crossings: Array<Record<string, unknown>>) {
    const h = harness();
    const base = h.query.getMockImplementation()!;
    h.query.mockImplementation((async (sql: string) => {
      if (sql.includes('update public.organization_spend_ceiling_alerts')) return crossings;
      return base(sql);
    }) as typeof base);
    return h;
  }

  it('announces nothing when the hook recorded no unannounced crossing', async () => {
    const h = ceilingHarness([]);

    expect(await announceSpendCeilingCrossings(ORG, h.db)).toBe(0);
    expect(mocks.recordNotification).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('claims each crossing and tells every owner and admin, never a plain member', async () => {
    const h = ceilingHarness([
      {
        threshold_pct: 80,
        period_start: '2026-11-01',
        billing_state: 'active',
        ceiling_source: 'contract',
        ceiling_microusd: '100000000',
        used_microusd: '85000000',
      },
      {
        threshold_pct: 100,
        period_start: '2026-11-01',
        billing_state: 'active',
        ceiling_source: 'contract',
        ceiling_microusd: '100000000',
        used_microusd: '99000000',
      },
    ]);

    expect(await announceSpendCeilingCrossings(ORG, h.db)).toBe(2);

    const claim = String(h.query.mock.calls[0]?.[0]);
    expect(claim).toContain('set notified_at = now()');
    expect(claim).toContain('notified_at is null');
    const notified = mocks.recordNotification.mock.calls.map(
      (call) =>
        (call as unknown as [unknown, { userId: string; dedupeKey: string; severity: string }])[1],
    );
    expect(notified.map((entry) => entry.userId).sort()).toEqual(
      ['admin-1', 'admin-1', 'admin-2', 'admin-2', 'owner-1', 'owner-1'].sort(),
    );
    expect(
      notified.some((entry) => entry.dedupeKey === `spend-ceiling:${ORG}:2026-11-01:100`),
    ).toBe(true);
    expect(notified.filter((entry) => entry.severity === 'error')).toHaveLength(3);
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(2);
  });
});
