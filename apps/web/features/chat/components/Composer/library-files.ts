'use client';

import { useEffect, useState, type ComponentType } from 'react';
import {
  File as FileIcon,
  FileArchive,
  FileCode,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Video,
} from '@agiworkforce/icons';
import {
  LIBRARY_DEFAULT_SORT,
  isLibraryManagedItem,
  type LibraryItem,
  type LibraryListResponse,
} from '@agiworkforce/cloud-contracts';
import { z } from 'zod';
import { formatUsageResetIn, inAppPath, type GeneratedFileKind } from '@agiworkforce/types';
import { iconKindFor } from '@agiworkforce/unified-chat';
import { httpStatusMessage } from '@/lib/user-error-message';
import { rememberLibraryAsset } from '@features/chat/services/chat-attachment-upload';

export const COMPOSER_FILES_BROWSE_LABEL = 'Browse all';
export const COMPOSER_FILES_EMPTY_COPY = 'No files in your library yet.';
export const COMPOSER_FILES_LOADING_LABEL = 'Loading files';
export const COMPOSER_FILES_UNAVAILABLE_COPY = 'The library could not be loaded.';
export const COMPOSER_FILES_ATTACH_FAILED_COPY = 'That file could not be added. Try again.';
export const LIBRARY_FILE_TOO_LARGE_MESSAGE =
  'This file is too large to add from the Library. Download it, then add it from your device.';
export const COMPOSER_FILES_ATTACH_LABEL_PREFIX = 'Attach';
export const LIBRARY_PATH = '/library';
export const LIBRARY_API_PATH = '/api/library';
export const LIBRARY_RECENT_LIMIT = 6;

const SEARCH_DEBOUNCE_MS = 200;
const QUERY_PARAM = 'q';
const LIMIT_PARAM = 'limit';
const SORT_PARAM = 'sort';
const VIDEO_MIME_PREFIX = 'video/';
const PAYLOAD_TOO_LARGE_STATUS = 413;

type Glyph = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;

const GLYPH_BY_KIND: Readonly<Record<GeneratedFileKind, Glyph>> = {
  image: ImageIcon,
  pdf: FileText,
  docx: FileText,
  xlsx: FileSpreadsheet,
  csv: FileSpreadsheet,
  pptx: FileText,
  json: FileJson,
  markdown: FileText,
  html: FileCode,
  archive: FileArchive,
  other: FileIcon,
};

export function libraryFileGlyph(item: Pick<LibraryItem, 'file_name' | 'mime_type'>): Glyph {
  if (item.mime_type.toLowerCase().startsWith(VIDEO_MIME_PREFIX)) return Video;
  return GLYPH_BY_KIND[iconKindFor(item.file_name, item.mime_type)] ?? FileIcon;
}

export function libraryListHref(query: string): string {
  const params = new URLSearchParams();
  const trimmed = query.trim();
  if (trimmed) params.set(QUERY_PARAM, trimmed);
  params.set(LIMIT_PARAM, String(LIBRARY_RECENT_LIMIT));
  params.set(SORT_PARAM, LIBRARY_DEFAULT_SORT);
  return `${LIBRARY_API_PATH}?${params.toString()}`;
}

export async function fetchRecentLibraryFiles(
  query: string,
  signal?: AbortSignal,
): Promise<LibraryItem[]> {
  const response = await fetch(libraryListHref(query), { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`library failed: ${response.status}`);
  const body = (await response.json()) as Partial<LibraryListResponse>;
  return body.items ?? [];
}

const LibraryFileLimitBodySchema = z.object({
  error: z.object({
    message: z.string().trim().min(1),
    details: z.object({ resetsAt: z.string().datetime({ offset: true }) }),
  }),
});

export interface LibraryFileLimit {
  reason: string;
  resetsAt: string;
}

export class LibraryFileError extends Error {
  readonly status: number;
  readonly retryAfterSeconds: number | null;
  readonly limit: LibraryFileLimit | null;

  constructor(
    status: number,
    retryAfterSeconds: number | null,
    limit: LibraryFileLimit | null = null,
  ) {
    super(libraryFileErrorMessage(status, retryAfterSeconds, limit));
    this.name = 'LibraryFileError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.limit = limit;
  }
}

function libraryFileErrorMessage(
  status: number,
  retryAfterSeconds: number | null,
  limit: LibraryFileLimit | null,
): string {
  // The files route answers a plain fetch of a file above the inline limit with 413, and every
  // composer entry point (the plus menu, the @ mention) reads the bytes with one, so
  // the refusal says what to do instead of reading as a failure that a retry could fix.
  if (status === PAYLOAD_TOO_LARGE_STATUS) return LIBRARY_FILE_TOO_LARGE_MESSAGE;
  if (limit) {
    const reset = formatUsageResetIn(limit.resetsAt);
    return reset ? `${limit.reason} ${reset}.` : limit.reason;
  }
  if (status === 429 && retryAfterSeconds !== null) {
    const unit = retryAfterSeconds === 1 ? 'second' : 'seconds';
    return `You are going a little fast. Try again in ${retryAfterSeconds} ${unit}.`;
  }
  return httpStatusMessage(status) ?? `HTTP ${status}`;
}

function parseRetryAfterSeconds(header: string | null): number | null {
  if (!header) return null;
  const value = header.trim();
  const seconds = /^\d+$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1000;
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

async function readLibraryFileLimit(response: Response): Promise<LibraryFileLimit | null> {
  try {
    const parsed = LibraryFileLimitBodySchema.safeParse(await response.json());
    if (!parsed.success) return null;
    return { reason: parsed.data.error.message, resetsAt: parsed.data.error.details.resetsAt };
  } catch {
    return null;
  }
}

export async function libraryItemToFile(item: LibraryItem): Promise<File> {
  const path = inAppPath(item.uri);
  if (!path) throw new Error(COMPOSER_FILES_ATTACH_FAILED_COPY);
  const response = await fetch(path, { credentials: 'include' });
  if (!response.ok) {
    throw new LibraryFileError(
      response.status,
      parseRetryAfterSeconds(response.headers.get('Retry-After')),
      response.status === 429 ? await readLibraryFileLimit(response) : null,
    );
  }
  const blob = await response.blob();
  const file = new File([blob], item.file_name, { type: item.mime_type || blob.type });
  if (isLibraryManagedItem(item)) rememberLibraryAsset(file, item.id);
  return file;
}

function useDebouncedQuery(value: string): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [value]);
  return debounced;
}

export interface LibraryFiles {
  items: LibraryItem[];
  loading: boolean;
  error: string | null;
  query: string;
}

export function useLibraryFiles(enabled: boolean, query: string): LibraryFiles {
  const debouncedQuery = useDebouncedQuery(query);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchRecentLibraryFiles(debouncedQuery, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setItems(next);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(COMPOSER_FILES_UNAVAILABLE_COPY);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled, debouncedQuery]);

  return { items, loading, error, query: debouncedQuery };
}
