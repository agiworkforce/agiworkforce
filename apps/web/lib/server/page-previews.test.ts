import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import {
  buildPagePreviews,
  pagePreviewByteRange,
  pagePreviewManifest,
  readPagePreviewRecord,
} from './page-previews';
import { PAGE_PREVIEW_LIMITS, PAGE_PREVIEW_METADATA_KEY } from './page-preview-limits';

const SHA = 'f'.repeat(64);

async function page(width: number, height: number, noise = false): Promise<Buffer> {
  if (!noise) {
    return sharp({
      create: { width, height, channels: 3, background: { r: 30, g: 90, b: 200 } },
    })
      .png()
      .toBuffer();
  }
  const raw = Buffer.alloc(width * height * 3);
  for (let index = 0; index < raw.length; index += 1) raw[index] = (index * 2654435761) >>> 24;
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

const LIMITS = {
  ...PAGE_PREVIEW_LIMITS,
  webpQualitySteps: [...PAGE_PREVIEW_LIMITS.webpQualitySteps],
};

describe('buildPagePreviews', () => {
  it('shrinks every page to the preview size and packs them end to end', async () => {
    const built = await buildPagePreviews({
      pages: [await page(2800, 1575), await page(2800, 1575)],
      totalPages: 2,
      sourceSha256: SHA,
    });

    expect(built).not.toBeNull();
    const { data, record } = built!;
    expect(record.pages.map((entry) => entry.page)).toEqual([1, 2]);
    expect(record.pages[0]!.width).toBe(PAGE_PREVIEW_LIMITS.longestSidePx);
    expect(record.byteSize).toBe(data.byteLength);
    expect(record.pages[1]!.offset).toBe(record.pages[0]!.length);
    const second = pagePreviewByteRange(record, 2)!;
    const meta = await sharp(data.subarray(second.start, second.end + 1)).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(record.pages[1]!.width);
  });

  it('records the pages a long file was cut to against its true length', async () => {
    const built = await buildPagePreviews({
      pages: [await page(200, 100)],
      totalPages: 80,
      sourceSha256: SHA,
    });

    expect(built?.record.totalPages).toBe(80);
    expect(built?.record.pages).toHaveLength(1);
  });

  it('gives up on the whole file when more pages than the cap come in', async () => {
    const pages = await Promise.all(
      Array.from({ length: PAGE_PREVIEW_LIMITS.maxPages + 1 }, () => page(40, 40)),
    );

    await expect(
      buildPagePreviews({ pages, totalPages: pages.length, sourceSha256: SHA }),
    ).resolves.toBeNull();
  });

  it('gives up on the whole file when one page stays over the per-page byte cap', async () => {
    const noisy = await page(1400, 1400, true);

    await expect(
      buildPagePreviews({
        pages: [noisy],
        totalPages: 1,
        sourceSha256: SHA,
        limits: { ...LIMITS, maxPageBytes: 20_000 },
      }),
    ).resolves.toBeNull();
  });

  it('gives up on the whole file when the pages together pass the per-file byte cap', async () => {
    const built = await buildPagePreviews({
      pages: [await page(900, 900, true), await page(900, 900, true)],
      totalPages: 2,
      sourceSha256: SHA,
      limits: { ...LIMITS, maxFileBytes: 150_000 },
    });

    expect(built).toBeNull();
  });

  it('has no previews for a file with no pages', async () => {
    await expect(
      buildPagePreviews({ pages: [], totalPages: 0, sourceSha256: SHA }),
    ).resolves.toBeNull();
  });
});

describe('the stored record', () => {
  async function record() {
    const built = await buildPagePreviews({
      pages: [await page(400, 300), await page(400, 300)],
      totalPages: 2,
      sourceSha256: SHA,
    });
    return built!.record;
  }

  it('reads back what was written and lists pages without their byte offsets', async () => {
    const stored = await record();

    expect(readPagePreviewRecord({ [PAGE_PREVIEW_METADATA_KEY]: stored })).toEqual(stored);
    expect(pagePreviewManifest(stored, true)).toEqual({
      pages: stored.pages.map(({ page: number, width, height }) => ({
        page: number,
        width,
        height,
      })),
      totalPages: 2,
      sandboxMade: true,
    });
    expect(JSON.stringify(pagePreviewManifest(stored, true))).not.toContain('offset');
  });

  it('rejects a record whose pages do not add up to its byte size or that skips a page', async () => {
    const stored = await record();

    expect(
      readPagePreviewRecord({
        [PAGE_PREVIEW_METADATA_KEY]: { ...stored, byteSize: stored.byteSize + 1 },
      }),
    ).toBeNull();
    expect(
      readPagePreviewRecord({
        [PAGE_PREVIEW_METADATA_KEY]: { ...stored, pages: [stored.pages[1]] },
      }),
    ).toBeNull();
    expect(readPagePreviewRecord({ [PAGE_PREVIEW_METADATA_KEY]: 'x' })).toBeNull();
    expect(readPagePreviewRecord({})).toBeNull();
    expect(readPagePreviewRecord(null)).toBeNull();
  });

  it('has an empty manifest for a file without previews and no range for a page that is not there', async () => {
    expect(pagePreviewManifest(null, false)).toEqual({
      pages: [],
      totalPages: 0,
      sandboxMade: false,
    });
    expect(pagePreviewByteRange(await record(), 3)).toBeNull();
  });
});
