import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem } from '@agiworkforce/cloud-contracts';

import {
  LIBRARY_FILE_TOO_LARGE_MESSAGE,
  libraryFileGlyph,
  LibraryFileError,
  libraryItemToFile,
  libraryListHref,
  useLibraryFiles,
} from './library-files';

const rememberLibraryAsset = vi.hoisted(() => vi.fn());
vi.mock('@features/chat/services/chat-attachment-upload', () => ({ rememberLibraryAsset }));

function item(id: string, patch: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id,
    file_name: `${id}.pdf`,
    mime_type: 'application/pdf',
    kind: 'file',
    byte_count: 10,
    uri: `/api/files/${id}`,
    surface: 'file',
    previewable: false,
    origin: 'uploaded',
    source_surface: null,
    provider: null,
    model: null,
    prompt: null,
    created_at: '2026-09-05T00:00:00.000Z',
    ...patch,
  };
}

function stubLibrary(items: LibraryItem[]) {
  const calls: string[] = [];
  const fetchMock = vi.fn((input: string) => {
    calls.push(input);
    if (input.startsWith('/api/library')) {
      const query = new URL(input, 'http://localhost').searchParams.get('q');
      const matched = query ? items.filter((entry) => entry.file_name.includes(query)) : items;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ items: matched, has_more: false, next_offset: null }),
      });
    }
    return Promise.resolve({
      ok: true,
      blob: () => Promise.resolve(new Blob(['pdf-bytes'], { type: 'application/pdf' })),
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

afterEach(() => {
  rememberLibraryAsset.mockClear();
  vi.unstubAllGlobals();
});

describe('library requests', () => {
  it('asks for the six most recent files and passes the search through q', () => {
    expect(libraryListHref('')).toBe('/api/library?limit=6&sort=modified');
    expect(libraryListHref(' report ')).toBe('/api/library?q=report&limit=6&sort=modified');
  });

  it('wraps the fetched bytes in a file that keeps its name and type', async () => {
    stubLibrary([]);
    const file = await libraryItemToFile(item('deck', { file_name: 'deck.pdf' }));
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe('deck.pdf');
    expect(file.type).toBe('application/pdf');
    expect(file.size).toBe('pdf-bytes'.length);
  });

  it('remembers the asset of a stored file, never the id of a project source', async () => {
    stubLibrary([]);
    const stored = await libraryItemToFile(item('deck'));
    const project = { id: 'project-1', name: 'Launch' };
    await libraryItemToFile(item('source', { source: 'project', project }));
    expect(rememberLibraryAsset.mock.calls).toEqual([[stored, 'deck']]);
  });

  it('keeps the status and Retry-After of a refused library file', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 429,
          headers: new Headers({ 'Retry-After': '12' }),
        }),
      ),
    );
    const failure = await libraryItemToFile(item('deck')).catch((caught: unknown) => caught);
    expect(failure).toBeInstanceOf(LibraryFileError);
    expect(failure).toMatchObject({ status: 429, retryAfterSeconds: 12 });
    expect((failure as Error).message).toBe(
      'You are going a little fast. Try again in 12 seconds.',
    );
  });

  it('names the cap and when it resets when a refused library file carries them', async () => {
    const reason =
      'Free accounts can download 25 MB of files a day, and today’s allowance is used up. Download more after midnight UTC, or upgrade for a higher limit.';
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-14T19:00:00.000Z') });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: reason,
              details: {
                code: 'free_daily_download_limit_reached',
                resetsAt: '2026-10-15T00:00:00.000Z',
                recovery: { action: 'upgrade', href: '/pricing' },
              },
            },
          },
          { status: 429 },
        ),
      ),
    );
    try {
      const failure = await libraryItemToFile(item('mug')).catch((caught: unknown) => caught);
      expect(failure).toBeInstanceOf(LibraryFileError);
      expect(failure).toMatchObject({
        status: 429,
        limit: { message: reason, resetsAt: '2026-10-15T00:00:00.000Z' },
      });
      expect((failure as Error).message).toBe(`${reason} Resets in 5 hours.`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('names the too-large message on the error a 413 raises, for every composer entry point', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 413, headers: new Headers() })),
    );
    const failure = await libraryItemToFile(item('big')).catch((caught: unknown) => caught);
    expect(failure).toBeInstanceOf(LibraryFileError);
    expect(failure).toMatchObject({ status: 413 });
    expect((failure as Error).message).toBe(LIBRARY_FILE_TOO_LARGE_MESSAGE);
  });

  it('keeps the wait message for a burst limit that names no cap', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Too many requests. Please wait before trying again.',
              retry_after_seconds: 12,
            },
          },
          { status: 429, headers: { 'Retry-After': '12' } },
        ),
      ),
    );
    const failure = await libraryItemToFile(item('deck')).catch((caught: unknown) => caught);
    expect(failure).toMatchObject({ status: 429, retryAfterSeconds: 12, limit: null });
    expect((failure as Error).message).toBe(
      'You are going a little fast. Try again in 12 seconds.',
    );
  });

  it('picks a glyph by kind and treats video by its mime type', () => {
    expect(libraryFileGlyph({ file_name: 'a.png', mime_type: 'image/png' })).toBeTruthy();
    expect(libraryFileGlyph({ file_name: 'a.mp4', mime_type: 'video/mp4' })).not.toBe(
      libraryFileGlyph({ file_name: 'a.pdf', mime_type: 'application/pdf' }),
    );
  });
});

describe('useLibraryFiles', () => {
  it('searches the library through q after the query settles', async () => {
    const calls = stubLibrary([item('report'), item('deck')]);
    const { result, rerender } = renderHook(({ query }) => useLibraryFiles(true, query), {
      initialProps: { query: '' },
    });
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    rerender({ query: 'deck' });
    await waitFor(() => expect(calls.at(-1)).toBe('/api/library?q=deck&limit=6&sort=modified'));
    await waitFor(() =>
      expect(result.current.items.map((entry) => entry.file_name)).toEqual(['deck.pdf']),
    );
  });

  it('does not touch the library until it is enabled', () => {
    const calls = stubLibrary([item('deck')]);
    renderHook(() => useLibraryFiles(false, ''));
    expect(calls).toHaveLength(0);
  });
});
