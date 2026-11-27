import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MessageBubble } from '../MessageBubble';
import { resetPagePreviewCache } from '../../../hooks/use-page-previews';

const STARTED = Date.parse('2026-11-26T10:00:00.000Z');
const FILE_ID = '0f8c2f6e-1d2b-4e5f-8a9b-0c1d2e3f4a5b';
const DECK_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const MANIFEST = {
  pages: [1, 2, 3].map((page) => ({ page, width: 1280, height: 720 })),
  totalPages: 3,
  sandboxMade: true,
};

function deliveredDeck(mimeType: string, isStreaming = false) {
  return {
    id: 'assistant-1',
    role: 'assistant' as const,
    content: 'Here is the deck.',
    isStreaming,
    timestamp: new Date(STARTED),
    sessionId: 'conv-1',
    metadata: {
      agentActivity: {
        schemaVersion: 1,
        sessionId: 'conv-1',
        turnId: 'turn-1',
        lastSequence: 3,
        status: isStreaming ? 'running' : 'completed',
        startedAtMs: STARTED,
        updatedAtMs: STARTED + 9_000,
        ...(isStreaming ? {} : { completedAtMs: STARTED + 9_000 }),
        entries: [
          {
            kind: 'tool',
            id: 'tool:build',
            toolCallId: 'build',
            name: 'execute_code',
            category: 'code-execution',
            summary: 'Build the deck',
            status: 'completed',
            startedAtMs: STARTED,
            completedAtMs: STARTED + 2_000,
          },
          {
            kind: 'artifact',
            id: `artifact:${FILE_ID}`,
            artifactId: FILE_ID,
            name: 'Composting.pptx',
            mimeType,
            uri: `/api/files/${FILE_ID}`,
            emittedAtMs: STARTED + 8_000,
          },
        ],
      },
    },
  };
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetPagePreviewCache();
  fetchMock = vi.fn(async (url: string) =>
    url.endsWith('/pages')
      ? { ok: true, status: 200, json: async () => MANIFEST }
      : { ok: true, status: 200, json: async () => ({}) },
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('page previews in the steps row', () => {
  it('shows the first two stored pages of the delivered deck at the right of the row', async () => {
    render(<MessageBubble message={deliveredDeck(DECK_MIME) as never} isLatestTurn />);
    await waitFor(() => expect(screen.getByTestId('step-thumbnails')).toBeTruthy());
    const images = Array.from(screen.getByTestId('step-thumbnails').querySelectorAll('img'));
    expect(images.map((image) => image.getAttribute('src'))).toEqual([
      `/api/files/${FILE_ID}/pages/1`,
      `/api/files/${FILE_ID}/pages/2`,
    ]);
    expect(screen.getByRole('button', { name: 'Open Page 1' })).toBeTruthy();
  });

  it('asks for no previews while the answer is still streaming or for a file without pages', () => {
    render(<MessageBubble message={deliveredDeck(DECK_MIME, true) as never} isLatestTurn />);
    render(<MessageBubble message={deliveredDeck('text/csv') as never} isLatestTurn />);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/pages'))).toBe(false);
    expect(screen.queryByTestId('step-thumbnails')).toBeNull();
  });
});
