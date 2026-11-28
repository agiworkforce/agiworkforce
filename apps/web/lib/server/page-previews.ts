import 'server-only';

import sharp from 'sharp';
import {
  FILE_PAGE_PREVIEW_CONTENT_TYPE,
  type FilePagePreviewManifest,
} from '@agiworkforce/cloud-contracts';
import { PAGE_PREVIEW_LIMITS, PAGE_PREVIEW_METADATA_KEY } from './page-preview-limits';

export interface PagePreviewRecordPage {
  page: number;
  width: number;
  height: number;
  offset: number;
  length: number;
}

export interface PagePreviewRecord {
  version: 1;
  contentType: typeof FILE_PAGE_PREVIEW_CONTENT_TYPE;
  byteSize: number;
  totalPages: number;
  sourceSha256: string;
  pages: PagePreviewRecordPage[];
}

export interface BuiltPagePreviews {
  data: Buffer;
  record: PagePreviewRecord;
}

export interface PagePreviewLimits {
  maxPages: number;
  longestSidePx: number;
  maxPageBytes: number;
  maxFileBytes: number;
  maxSourcePixels: number;
  webpQualitySteps: readonly number[];
}

async function encodePage(
  png: Buffer,
  limits: PagePreviewLimits,
): Promise<{ data: Buffer; width: number; height: number } | null> {
  for (const quality of limits.webpQualitySteps) {
    const { data, info } = await sharp(png, {
      animated: false,
      limitInputPixels: limits.maxSourcePixels,
    })
      .resize({
        width: limits.longestSidePx,
        height: limits.longestSidePx,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });
    if (data.byteLength <= limits.maxPageBytes) {
      return { data, width: info.width, height: info.height };
    }
  }
  return null;
}

export async function buildPagePreviews(input: {
  pages: readonly Buffer[];
  totalPages: number;
  sourceSha256: string;
  limits?: PagePreviewLimits;
}): Promise<BuiltPagePreviews | null> {
  const limits = input.limits ?? PAGE_PREVIEW_LIMITS;
  if (input.pages.length === 0 || input.pages.length > limits.maxPages) return null;
  const encoded: Buffer[] = [];
  const pages: PagePreviewRecordPage[] = [];
  let offset = 0;
  for (const [index, png] of input.pages.entries()) {
    const page = await encodePage(png, limits);
    if (!page) return null;
    offset += page.data.byteLength;
    if (offset > limits.maxFileBytes) return null;
    pages.push({
      page: index + 1,
      width: page.width,
      height: page.height,
      offset: offset - page.data.byteLength,
      length: page.data.byteLength,
    });
    encoded.push(page.data);
  }
  return {
    data: Buffer.concat(encoded, offset),
    record: {
      version: 1,
      contentType: FILE_PAGE_PREVIEW_CONTENT_TYPE,
      byteSize: offset,
      totalPages: Math.max(input.totalPages, pages.length),
      sourceSha256: input.sourceSha256,
      pages,
    },
  };
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function readPagePreviewRecord(
  metadata: Record<string, unknown> | null | undefined,
): PagePreviewRecord | null {
  const value = metadata?.[PAGE_PREVIEW_METADATA_KEY];
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const { version, contentType, byteSize, totalPages, sourceSha256, pages } = record;
  if (
    version !== 1 ||
    contentType !== FILE_PAGE_PREVIEW_CONTENT_TYPE ||
    !isCount(byteSize) ||
    !isCount(totalPages) ||
    typeof sourceSha256 !== 'string' ||
    !Array.isArray(pages) ||
    pages.length === 0 ||
    pages.length > PAGE_PREVIEW_LIMITS.maxPages
  ) {
    return null;
  }
  const parsed: PagePreviewRecordPage[] = [];
  let expectedOffset = 0;
  for (const [index, entry] of pages.entries()) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { page, width, height, offset, length } = entry as Record<string, unknown>;
    if (
      page !== index + 1 ||
      !isCount(width) ||
      width === 0 ||
      !isCount(height) ||
      height === 0 ||
      offset !== expectedOffset ||
      !isCount(length) ||
      length === 0
    ) {
      return null;
    }
    expectedOffset += length;
    parsed.push({ page, width, height, offset, length });
  }
  if (expectedOffset !== byteSize) return null;
  return {
    version: 1,
    contentType: FILE_PAGE_PREVIEW_CONTENT_TYPE,
    byteSize,
    totalPages,
    sourceSha256,
    pages: parsed,
  };
}

export function pagePreviewManifest(
  record: PagePreviewRecord | null,
  sandboxMade: boolean,
): FilePagePreviewManifest {
  return {
    pages: (record?.pages ?? []).map(({ page, width, height }) => ({ page, width, height })),
    totalPages: record?.totalPages ?? 0,
    sandboxMade,
  };
}

export function pagePreviewByteRange(
  record: PagePreviewRecord,
  page: number,
): { start: number; end: number } | null {
  const entry = record.pages[page - 1];
  return entry ? { start: entry.offset, end: entry.offset + entry.length - 1 } : null;
}
