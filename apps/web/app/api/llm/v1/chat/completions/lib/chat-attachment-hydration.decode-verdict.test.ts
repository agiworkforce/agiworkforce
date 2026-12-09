import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const store = vi.hoisted(() => {
  const values = new Map<string, unknown>();
  return {
    values,
    get: vi.fn(async (key: string) => values.get(key) ?? null),
    set: vi.fn(async (key: string, value: unknown, _options?: { ttlSeconds: number }) => {
      values.set(key, value);
      return true;
    }),
  };
});
const storeAvailable = vi.hoisted(() => ({ value: true }));

function firstStoredCall(): [string, unknown, { ttlSeconds: number } | undefined] {
  const call = store.set.mock.calls[0];
  if (!call) throw new Error('the verdict was never stored');
  return [call[0], call[1], call[2]];
}

vi.mock('@/lib/server/key-value', () => ({
  getKeyValueStore: () => (storeAvailable.value ? store : null),
}));

import { rememberedImageDecodeVerdict } from './chat-attachment-hydration';

async function picture(): Promise<Buffer> {
  return sharp({
    create: { width: 40, height: 30, channels: 3, background: { r: 200, g: 10, b: 10 } },
  })
    .png()
    .toBuffer();
}

describe('a stored picture is fully decoded once, not on every turn that replays it', () => {
  beforeEach(() => {
    store.values.clear();
    store.get.mockClear();
    store.set.mockClear();
    storeAvailable.value = true;
  });

  it('decodes on first send and keeps the verdict, keyed without the owner or the bytes', async () => {
    const data = await picture();
    const verdict = await rememberedImageDecodeVerdict({
      assetId: 'asset-1',
      pathname: 'users/user-1/chat/drawing.png',
      data,
    });

    expect(verdict).toBe('intact');
    expect(store.set).toHaveBeenCalledTimes(1);
    const [key, value, options] = firstStoredCall();
    expect(value).toBe('intact');
    expect(options).toEqual({ ttlSeconds: 30 * 24 * 60 * 60 });
    expect(key).toContain('asset-1');
    expect(key).not.toContain('user-1');
  });

  it('answers a later turn from the kept verdict without decoding again', async () => {
    // Bytes that would decode as unreadable: only a kept verdict can say otherwise.
    const notAPicture = Buffer.from('not a picture');
    const input = { assetId: 'asset-2', pathname: 'p', data: notAPicture };
    await rememberedImageDecodeVerdict(input);
    const [key] = firstStoredCall();
    store.values.set(key, 'intact');
    store.set.mockClear();

    expect(await rememberedImageDecodeVerdict(input)).toBe('intact');
    expect(store.set).not.toHaveBeenCalled();
  });

  it('ignores a kept value that is not a verdict and decodes again', async () => {
    const input = { assetId: 'asset-3', pathname: 'p', data: Buffer.from('not a picture') };
    await rememberedImageDecodeVerdict(input);
    const [key] = firstStoredCall();
    store.values.set(key, 'trust me');

    expect(await rememberedImageDecodeVerdict(input)).toBe('unreadable');
  });

  it('still decodes every time when no store is configured', async () => {
    storeAvailable.value = false;
    expect(
      await rememberedImageDecodeVerdict({
        assetId: 'asset-4',
        pathname: 'p',
        data: Buffer.from('not a picture'),
      }),
    ).toBe('unreadable');
  });
});
