import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync, inflateRawSync, inflateSync } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { CHAT_MODEL_IMAGE_ENVELOPE } from '@agiworkforce/cloud-contracts';

vi.mock('server-only', () => ({}));

import {
  MODEL_IMAGE_MAX_INPUT_PIXELS,
  ModelImageUnreadableError,
  checkModelImageDecode,
  prepareModelImage,
} from './model-image';
import {
  IDAT_DATA_OFFSET,
  damagedIdatPng,
  pngChunkChecksum,
} from './__fixtures__/damaged-idat-png';

const SMALL_EDGE = { ...CHAT_MODEL_IMAGE_ENVELOPE, maxEdgePixels: 64 };

function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

/**
 * Fixed pixels for the truncation cases. Random noise changes every run, and
 * about one random JPEG in twelve still decodes strictly once its end marker is
 * cut, which made those cases fail at random; seed 1 is one that does not.
 */
function seededNoise(width: number, height: number, seed = 1) {
  const data = Buffer.alloc(width * height * 3);
  let state = seed >>> 0;
  for (let index = 0; index < data.length; index++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    data[index] = state >>> 24;
  }
  return sharp(data, { raw: { width, height, channels: 3 } });
}

function noise(width: number, height: number) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
      noise: { type: 'gaussian', mean: 128, sigma: 60 },
    },
  });
}

/** Opaque red on the left half, fully transparent on the right half. */
function halfTransparent(width: number, height: number): Buffer {
  const pixels = Buffer.alloc(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const at = (row * width + column) * 4;
      if (column < width / 2) pixels.set([255, 0, 0, 255], at);
    }
  }
  return pixels;
}

async function alphaAt(image: Buffer, x: number, y: number): Promise<number> {
  const { data, info } = await sharp(image)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data[(y * info.width + x) * info.channels + 3]!;
}

describe('the picture a model is handed', () => {
  it('sends a photo that already fits every route exactly as it was stored', async () => {
    const photo = await noise(120, 80).jpeg({ quality: 80 }).toBuffer();

    const image = await prepareModelImage(photo, 'photo.jpg');

    expect(image.mimeType).toBe('image/jpeg');
    expect(image.data.equals(photo)).toBe(true);
    expect(image.note).toBeNull();
  });

  it('shrinks a photo past the route byte ceiling until its base64 fits, still a JPEG', async () => {
    const photo = await noise(600, 450).jpeg({ quality: 100 }).toBuffer();
    const envelope = {
      ...CHAT_MODEL_IMAGE_ENVELOPE,
      maxBase64Bytes: Math.floor(base64Length(photo.byteLength) / 3),
    };
    expect(base64Length(photo.byteLength)).toBeGreaterThan(envelope.maxBase64Bytes);

    const image = await prepareModelImage(photo, 'photo.jpg', envelope);

    expect(image.mimeType).toBe('image/jpeg');
    expect(base64Length(image.data.byteLength)).toBeLessThanOrEqual(envelope.maxBase64Bytes);
    const { width, height } = await sharp(image.data).metadata();
    expect(width / height).toBeCloseTo(600 / 450, 1);
  });

  it('takes a 20 MB class photo down to the 5 MB of base64 every route accepts', async () => {
    const photo = await noise(2400, 2400)
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toBuffer();
    expect(base64Length(photo.byteLength)).toBeGreaterThan(
      CHAT_MODEL_IMAGE_ENVELOPE.maxBase64Bytes,
    );

    const image = await prepareModelImage(photo, 'camera.jpg');

    expect(image.mimeType).toBe('image/jpeg');
    expect(base64Length(image.data.byteLength)).toBeLessThanOrEqual(
      CHAT_MODEL_IMAGE_ENVELOPE.maxBase64Bytes,
    );
  }, 30_000);

  it('keeps the transparency of a PNG it has to make smaller', async () => {
    const png = await sharp(halfTransparent(200, 100), {
      raw: { width: 200, height: 100, channels: 4 },
    })
      .png()
      .toBuffer();

    const image = await prepareModelImage(png, 'logo.png', SMALL_EDGE);

    expect(image.mimeType).toBe('image/png');
    const metadata = await sharp(image.data).metadata();
    expect([metadata.width, metadata.height]).toEqual([64, 32]);
    expect(metadata.hasAlpha).toBe(true);
    expect(await alphaAt(image.data, 2, 16)).toBe(255);
    expect(await alphaAt(image.data, 60, 16)).toBe(0);
  });

  it('moves a transparent PNG that cannot fit as a PNG to WebP, which keeps the alpha', async () => {
    const pixels = halfTransparent(256, 256);
    const raw = await noise(256, 256).ensureAlpha().raw().toBuffer();
    for (let index = 3; index < raw.length; index += 4) raw[index] = pixels[index]!;
    const png = await sharp(raw, { raw: { width: 256, height: 256, channels: 4 } })
      .png()
      .toBuffer();
    const envelope = {
      ...CHAT_MODEL_IMAGE_ENVELOPE,
      maxBase64Bytes: base64Length(png.byteLength) - 1,
    };

    const image = await prepareModelImage(png, 'cutout.png', envelope);

    expect(image.mimeType).toBe('image/webp');
    expect(base64Length(image.data.byteLength)).toBeLessThanOrEqual(envelope.maxBase64Bytes);
    expect((await sharp(image.data).metadata()).hasAlpha).toBe(true);
    expect(await alphaAt(image.data, 250, 128)).toBe(0);
  });

  it('shows the model the first frame of an animated GIF, keeps its transparency and says so', async () => {
    const gif = readFileSync(path.join(__dirname, '__fixtures__', 'half-transparent-animated.gif'));
    expect((await sharp(gif).metadata()).pages).toBe(3);

    const image = await prepareModelImage(gif, 'wave.gif');

    expect(image.mimeType).toBe('image/png');
    const metadata = await sharp(image.data).metadata();
    expect([metadata.width, metadata.height]).toEqual([16, 8]);
    expect(await alphaAt(image.data, 1, 4)).toBe(255);
    expect(await alphaAt(image.data, 14, 4)).toBe(0);
    expect(image.note).toBe('[wave.gif is animated; the model is shown its first frame only]');
  });

  it('turns a still GIF into a PNG, since not every route reads GIF', async () => {
    const gif = await sharp(halfTransparent(16, 8), { raw: { width: 16, height: 8, channels: 4 } })
      .gif()
      .toBuffer();

    const image = await prepareModelImage(gif, 'icon.gif');

    expect(image.mimeType).toBe('image/png');
    expect(image.note).toBeNull();
    expect(await alphaAt(image.data, 14, 4)).toBe(0);
  });

  it('names the file when its bytes are not a picture', async () => {
    await expect(prepareModelImage(Buffer.from('not a picture'), 'fake.png')).rejects.toEqual(
      new ModelImageUnreadableError('fake.png'),
    );
  });
});

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer, corruptChecksum = false): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc32(body) ^ (corruptChecksum ? 1 : 0)) >>> 0);
  return Buffer.concat([length, body, checksum]);
}

/**
 * A 400x300 RGB PNG written by hand with a single IDAT, the shape of the file
 * that failed in production: its header is valid and a browser draws it.
 */
function handEncodedPng(damage: 'checksum' | 'cut' | 'none'): Buffer {
  const width = 400;
  const height = 300;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * (width * 3 + 1) + 1 + x * 3;
      rows.set([x % 256, y % 256, 128], at);
    }
  }
  const deflated = deflateSync(rows);
  const data = damage === 'cut' ? deflated.subarray(0, deflated.length - 40) : deflated;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', data, damage === 'checksum'),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function decodesStrictly(image: Buffer): Promise<boolean> {
  return sharp(image)
    .stats()
    .then(() => true)
    .catch(() => false);
}

describe('a picture whose header reads but whose data does not', () => {
  it('sends an intact hand-encoded PNG as it was stored', async () => {
    const intact = handEncodedPng('none');
    const image = await prepareModelImage(intact, 'drawing.png');
    expect(image.data.equals(intact)).toBe(true);
    expect(image.note).toBeNull();
  });

  it('repairs a PNG whose data checksum is wrong and never sends it as it was stored', async () => {
    const damaged = handEncodedPng('checksum');
    // The header alone passes, which is what let it through before.
    await expect(sharp(damaged).metadata()).resolves.toMatchObject({ width: 400, height: 300 });
    expect(await decodesStrictly(damaged)).toBe(false);
    expect(await checkModelImageDecode(damaged)).toBe('repairable');

    const image = await prepareModelImage(damaged, 'drawing.png');

    expect(image.data.equals(damaged)).toBe(false);
    expect(image.mimeType).toBe('image/png');
    expect(await decodesStrictly(image.data)).toBe(true);
    expect(image.note).toBe(
      '[drawing.png has damaged image data; the model is shown the part that could be read]',
    );
  });

  it('refuses a PNG whose data stream is cut off rather than sending a guess at it', async () => {
    const cut = handEncodedPng('cut');
    expect(await checkModelImageDecode(cut)).toBe('unreadable');
    await expect(prepareModelImage(cut, 'drawing.png')).rejects.toEqual(
      new ModelImageUnreadableError('drawing.png'),
    );
  });

  it('refuses a picture that declares more pixels than any decode may start on', async () => {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(20_000, 0);
    header.writeUInt32BE(20_000, 4);
    header[8] = 8;
    header[9] = 2;
    const huge = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', header),
      pngChunk('IDAT', deflateSync(Buffer.alloc(64))),
      pngChunk('IEND', Buffer.alloc(0)),
    ]);
    expect(20_000 * 20_000).toBeGreaterThan(MODEL_IMAGE_MAX_INPUT_PIXELS);
    await expect(prepareModelImage(huge, 'huge.png')).rejects.toEqual(
      new ModelImageUnreadableError('huge.png'),
    );
  });

  it('repairs a JPEG that lacks only its end marker, every pixel present', async () => {
    const whole = await seededNoise(320, 240).jpeg().toBuffer();
    const noEnd = whole.subarray(0, whole.length - 2);
    expect(await decodesStrictly(noEnd)).toBe(false);
    expect(await checkModelImageDecode(noEnd)).toBe('repairable');

    const image = await prepareModelImage(noEnd, 'photo.jpg');
    expect(image.mimeType).toBe('image/jpeg');
    expect(await decodesStrictly(image.data)).toBe(true);
    expect(image.note).toBe(
      '[photo.jpg has damaged image data; the model is shown the part that could be read]',
    );
  });

  it('still refuses a JPEG cut off inside its scan data', async () => {
    const whole = await seededNoise(320, 240).jpeg().toBuffer();
    const cut = whole.subarray(0, Math.floor(whole.length * 0.6));
    expect(await checkModelImageDecode(cut)).toBe('unreadable');
    await expect(prepareModelImage(cut, 'photo.jpg')).rejects.toEqual(
      new ModelImageUnreadableError('photo.jpg'),
    );
  });

  it('uses a verdict already found for the same bytes instead of decoding again', async () => {
    const cut = handEncodedPng('cut');
    // Told the bytes are unreadable, it refuses without looking.
    await expect(
      prepareModelImage(cut, 'drawing.png', undefined, { decodeVerdict: 'unreadable' }),
    ).rejects.toEqual(new ModelImageUnreadableError('drawing.png'));
  });
});

describe('a PNG whose pixel data fails its integrity checks', () => {
  function idatOf(png: Buffer): { data: Buffer; storedChecksum: number } {
    const length = png.readUInt32BE(IDAT_DATA_OFFSET - 8);
    return {
      data: png.subarray(IDAT_DATA_OFFSET, IDAT_DATA_OFFSET + length),
      storedChecksum: png.readUInt32BE(IDAT_DATA_OFFSET + length),
    };
  }

  it('has the production file’s property: header intact, IDAT checksum and zlib data check both wrong', async () => {
    const png = damagedIdatPng();
    const { data, storedChecksum } = idatOf(png);

    await expect(sharp(png).metadata()).resolves.toMatchObject({ width: 400, height: 300 });
    expect(pngChunkChecksum('IDAT', data)).not.toBe(storedChecksum);
    expect(() => inflateSync(data)).toThrow(/incorrect data check/);
    expect(inflateRawSync(data.subarray(2, data.length - 4)).byteLength).toBe((400 * 3 + 1) * 300);
  });

  it('is refused by name at first send and never reaches a model as it was stored', async () => {
    const png = damagedIdatPng();

    expect(await checkModelImageDecode(png)).toBe('unreadable');
    await expect(prepareModelImage(png, 'QA-1209-shapes.png')).rejects.toEqual(
      new ModelImageUnreadableError('QA-1209-shapes.png'),
    );
  });
});
