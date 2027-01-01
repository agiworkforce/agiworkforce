import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ManagedMediaModelAvailabilityResponseSchema } from '@agiworkforce/cloud-contracts';
import { findRoutingSlotModel } from '@agiworkforce/types';
import { createError } from '@/lib/errors';

const mocks = vi.hoisted(() => ({
  authUser: vi.fn(),
  rateLimit: vi.fn(),
  resolveAvailability: vi.fn(),
  chosen: vi.fn(),
  saved: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', () => ({ getClerkAuthUser: mocks.authUser }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mocks.rateLimit }));
vi.mock('@/lib/services/media-model-availability-service', () => ({
  resolveMediaModelAvailability: mocks.resolveAvailability,
}));
vi.mock('@/lib/server/platform-services', () => ({ chosenMediaModel: mocks.chosen }));
vi.mock('@/lib/services/user-routing-preferences', () => ({
  resolveUserMediaModelPreferences: mocks.saved,
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import { GET } from './route';

const CLIENT_ORIGIN = 'https://agiworkforce.com';

const validAvailability = {
  catalog_version: 'fixture-v1',
  image_storage_configured: true,
  video_storage_configured: true,
  checked_at: '2026-08-09T12:00:00.000Z',
  models: [
    {
      model_id: 'catalog-image-fixture',
      name: 'Catalog image fixture',
      kind: 'image',
      provider: 'google',
      state: 'enabled',
    },
  ],
};

function request(): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/media/availability', {
    headers: { origin: CLIENT_ORIGIN },
  });
}

function expectCrossSurfaceNoStore(response: Response): void {
  expect(response.headers.get('access-control-allow-origin')).toBe(CLIENT_ORIGIN);
  expect(response.headers.get('access-control-allow-credentials')).toBe('true');
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
}

describe('GET /api/media/availability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('ALLOWED_ORIGINS', CLIENT_ORIGIN);
    mocks.authUser.mockResolvedValue({ userId: 'user-fixture' });
    mocks.rateLimit.mockResolvedValue(null);
    mocks.resolveAvailability.mockReturnValue(validAvailability);
    mocks.chosen.mockResolvedValue(null);
    mocks.saved.mockResolvedValue({ imageModel: null, videoModel: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('leads with the person’s saved model, then with the one of the founder’s console', async () => {
    mocks.chosen.mockImplementation(async (kind: string) => `console-${kind}`);
    mocks.saved.mockResolvedValue({ imageModel: 'saved-image', videoModel: null });

    await GET(request());

    expect(mocks.resolveAvailability).toHaveBeenCalledWith(
      {},
      {
        image: ['saved-image', 'console-image', findRoutingSlotModel('image_generation')],
        video: [null, 'console-video', findRoutingSlotModel('video_generation')],
      },
    );
  });

  it('still answers when the saved models cannot be read', async () => {
    mocks.saved.mockRejectedValue(new Error('unreadable'));

    expect((await GET(request())).status).toBe(200);
  });

  it('returns an authenticated response that satisfies the shared contract and is never cached', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(
      ManagedMediaModelAvailabilityResponseSchema.safeParse(await response.json()).success,
    ).toBe(true);
    expectCrossSurfaceNoStore(response);
  });

  it('keeps authentication failures readable by Mobile/Electron and uncached', async () => {
    mocks.authUser.mockRejectedValue(createError.unauthorized());

    const response = await GET(request());

    expect(response.status).toBe(401);
    expectCrossSurfaceNoStore(response);
  });

  it('keeps rate-limit responses readable by Mobile/Electron and uncached', async () => {
    mocks.rateLimit.mockResolvedValue(new Response('slow down', { status: 429 }));

    const response = await GET(request());

    expect(response.status).toBe(429);
    expect(mocks.authUser).not.toHaveBeenCalled();
    expectCrossSurfaceNoStore(response);
  });

  it('keeps service failures readable by Mobile/Electron and uncached', async () => {
    mocks.resolveAvailability.mockImplementation(() => {
      throw createError.serviceUnavailable('availability fixture failed');
    });

    const response = await GET(request());

    expect(response.status).toBe(503);
    expectCrossSurfaceNoStore(response);
  });
});
