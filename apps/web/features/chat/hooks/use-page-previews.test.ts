import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPagePreviewCache, usePagePreviews } from './use-page-previews';

const FILE_ID = '22222222-2222-4222-8222-222222222222';
const MANIFEST = {
  pages: [
    { page: 1, width: 1400, height: 788 },
    { page: 2, width: 1400, height: 788 },
  ],
  totalPages: 2,
  sandboxMade: true,
};

function answer(body: unknown, ok = true) {
  return vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 404, json: async () => body });
}

describe('usePagePreviews', () => {
  beforeEach(() => {
    resetPagePreviewCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does nothing for something that is not a stored file', () => {
    const fetchMock = answer(MANIFEST);
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => usePagePreviews(null));

    expect(result.current).toEqual({ status: 'idle' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads the manifest of the file with the signed-in session and then has pages', async () => {
    const fetchMock = answer(MANIFEST);
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => usePagePreviews(FILE_ID));

    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current).toEqual({ status: 'ready', manifest: MANIFEST });
    expect(fetchMock).toHaveBeenCalledWith(`/api/files/${FILE_ID}/pages`, {
      credentials: 'same-origin',
    });
  });

  it('says there are none, and whether a sandbox made the file, when nothing was rendered', async () => {
    vi.stubGlobal('fetch', answer({ pages: [], totalPages: 0, sandboxMade: true }));

    const { result } = renderHook(() => usePagePreviews(FILE_ID));

    await waitFor(() => expect(result.current.status).toBe('none'));
    expect(result.current).toEqual({ status: 'none', sandboxMade: true });
  });

  it('falls back to none for a missing file, a failed request or an answer that is not a manifest', async () => {
    vi.stubGlobal('fetch', answer({ error: 'x' }, false));
    const missing = renderHook(() => usePagePreviews(FILE_ID));
    await waitFor(() => expect(missing.result.current.status).toBe('none'));
    expect(missing.result.current).toEqual({ status: 'none', sandboxMade: false });

    resetPagePreviewCache();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const offline = renderHook(() => usePagePreviews(FILE_ID));
    await waitFor(() => expect(offline.result.current.status).toBe('none'));

    resetPagePreviewCache();
    vi.stubGlobal('fetch', answer({ pages: 'many' }));
    const garbled = renderHook(() => usePagePreviews(FILE_ID));
    await waitFor(() => expect(garbled.result.current.status).toBe('none'));
  });

  it('asks once for a file however many views show it', async () => {
    const fetchMock = answer(MANIFEST);
    vi.stubGlobal('fetch', fetchMock);

    const first = renderHook(() => usePagePreviews(FILE_ID));
    const second = renderHook(() => usePagePreviews(FILE_ID));
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    await waitFor(() => expect(second.result.current.status).toBe('ready'));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks again for a file after a failed answer, so a later open can succeed', async () => {
    vi.stubGlobal('fetch', answer({}, false));
    const failed = renderHook(() => usePagePreviews(FILE_ID));
    await waitFor(() => expect(failed.result.current.status).toBe('none'));

    const fetchMock = answer(MANIFEST);
    vi.stubGlobal('fetch', fetchMock);
    const retried = renderHook(() => usePagePreviews(FILE_ID));
    await waitFor(() => expect(retried.result.current.status).toBe('ready'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
