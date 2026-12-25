import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type TypesModule = typeof import('@agiworkforce/types');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));

const scopedDb = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn() }));
const ownerDb = vi.hoisted(() => vi.fn());
const getUserScopedDb = vi.hoisted(() =>
  vi.fn(async () => ({ db: scopedDb, userId: 'user_123', organizationId: null })),
);
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: ownerDb }));

const IMAGE_OPTIONS = [
  { model_id: 'image-runnable', name: 'Runnable Image', runnable: true },
  {
    model_id: 'image-blocked',
    name: 'Blocked Image',
    runnable: false,
    reason: "This model isn't available right now.",
  },
];
const VIDEO_OPTIONS = [{ model_id: 'video-runnable', name: 'Runnable Video', runnable: true }];
vi.mock('../media-model-options', () => ({
  mediaModelOptionsForAccount: vi.fn(async () => ({ image: IMAGE_OPTIONS, video: VIDEO_OPTIONS })),
}));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  findRoutingSlotModel: () => 'video-runnable',
  getModelMetadataById: (id: string) =>
    id === 'video-runnable' ? { id, name: 'Runnable Video' } : undefined,
}));
vi.mock('@/app/api/media/image/lib/image-model-choice', async (importOriginal) => ({
  ...(await importOriginal<ImageModelChoiceModule>()),
  resolveImageModelChoice: vi.fn(() => ({
    ok: true,
    provider: 'google',
    model: { id: 'image-runnable', name: 'Runnable Image' },
    source: 'automatic',
  })),
}));

import { GET, PUT } from '../route';
import { GET as GET_MEDIA_MODELS } from '../media-models/route';

type ImageModelChoiceModule = typeof import('@/app/api/media/image/lib/image-model-choice');

function jsonRequest(body: unknown): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/me/routing-preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('routing-preferences route reads and writes under row-level security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserScopedDb.mockResolvedValue({ db: scopedDb, userId: 'user_123', organizationId: null });
    scopedDb.execute.mockResolvedValue(1);
  });

  it('GET reads routing_preferences through the policy-scoped client', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: { us_only: true } }]);

    const response = await GET(
      new NextRequest('https://agiworkforce.com/api/me/routing-preferences'),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ us_only: true });
    expect(getUserScopedDb).toHaveBeenCalledWith(expect.anything(), {
      resolveOrganization: false,
    });
    expect(scopedDb.query).toHaveBeenCalledWith(
      'select routing_preferences from profiles where id = $1 limit 1',
      ['user_123'],
    );
    expect(ownerDb).not.toHaveBeenCalled();
  });

  it('GET drops only an invalid stored field and keeps us_only', async () => {
    scopedDb.query.mockResolvedValue([
      { routing_preferences: { us_only: true, geo_overlay: 'mars', legacy: 1 } },
    ]);

    const response = await GET(
      new NextRequest('https://agiworkforce.com/api/me/routing-preferences'),
    );

    expect(await response.json()).toEqual({ us_only: true });
  });

  it('GET propagates scoped read failure without falling back to the owner client', async () => {
    scopedDb.query.mockRejectedValueOnce(new Error('scoped read unavailable'));

    const response = await GET(
      new NextRequest('https://agiworkforce.com/api/me/routing-preferences'),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual(expect.objectContaining({ error: expect.any(Object) }));
    expect(scopedDb.query).toHaveBeenCalledWith(
      'select routing_preferences from profiles where id = $1 limit 1',
      ['user_123'],
    );
    expect(scopedDb.execute).not.toHaveBeenCalled();
    expect(ownerDb).not.toHaveBeenCalled();
  });

  it('PUT writes routing_preferences through the policy-scoped client', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: {} }]);
    const response = await PUT(jsonRequest({ us_only: true }));

    expect(response.status).toBe(200);
    expect(getUserScopedDb).toHaveBeenCalledWith(expect.anything(), {
      resolveOrganization: false,
    });
    expect(scopedDb.execute).toHaveBeenCalledWith(
      'update profiles set routing_preferences = $1::jsonb, updated_at = now() where id = $2',
      [JSON.stringify({ us_only: true }), 'user_123'],
    );
    expect(ownerDb).not.toHaveBeenCalled();
  });

  it('PUT saves a runnable image model', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: {} }]);
    const response = await PUT(jsonRequest({ us_only: true, image_model: 'image-runnable' }));

    expect(response.status).toBe(200);
    expect(scopedDb.execute).toHaveBeenCalledWith(expect.any(String), [
      JSON.stringify({ us_only: true, image_model: 'image-runnable' }),
      'user_123',
    ]);
  });

  it('PUT refuses an image model the account cannot run, with its reason', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: {} }]);
    const response = await PUT(jsonRequest({ image_model: 'image-blocked' }));

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain("isn't available right now");
    expect(scopedDb.execute).not.toHaveBeenCalled();
  });

  it('PUT refuses a model id that is not an image model at all', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: {} }]);
    const response = await PUT(jsonRequest({ image_model: 'some-chat-model' }));

    expect(response.status).toBe(400);
    expect(scopedDb.execute).not.toHaveBeenCalled();
  });

  it('PUT keeps a saved model that went stale when another setting is written', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: { image_model: 'image-blocked' } }]);
    const response = await PUT(jsonRequest({ us_only: true, image_model: 'image-blocked' }));

    expect(response.status).toBe(200);
  });

  it('PUT with a null image model goes back to Automatic', async () => {
    scopedDb.query.mockResolvedValue([
      { routing_preferences: { us_only: true, image_model: 'image-runnable' } },
    ]);
    await PUT(jsonRequest({ image_model: null }));

    expect(scopedDb.execute).toHaveBeenCalledWith(expect.any(String), [
      JSON.stringify({ us_only: true }),
      'user_123',
    ]);
  });

  it('PUT merges a partial update, so another setting cannot wipe the media choices', async () => {
    scopedDb.query.mockResolvedValue([
      {
        routing_preferences: { image_model: 'image-runnable', video_model: 'video-runnable' },
      },
    ]);
    await PUT(jsonRequest({ us_only: true }));

    expect(scopedDb.execute).toHaveBeenCalledWith(expect.any(String), [
      JSON.stringify({
        image_model: 'image-runnable',
        video_model: 'video-runnable',
        us_only: true,
      }),
      'user_123',
    ]);
  });

  it('PUT saves a runnable video model and refuses one the account cannot run', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: {} }]);
    expect((await PUT(jsonRequest({ video_model: 'video-runnable' }))).status).toBe(200);
    expect((await PUT(jsonRequest({ video_model: 'some-other-video' }))).status).toBe(400);
  });

  it('lists image and video models with reasons, and what Automatic is for each', async () => {
    scopedDb.query.mockResolvedValue([{ routing_preferences: {} }]);
    const body = await (
      await GET_MEDIA_MODELS(
        new NextRequest('https://agiworkforce.com/api/me/routing-preferences/media-models'),
      )
    ).json();

    expect(body).toEqual({
      image: {
        automatic: { model_id: 'image-runnable', name: 'Runnable Image' },
        options: IMAGE_OPTIONS,
      },
      video: {
        automatic: { model_id: 'video-runnable', name: 'Runnable Video' },
        options: VIDEO_OPTIONS,
      },
    });
  });

  it('says in one line when a saved model can no longer run', async () => {
    scopedDb.query.mockResolvedValue([
      { routing_preferences: { image_model: 'image-blocked', video_model: 'video-retired' } },
    ]);
    const body = await (
      await GET_MEDIA_MODELS(
        new NextRequest('https://agiworkforce.com/api/me/routing-preferences/media-models'),
      )
    ).json();

    expect(body.image.notice).toBe("Blocked Image isn't available, so Automatic is used.");
    expect(body.video.notice).toBe("Your saved video model isn't available, so Automatic is used.");
  });
});
