import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem } from '@agiworkforce/cloud-contracts';

import {
  COMPOSER_FILES_BROWSE_LABEL,
  COMPOSER_FILES_EMPTY_COPY,
  COMPOSER_FILES_SEARCH_LABEL,
  COMPOSER_FILES_UPLOAD_LABEL,
  ComposerFilesMenu,
  LIBRARY_FILE_TOO_LARGE_MESSAGE,
  LIBRARY_PATH,
  libraryFileGlyph,
  LibraryFileError,
  libraryItemToFile,
  libraryListHref,
  type ComposerFilesMenuProps,
} from './ComposerFilesMenu';

const TRIGGER_LABEL = 'Files';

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
  vi.unstubAllGlobals();
});

function renderMenu(overrides: Partial<ComposerFilesMenuProps> = {}) {
  const props: ComposerFilesMenuProps = {
    children: <button type="button">{TRIGGER_LABEL}</button>,
    onAttach: vi.fn(),
    onUploadFromDevice: vi.fn(),
    open: true,
    ...overrides,
  };
  render(<ComposerFilesMenu {...props} />);
  return props;
}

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
        limit: { reason, resetsAt: '2026-10-15T00:00:00.000Z' },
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

describe('ComposerFilesMenu populated', () => {
  it('lists the recent files with a search field, Browse all and Upload from device', async () => {
    const calls = stubLibrary([
      item('a'),
      item('b', { file_name: 'b.png', mime_type: 'image/png' }),
    ]);
    renderMenu();
    expect(screen.getByLabelText(COMPOSER_FILES_SEARCH_LABEL)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Attach a.pdf' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Attach b.png' })).toBeTruthy();
    expect(calls[0]).toBe('/api/library?limit=6&sort=modified');
    expect(
      screen.getByRole('link', { name: COMPOSER_FILES_BROWSE_LABEL }).getAttribute('href'),
    ).toBe(LIBRARY_PATH);
    expect(screen.getByRole('button', { name: COMPOSER_FILES_UPLOAD_LABEL })).toBeTruthy();
  });

  it('searches the library through q after the field settles', async () => {
    const calls = stubLibrary([item('report'), item('deck')]);
    renderMenu();
    await screen.findByRole('button', { name: 'Attach report.pdf' });
    fireEvent.change(screen.getByLabelText(COMPOSER_FILES_SEARCH_LABEL), {
      target: { value: 'deck' },
    });
    await waitFor(() => expect(calls.at(-1)).toBe('/api/library?q=deck&limit=6&sort=modified'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Attach report.pdf' })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: 'Attach deck.pdf' })).toBeTruthy();
  });

  it('fetches the chosen file and hands it to the composer as an attachment', async () => {
    const calls = stubLibrary([item('deck')]);
    const props = renderMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Attach deck.pdf' }));
    await waitFor(() => expect(props.onAttach).toHaveBeenCalledTimes(1));
    const file = (props.onAttach as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as File;
    expect(file.name).toBe('deck.pdf');
    expect(file.type).toBe('application/pdf');
    expect(calls).toContain('/api/files/deck');
  });

  it('shows wait copy and keeps the menu and selection when the file fetch is rate limited', async () => {
    stubLibrary([item('deck')]);
    const original = globalThis.fetch as unknown as (input: string) => Promise<unknown>;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.startsWith('/api/files')
          ? Promise.resolve({
              ok: false,
              status: 429,
              headers: new Headers({ 'Retry-After': '30' }),
            })
          : original(input),
      ),
    );
    const props = renderMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Attach deck.pdf' }));
    expect(await screen.findByText(/Try again in 30 seconds/)).toBeTruthy();
    expect(props.onAttach).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Attach deck.pdf' })).toBeTruthy();
  });

  it('says a file above the inline limit is too large instead of inviting a retry', async () => {
    stubLibrary([item('big')]);
    const original = globalThis.fetch as unknown as (input: string) => Promise<unknown>;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.startsWith('/api/files')
          ? Promise.resolve({ ok: false, status: 413, headers: new Headers() })
          : original(input),
      ),
    );
    const props = renderMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Attach big.pdf' }));
    expect(await screen.findByText(LIBRARY_FILE_TOO_LARGE_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(/Try again/)).toBeNull();
    expect(props.onAttach).not.toHaveBeenCalled();
  });

  it('clicks the device file input from Upload from device', async () => {
    stubLibrary([item('deck')]);
    const props = renderMenu();
    await screen.findByRole('button', { name: 'Attach deck.pdf' });
    fireEvent.click(screen.getByRole('button', { name: COMPOSER_FILES_UPLOAD_LABEL }));
    expect(props.onUploadFromDevice).toHaveBeenCalledTimes(1);
  });
});

describe('ComposerFilesMenu empty', () => {
  it('says the library is empty and keeps Browse all and Upload from device', async () => {
    stubLibrary([]);
    renderMenu();
    expect(await screen.findByText(COMPOSER_FILES_EMPTY_COPY)).toBeTruthy();
    expect(screen.getByRole('link', { name: COMPOSER_FILES_BROWSE_LABEL })).toBeTruthy();
    expect(screen.getByRole('button', { name: COMPOSER_FILES_UPLOAD_LABEL })).toBeTruthy();
  });

  it('does not touch the library until it opens', async () => {
    const calls = stubLibrary([item('deck')]);
    render(
      <ComposerFilesMenu onAttach={vi.fn()} onUploadFromDevice={vi.fn()}>
        <button type="button">{TRIGGER_LABEL}</button>
      </ComposerFilesMenu>,
    );
    expect(calls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: TRIGGER_LABEL }));
    expect(await screen.findByRole('button', { name: 'Attach deck.pdf' })).toBeTruthy();
  });
});
