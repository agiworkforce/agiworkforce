import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  resolveEntitledPlanTier: vi.fn(),
  beginFreeTrialRequest: vi.fn(),
  settleFreeTrialRequest: vi.fn(),
}));

vi.mock('@/lib/services/entitlement-resolution', () => ({
  resolveEntitledPlanTier: mocks.resolveEntitledPlanTier,
}));
vi.mock('@/lib/services/free-trial-service', () => ({
  isFreePlanTier: (tier: string) => tier === 'free',
  beginFreeTrialRequest: mocks.beginFreeTrialRequest,
  settleFreeTrialRequest: mocks.settleFreeTrialRequest,
}));

import { holdPlacePhoto } from './place-photo-budget';

const RESERVATION = { kind: 'free_trial', userId: 'user-1', fundingClass: 'public_free' };
const input = {
  db: {} as never,
  userId: 'user-1',
  provider: 'google_places',
  microusd: 7_000,
  networkId: 'ip:203.0.113.7',
};

describe('holdPlacePhoto', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveEntitledPlanTier.mockResolvedValue('free');
    mocks.beginFreeTrialRequest.mockResolvedValue({ ok: true, reservation: RESERVATION });
    mocks.settleFreeTrialRequest.mockResolvedValue(7_000);
  });

  it('holds each photo for a Free account under its own id, as places spend', async () => {
    const hold = await holdPlacePhoto(input);
    await holdPlacePhoto(input);

    expect(hold?.fundingClass).toBe('public_free');
    expect(mocks.beginFreeTrialRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        estimatedMicrousd: 7_000,
        feature: 'places',
        networkId: 'ip:203.0.113.7',
      }),
    );
    const ids = mocks.beginFreeTrialRequest.mock.calls.map(([call]) => call.requestId);
    expect(new Set(ids).size).toBe(2);
  });

  it('charges the windows only for a photo that was delivered', async () => {
    const hold = await holdPlacePhoto(input);
    await hold?.settle(true);
    await hold?.settle(false);

    expect(mocks.settleFreeTrialRequest.mock.calls.map(([call]) => call)).toEqual([
      {
        reservation: RESERVATION,
        outcome: 'completed',
        cost: { tokenMicrousd: 0, toolMicrousd: 7_000 },
      },
      {
        reservation: RESERVATION,
        outcome: 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: 0 },
      },
    ]);
  });

  it('says when the settlement could not be written', async () => {
    const hold = await holdPlacePhoto(input);
    await expect(hold?.settle(true)).resolves.toBe(true);
    mocks.settleFreeTrialRequest.mockResolvedValueOnce(null);
    await expect(hold?.settle(true)).resolves.toBe(false);
  });

  it('refuses the photo when the windows or the shared budget are spent', async () => {
    for (const code of ['budget_reached', 'program_refused']) {
      mocks.beginFreeTrialRequest.mockResolvedValueOnce({ ok: false, code });
      await expect(holdPlacePhoto(input)).resolves.toBeNull();
    }
  });

  it('holds nothing for a paid plan', async () => {
    mocks.resolveEntitledPlanTier.mockResolvedValue('premium');
    const hold = await holdPlacePhoto(input);
    await hold?.settle(true);

    expect(hold?.fundingClass).toBeNull();
    expect(mocks.beginFreeTrialRequest).not.toHaveBeenCalled();
    expect(mocks.settleFreeTrialRequest).not.toHaveBeenCalled();
  });
});
