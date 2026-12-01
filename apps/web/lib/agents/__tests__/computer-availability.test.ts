import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { CLOUD_COMPUTER_PLAN_TIERS } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const { readCloudComputerAvailability } = await import('../computer-availability');

const db = {} as DatabaseAdapter;
const COMPUTER_PLAN = CLOUD_COMPUTER_PLAN_TIERS[0] as string;

describe('readCloudComputerAvailability', () => {
  it('offers the computer when the host is set up, the plan includes it and the flag admits the account', async () => {
    const readAllowed = vi.fn(async () => true);
    await expect(
      readCloudComputerAvailability(db, 'user_1', {
        available: () => true,
        planTier: async () => COMPUTER_PLAN,
        readAllowed,
      }),
    ).resolves.toBe(true);
    expect(readAllowed).toHaveBeenCalledWith('user_1', COMPUTER_PLAN);
  });

  it('does not offer it while the flag is off for the account', async () => {
    await expect(
      readCloudComputerAvailability(db, 'user_1', {
        available: () => true,
        planTier: async () => COMPUTER_PLAN,
        readAllowed: async () => false,
      }),
    ).resolves.toBe(false);
  });

  it('does not offer it on a plan without it, without reading the flag', async () => {
    const readAllowed = vi.fn(async () => true);
    await expect(
      readCloudComputerAvailability(db, 'user_1', {
        available: () => true,
        planTier: async () => 'free',
        readAllowed,
      }),
    ).resolves.toBe(false);
    expect(readAllowed).not.toHaveBeenCalled();
  });

  it('does not offer it when the host is not configured or the plan cannot be read', async () => {
    await expect(
      readCloudComputerAvailability(db, 'user_1', { available: () => false }),
    ).resolves.toBe(false);
    await expect(
      readCloudComputerAvailability(db, 'user_1', {
        available: () => true,
        planTier: async () => {
          throw new Error('seat lookup failed');
        },
      }),
    ).resolves.toBe(false);
  });
});
