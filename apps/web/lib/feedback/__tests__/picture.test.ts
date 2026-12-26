import { afterEach, describe, expect, it, vi } from 'vitest';

import { PICTURE_TOO_LARGE_MESSAGE, encodePicture, fitPicture, pictureBytes } from '../picture';

afterEach(() => vi.restoreAllMocks());

const dataUrl = (type: string, bytes: number) =>
  `data:${type};base64,${Buffer.alloc(bytes, 7).toString('base64')}`;

/** A canvas whose encodings weigh what its area says: a byte a pixel as PNG, a quarter as JPEG. */
function weighByArea(jpegShare = 0.25): Array<{ type: string; width: number }> {
  const encodings: Array<{ type: string; width: number }> = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
    this: HTMLCanvasElement,
    type = 'image/png',
  ) {
    encodings.push({ type, width: this.width });
    const area = this.width * this.height;
    return dataUrl(type, Math.round(type === 'image/png' ? area : area * jpegShare));
  });
  return encodings;
}

const source = {} as CanvasImageSource;

describe('making a picture fit', () => {
  it('counts what the picture weighs, not its base64', () => {
    for (const bytes of [1, 2, 3, 1000]) {
      expect(pictureBytes(dataUrl('image/png', bytes))).toBe(bytes);
    }
  });

  it('keeps a capture that fits exactly as it was seen', () => {
    const encodings = weighByArea();
    expect(encodePicture(source, 100, 100, 10_000)).toMatch(/^data:image\/png/);
    expect(encodings).toEqual([{ type: 'image/png', width: 100 }]);
  });

  it('gives up quality before size, then size until it fits', () => {
    const encodings = weighByArea();
    const fitted = encodePicture(source, 1_000, 1_000, 100_000);
    expect(pictureBytes(fitted)).toBeLessThanOrEqual(100_000);
    expect(fitted).toMatch(/^data:image\/jpeg/);
    expect(encodings.map(({ width }) => width)).toEqual([1_000, 1_000, 750, 563]);
  });

  it('says so when nothing makes it small enough', () => {
    weighByArea(1_000);
    expect(() => encodePicture(source, 100, 100, 10)).toThrow(PICTURE_TOO_LARGE_MESSAGE);
  });

  it('leaves a chosen picture that already fits untouched', async () => {
    const chosen = dataUrl('image/webp', 500);
    await expect(fitPicture(chosen, 500)).resolves.toBe(chosen);
  });
});
