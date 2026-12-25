import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  markers: new Map<string, string>(),
  storeFails: false,
}));

vi.mock('@/lib/support/handoff/resend-client', () => ({ sendSupportEmail: mocks.send }));
vi.mock('@/lib/support/handoff/config', () => ({
  getHandoffConfig: () => ({ fallbackEmail: 'billing-incidents@example.com' }),
}));
vi.mock('@/lib/server/key-value', () => ({
  getKeyValueStore: () => ({
    set: async (key: string, value: string, options: { onlyIfAbsent?: boolean }) => {
      if (mocks.storeFails) throw new Error('store unavailable');
      if (options.onlyIfAbsent && mocks.markers.has(key)) return false;
      mocks.markers.set(key, value);
      return true;
    },
    delete: async (key: string) => mocks.markers.delete(key),
  }),
}));

const { alertRemovedPlanCharge } = await import('../billing-removed-plan-alert');

const CHARGE = { stripeSubscriptionId: 'sub_removed', stripePriceId: 'price_1', userId: 'user_1' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.markers.clear();
  mocks.storeFails = false;
  mocks.send.mockResolvedValue({ delivered: true, providerMessageId: 'msg_1' });
});

describe('alertRemovedPlanCharge', () => {
  it('writes to the billing incident mailbox once however often the subscription renews', async () => {
    await alertRemovedPlanCharge(CHARGE);
    await alertRemovedPlanCharge(CHARGE);
    await alertRemovedPlanCharge(CHARGE);

    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'billing-incidents@example.com',
        idempotencyKey: 'removed-plan-charge:sub_removed',
        text: expect.stringContaining('refund the charge'),
      }),
    );
  });

  it('raises one alert for each subscription', async () => {
    await alertRemovedPlanCharge(CHARGE);
    await alertRemovedPlanCharge({ ...CHARGE, stripeSubscriptionId: 'sub_other' });

    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it('raises the alert again on the next event when it reached no one', async () => {
    mocks.send.mockResolvedValueOnce({ delivered: false, reason: 'rejected' });
    await alertRemovedPlanCharge(CHARGE);
    mocks.send.mockRejectedValueOnce(new Error('mail provider unavailable'));
    await expect(alertRemovedPlanCharge(CHARGE)).resolves.toBeUndefined();
    await alertRemovedPlanCharge(CHARGE);
    await alertRemovedPlanCharge(CHARGE);

    expect(mocks.send).toHaveBeenCalledTimes(3);
  });

  it('still tells the operator when the marker store is down', async () => {
    mocks.storeFails = true;
    await alertRemovedPlanCharge(CHARGE);

    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
});
