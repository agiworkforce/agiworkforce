import { describe, expect, it, vi } from 'vitest';
import { MANAGED_MEDIA_IMAGE_REF_MAX_BYTES } from '@agiworkforce/cloud-contracts';
import { payloadCeilingBytes } from '@/lib/payload-ceiling';
import {
  MEDIA_IMAGE_TOO_LARGE_MESSAGE,
  asImageFile,
  inlineImageBudget,
  readImageAsBase64,
  toMediaImageRefs,
  type MediaImageTransport,
} from './media-image-refs';

const IMAGE_PATH = '/api/media/image/generate';

function image(bytes: number, type = 'image/png'): Blob {
  return new Blob([new Uint8Array(bytes)], { type });
}

function transport(): MediaImageTransport & {
  encode: ReturnType<typeof vi.fn>;
  upload: ReturnType<typeof vi.fn>;
} {
  let next = 0;
  return {
    encode: vi.fn(async (blob: Blob) => `inline-${blob.size}`),
    upload: vi.fn(async (blobs: readonly Blob[]) => blobs.map(() => `asset-${next++}`)),
  };
}

describe('inlineImageBudget', () => {
  it('stays under the body ceiling of every route the fields are sent to', () => {
    const budget = inlineImageBudget([IMAGE_PATH, '/api/media/image/retry']);
    expect(budget).toBeGreaterThan(0);
    expect(budget).toBeLessThan(payloadCeilingBytes(IMAGE_PATH));
    expect(budget).toBeLessThan(payloadCeilingBytes('/api/media/image/retry'));
  });
});

describe('toMediaImageRefs', () => {
  it('keeps images that fit the body inline and uploads nothing', async () => {
    const io = transport();
    const refs = await toMediaImageRefs([image(10), image(20)], [IMAGE_PATH], io);
    expect(refs).toEqual([{ b64_json: 'inline-10' }, { b64_json: 'inline-20' }]);
    expect(io.upload).not.toHaveBeenCalled();
  });

  it('uploads an image whose base64 alone exceeds the body and sends it as asset_id', async () => {
    const io = transport();
    const large = image(Math.ceil(payloadCeilingBytes(IMAGE_PATH) * 0.8));
    const refs = await toMediaImageRefs([large], [IMAGE_PATH], io);
    expect(refs).toEqual([{ asset_id: 'asset-0' }]);
    expect(io.upload).toHaveBeenCalledWith([large]);
    expect(io.encode).not.toHaveBeenCalled();
  });

  it('inlines the smallest images first and uploads the rest when together they overflow', async () => {
    const io = transport();
    const budget = inlineImageBudget([IMAGE_PATH]);
    const big = image(Math.floor(budget * 0.6));
    const small = image(10);
    const medium = image(Math.floor(budget * 0.25));
    const refs = await toMediaImageRefs([big, small, medium], [IMAGE_PATH], io);
    expect(refs).toEqual([
      { asset_id: 'asset-0' },
      { b64_json: 'inline-10' },
      { b64_json: `inline-${medium.size}` },
    ]);
  });

  it('counts references already inline against the budget and passes them through', async () => {
    const io = transport();
    const inline = { b64_json: 'x'.repeat(inlineImageBudget([IMAGE_PATH])) };
    const stored = { asset_id: '22222222-2222-4222-8222-222222222222' };
    const blob = image(10);
    const refs = await toMediaImageRefs([inline, stored, blob], [IMAGE_PATH], io);
    expect(refs).toEqual([inline, stored, { asset_id: 'asset-0' }]);
  });

  it('sends one image used twice once', async () => {
    const io = transport();
    const large = image(payloadCeilingBytes(IMAGE_PATH));
    const refs = await toMediaImageRefs([large, large], [IMAGE_PATH], io);
    expect(refs).toEqual([{ asset_id: 'asset-0' }, { asset_id: 'asset-0' }]);
    expect(io.upload).toHaveBeenCalledWith([large]);
  });

  it('refuses an image over the per-image limit before uploading anything', async () => {
    const io = transport();
    await expect(
      toMediaImageRefs([image(MANAGED_MEDIA_IMAGE_REF_MAX_BYTES + 1)], [IMAGE_PATH], io),
    ).rejects.toThrow(MEDIA_IMAGE_TOO_LARGE_MESSAGE);
    expect(io.upload).not.toHaveBeenCalled();
  });

  it('fails closed when the upload returns fewer assets than it was given', async () => {
    const io = transport();
    io.upload.mockResolvedValueOnce([]);
    await expect(
      toMediaImageRefs([image(payloadCeilingBytes(IMAGE_PATH))], [IMAGE_PATH], io),
    ).rejects.toThrow(/could not be uploaded/);
  });
});

describe('readImageAsBase64', () => {
  it('returns the bytes without the data URL prefix', async () => {
    await expect(readImageAsBase64(image(3))).resolves.toBe('AAAA');
  });
});

describe('asImageFile', () => {
  it('names an image drawn in the page by its type and keeps a file as it is', () => {
    const drawn = asImageFile(image(3, 'image/jpeg'));
    expect(drawn.name).toBe('image.jpg');
    expect(drawn.type).toBe('image/jpeg');
    const file = new File([new Uint8Array(3)], 'photo.webp', { type: 'image/webp' });
    expect(asImageFile(file)).toBe(file);
  });
});
