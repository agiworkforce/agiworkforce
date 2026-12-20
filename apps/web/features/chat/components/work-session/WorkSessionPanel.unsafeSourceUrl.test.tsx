import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Message } from '@shared/stores/web-chat-store';
import { WorkSessionPanel } from './WorkSessionPanel';
import { buildTaskDockSummary } from './taskDockSummary';

const TURN_ID = 'assistant-unsafe';
const SAFE_URL = 'https://example.org/report?id=7';

function toolEntry(id: string, extra: Record<string, unknown>): Record<string, unknown> {
  return {
    kind: 'tool',
    id,
    toolCallId: `call-${id}`,
    status: 'completed',
    startedAtMs: 1_000,
    completedAtMs: 2_000,
    ...extra,
  };
}

function unsafeSourceMessages(): Message[] {
  const entries = [
    toolEntry('search', {
      name: 'web_search',
      category: 'web-search',
      summary: 'Searching the web',
      query: 'release notes',
      sources: [
        { url: 'javascript:alert(document.cookie)', title: 'Script source' },
        { url: 'data:text/html,<script>alert(1)</script>', title: 'Data source' },
        { url: 'example.com/page', title: 'Hostless source' },
        { url: SAFE_URL, title: 'Safe source' },
      ],
    }),
    toolEntry('fetch', {
      name: 'web_fetch',
      category: 'web-fetch',
      summary: 'Reading a page',
      input: { url: 'javascript:fetch("//attacker.example")' },
    }),
  ];
  return [
    {
      id: TURN_ID,
      role: 'assistant',
      content: 'Done.',
      createdAt: '2026-09-05T12:00:01.000Z',
      metadata: {
        sendReplay: { workMode: 'agiwork' },
        agentActivity: {
          schemaVersion: 1,
          sessionId: 'conv-unsafe',
          turnId: TURN_ID,
          lastSequence: entries.length,
          status: 'completed',
          startedAtMs: 1_000,
          updatedAtMs: 2_000,
          entries,
        },
      },
    } as unknown as Message,
  ];
}

describe('task dock · source urls that are not http(s)', () => {
  it('gives a refused source no link target and no favicon, and keeps an https address as written', () => {
    const summary = buildTaskDockSummary({ messages: unsafeSourceMessages(), artifacts: [] });
    const sources = summary.sources.flatMap((group) => group.sources);
    const byTitle = new Map(sources.map((source) => [source.title, source]));

    for (const title of ['Script source', 'Data source', 'Hostless source']) {
      const source = byTitle.get(title);
      expect(source).toBeDefined();
      expect(source?.href).toBeUndefined();
      expect(source?.faviconUrl).toBeUndefined();
    }
    const fetched = sources.find((source) => source.url.startsWith('javascript:fetch'));
    expect(fetched?.href).toBeUndefined();
    expect(fetched?.faviconUrl).toBeUndefined();
    expect(fetched?.title).toBe(fetched?.url);

    expect(byTitle.get('Safe source')?.href).toBe(SAFE_URL);
  });

  it('renders a refused source as plain text with no link and no favicon', () => {
    render(<WorkSessionPanel messages={unsafeSourceMessages()} open onClose={vi.fn()} agiWork />);
    fireEvent.click(screen.getByText('Sources'));
    const sources = screen.getByTestId('task-dock-sources');

    for (const title of ['Script source', 'Data source', 'Hostless source']) {
      expect(within(sources).getByText(title).closest('a')).toBeNull();
    }
    const links = within(sources).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('Safe source');
    expect(links[0]).toHaveAttribute('href', SAFE_URL);

    const favicons = [...sources.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(favicons).toEqual([
      '/api/favicon?domain=example.org',
      '/api/favicon?domain=example.org',
    ]);
  });
});
