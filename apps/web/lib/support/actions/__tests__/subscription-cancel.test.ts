import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type ConversationModule = typeof import('@/lib/support/conversation');
type RecorderModule = typeof import('@/lib/support/tools/recorder');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StripeClientModule = typeof import('@/lib/server/stripe-client');

const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(),
  update: vi.fn(),
  schedule: vi.fn(),
  release: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(),
}));
vi.mock('@/lib/support/conversation', async (importOriginal) => ({
  ...(await importOriginal<ConversationModule>()),
  appendConversationEvent: vi.fn(),
}));
vi.mock('@/lib/support/tools/recorder', async (importOriginal) => ({
  ...(await importOriginal<RecorderModule>()),
  recordCustomerActionRun: vi.fn(),
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClientOrNull: () => ({
    subscriptions: { retrieve: mocks.retrieve, update: mocks.update },
    subscriptionSchedules: { retrieve: mocks.schedule, release: mocks.release },
  }),
}));

const { cancelAtPeriodEndAction } = await import('../subscription');

const PHASES = [
  { start_date: 100, end_date: 200, items: [] },
  { start_date: 200, end_date: 300, items: [] },
];

function cancel() {
  return cancelAtPeriodEndAction.execute(
    {
      db: { execute: vi.fn(async () => 1) } as unknown as DatabaseAdapter,
      userId: 'user_1',
      conversationId: '11111111-1111-4111-8111-111111111111',
      proposalId: 'proposal_1',
    } as unknown as Parameters<typeof cancelAtPeriodEndAction.execute>[0],
    {},
    {
      summary: '',
      effects: [],
      facts: [],
      reversible: true,
      expectation: {
        subscriptionId: 'sub_live1',
        plan: 'premium',
        periodEnd: '2027-01-10T00:00:00.000Z',
      },
    },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  let ending = false;
  let schedule: string | null = 'sub_sched_1';
  mocks.release.mockImplementation(async () => {
    schedule = null;
  });
  mocks.retrieve.mockImplementation(async () => ({
    id: 'sub_live1',
    schedule,
    cancel_at_period_end: ending,
    cancel_at: null,
    canceled_at: null,
  }));
  mocks.update.mockImplementation(async (id: string) => {
    if (schedule) throw new Error('The subscription is managed by a subscription schedule');
    ending = true;
    return { id };
  });
});

describe('support cancellation of a plan that a schedule moved', () => {
  it('frees the plan from a downgrade that has taken effect, then stops its renewal', async () => {
    mocks.schedule.mockResolvedValue({
      id: 'sub_sched_1',
      status: 'active',
      end_behavior: 'release',
      current_phase: { start_date: 200, end_date: 300 },
      phases: PHASES,
    });

    await expect(cancel()).resolves.toMatchObject({ outcome: 'ok' });

    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when a plan change was scheduled after the offer', async () => {
    mocks.schedule.mockResolvedValue({
      id: 'sub_sched_1',
      status: 'active',
      end_behavior: 'release',
      current_phase: { start_date: 100, end_date: 200 },
      phases: PHASES,
    });

    await expect(cancel()).rejects.toMatchObject({ code: 'SUPPORT_ACTION_PROPOSAL_SPENT' });

    expect(mocks.release).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
