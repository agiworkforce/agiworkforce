import { afterEach, describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MAX_CHAT_ATTACHMENT_BYTES } from '@agiworkforce/cloud-contracts';
import { MessageBubble, safeHref } from '../MessageBubble';
import type { ChatMessage } from '../../lib/types';

function renderMessage(content: string): string {
  const message: ChatMessage = {
    id: 'm1',
    role: 'assistant',
    content,
    createdAt: '2026-05-06T12:00:00.000Z',
  };
  return renderToStaticMarkup(<MessageBubble message={message} isLast={false} />);
}

describe('safeHref', () => {
  it('allows http(s) URLs', () => {
    expect(safeHref('https://example.com')).toBe('https://example.com');
    expect(safeHref('http://example.com/path')).toBe('http://example.com/path');
  });

  it('allows mailto and tel', () => {
    expect(safeHref('mailto:a@b.com')).toBe('mailto:a@b.com');
    expect(safeHref('tel:+15555550100')).toBe('tel:+15555550100');
  });

  it('allows relative paths starting with / or #', () => {
    expect(safeHref('/about')).toBe('/about');
    expect(safeHref('#section')).toBe('#section');
  });

  it('rejects javascript: URLs', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('  JavaScript:alert(1)')).toBeNull();
    expect(safeHref('\tjavascript:exec()')).toBeNull();
  });

  it('rejects data: URLs', () => {
    expect(safeHref('data:text/html,<script>alert(1)</script>')).toBeNull();
  });

  it('rejects vbscript: and other unknown schemes', () => {
    expect(safeHref('vbscript:msgbox(1)')).toBeNull();
    expect(safeHref('file:///etc/passwd')).toBeNull();
  });

  it('rejects protocol-relative and backslash-escaped URLs that resolve cross-origin', () => {
    expect(safeHref('//evil.example.com/login')).toBeNull();
    expect(safeHref('  //evil.example.com/login')).toBeNull();
    expect(safeHref('///evil.example.com')).toBeNull();
    expect(safeHref('/\\evil.example.com')).toBeNull();
    expect(safeHref('\\\\evil.example.com')).toBeNull();
    expect(safeHref('\\evil.example.com')).toBeNull();
  });

  it('rejects hrefs carrying control characters browsers strip', () => {
    expect(safeHref('/\t/evil.example.com')).toBeNull();
    expect(safeHref('/\n/evil.example.com')).toBeNull();
    expect(safeHref('/foo\u0000/bar')).toBeNull();
    expect(safeHref('https://example.com/\u007f')).toBeNull();
  });

  it('still allows single-slash paths and the root path', () => {
    expect(safeHref('/')).toBe('/');
    expect(safeHref('/a//b')).toBe('/a//b');
  });
});

describe('MessageBubble link rendering', () => {
  it('renders [a](javascript:alert(1)) as plain text, not an anchor', () => {
    const html = renderMessage('[a](javascript:alert(1))');
    expect(html).not.toMatch(/href=["']?javascript:/i);
    expect(html).not.toMatch(/<a\b[^>]*javascript:/i);
    expect(html).toContain('a');
  });

  it('renders [a](//evil.example.com) as plain text, not an anchor', () => {
    const html = renderMessage('[Continue](//evil.example.com/login)');
    expect(html).not.toMatch(/<a\b/i);
    expect(html).not.toContain('evil.example.com');
    expect(html).toContain('Continue');
  });

  it('renders [a](https://example.com) as a clickable anchor', () => {
    const html = renderMessage('[a](https://example.com)');
    expect(html).toMatch(/<a\s[^>]*href="https:\/\/example\.com"/);
    expect(html).toMatch(/rel="noopener noreferrer"/);
    expect(html).toMatch(/target="_blank"/);
  });

  it('links a sandbox path to the file the message generated', () => {
    const message: ChatMessage = {
      id: 'm1',
      role: 'assistant',
      content: '[**Download the list**](sandbox:/home/user/Picnic_Grocery_List.docx)',
      createdAt: '2026-05-06T12:00:00.000Z',
      generatedFiles: [
        {
          id: 'file-1',
          fileName: 'Picnic_Grocery_List.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          uri: '/api/files/file-1',
          byteCount: 37_201,
          kind: 'docx',
        },
      ],
    };
    const html = renderToStaticMarkup(<MessageBubble message={message} isLast={false} />);
    expect(html).toMatch(
      /<a\s[^>]*href="\/api\/files\/file-1"[^>]*download="Picnic_Grocery_List\.docx"[^>]*><strong>Download the list<\/strong><\/a>/,
    );
  });

  it('renders a sandbox path with no generated file as plain text', () => {
    const html = renderMessage(
      '[**Download the list**](sandbox:/home/user/Picnic_Grocery_List.docx)',
    );
    expect(html).not.toMatch(/<a\b[^>]*>(?:<strong>)?Download the list/);
    expect(html).not.toContain('sandbox:');
    expect(html).toContain('<strong>Download the list</strong>');
  });

  it('renders [a](data:text/html,<script>) as plain text, not an anchor', () => {
    const html = renderMessage('[a](data:text/html,<script>)');
    expect(html).not.toMatch(/href=["']?data:/i);
    expect(html).not.toMatch(/<a\b[^>]*data:/i);
    expect(html).toContain('a');
  });
});

describe('MessageBubble heading rendering', () => {
  it('renders every ATX heading level as its semantic heading element', () => {
    const html = renderMessage(
      '# Heading 1\n## Heading 2\n### Heading 3\n#### Heading 4\n##### Heading 5\n###### Heading 6',
    );

    for (let level = 1; level <= 6; level += 1) {
      expect(html).toContain(`<h${level}`);
      expect(html).toContain(`Heading ${level}</h${level}>`);
    }
  });

  it('preserves inline markdown inside a semantic heading', () => {
    const html = renderMessage('## **Production** architecture');
    expect(html).toMatch(/<h2[^>]*><strong>Production<\/strong> architecture<\/h2>/);
  });
});

describe('MessageBubble canonical agent activity', () => {
  it('renders the shared inline collapsed timeline and suppresses duplicate legacy tool rows', () => {
    const html = renderToStaticMarkup(
      <MessageBubble
        message={{
          id: 'assistant-activity',
          role: 'assistant',
          content: 'Finished.',
          toolCalls: [
            { id: 'legacy-tool', name: 'Legacy duplicate', args: {}, status: 'completed' },
          ],
          metadata: {
            agentActivity: {
              schemaVersion: 1,
              sessionId: 'session-1',
              turnId: 'turn-1',
              status: 'completed',
              startedAtMs: 1_000,
              updatedAtMs: 2_000,
              completedAtMs: 2_000,
              lastSequence: 2,
              usage: {},
              entries: [
                {
                  id: 'tool:canonical-tool',
                  kind: 'tool',
                  toolCallId: 'canonical-tool',
                  name: 'web_search',
                  category: 'web-search',
                  summary: 'Searched official sources',
                  status: 'completed',
                  startedAtMs: 1_100,
                  completedAtMs: 1_900,
                },
              ],
            },
          },
        }}
      />,
    );

    expect(html).toContain('Agent activity');
    expect(html).toContain('Searched official sources');
    expect(html).not.toContain('Done in 1s');
    expect(html).not.toContain('Legacy duplicate');
  });

  it('keeps a distinct provider-authored completion summary instead of the generic constant', () => {
    const html = renderToStaticMarkup(
      <MessageBubble
        message={{
          id: 'assistant-provider-summary',
          role: 'assistant',
          content: 'Finished.',
          metadata: {
            agentActivity: {
              schemaVersion: 1,
              sessionId: 'session-2',
              turnId: 'turn-2',
              status: 'completed',
              startedAtMs: 1_000,
              updatedAtMs: 2_000,
              completedAtMs: 2_000,
              lastSequence: 2,
              usage: {},
              entries: [
                {
                  id: 'tool:canonical-tool-2',
                  kind: 'tool',
                  toolCallId: 'canonical-tool-2',
                  name: 'web_search',
                  category: 'web-search',
                  summary: 'Found three matching changelog entries',
                  status: 'completed',
                  startedAtMs: 1_100,
                  completedAtMs: 1_900,
                },
              ],
            },
          },
        }}
      />,
    );

    expect(html).toContain('Found three matching changelog entries');
    expect(html).not.toContain('Searched the web');
  });

  it('renders fallback tool activity when a completed canonical envelope has no tool entries', () => {
    const html = renderToStaticMarkup(
      <MessageBubble
        message={{
          id: 'assistant-fallback-activity',
          role: 'assistant',
          content: 'Finished.',
          toolCalls: [{ id: 'fallback-tool', name: 'Web search', args: {}, status: 'completed' }],
          metadata: {
            agentActivity: {
              schemaVersion: 1,
              sessionId: 'session-1',
              turnId: 'turn-1',
              status: 'completed',
              startedAtMs: 1_000,
              updatedAtMs: 2_000,
              completedAtMs: 2_000,
              lastSequence: 2,
              entries: [],
            },
          },
        }}
      />,
    );

    expect(html).toContain('Web search');
  });
});

describe('MessageBubble long unbroken tokens', () => {
  const token = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'.repeat(4);

  it('lets the user bubble shrink and wrap anywhere', () => {
    const message: ChatMessage = {
      id: 'u1',
      role: 'user',
      content: token,
      createdAt: '2026-05-06T12:00:00.000Z',
    };
    const html = renderToStaticMarkup(<MessageBubble message={message} isLast={false} />);
    const bubble = html.match(/<div class="([^"]*)">ABCDEFGHIJ/);
    expect(bubble?.[1]).toContain('wrap-anywhere');
    expect(bubble?.[1]).toContain('min-w-0');
    expect(bubble?.[1]).toContain('max-w-full');
    expect(bubble?.[1]).not.toContain('break-words');
    expect(html).toMatch(/data-role="user"[^>]*class="[^"]*min-w-0/);
  });

  it('wraps long tokens in assistant prose, inline code and links', () => {
    const html = renderMessage(
      `${token}\n\n\`${token}\`\n\n[${token}](https://example.com/${token})`,
    );
    expect(html).toMatch(/<p class="[^"]*wrap-anywhere/);
    expect(html).toMatch(/<code class="[^"]*wrap-anywhere/);
    expect(html).toMatch(/<a [^>]*class="[^"]*wrap-anywhere/);
  });

  it('keeps fenced code scrolling instead of wrapping', () => {
    const html = renderMessage('```text\n' + token + '\n```');
    expect(html).toContain('code-block-container');
    expect(html).not.toMatch(/code-block-body[^>]*wrap-anywhere/);
  });
});

describe('user attachment download', () => {
  const FILE_URL = '/api/files/asset-1';

  function renderWithAttachment(size: number | undefined) {
    const message: ChatMessage = {
      id: 'u1',
      role: 'user',
      content: 'see attached',
      createdAt: '2026-05-06T12:00:00.000Z',
      attachments: [
        { id: 'asset-1', name: 'big.pdf', type: 'application/pdf', url: FILE_URL, size },
      ],
    };
    render(<MessageBubble message={message} isLast={false} />);
  }

  function spyOnAnchorClicks() {
    const clicked: Array<{ href: string; download: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.getAttribute('href') ?? '', download: this.download });
    });
    return clicked;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('saves a file above the inline limit by navigation, which the files route sends to storage', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const clicked = spyOnAnchorClicks();
    renderWithAttachment(MAX_CHAT_ATTACHMENT_BYTES + 1);

    fireEvent.click(screen.getByRole('button', { name: 'Download big.pdf' }));

    await waitFor(() => expect(clicked).toEqual([{ href: FILE_URL, download: 'big.pdf' }]));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('falls back to navigation when a file of unknown size is refused as too large to fetch', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 413 }));
    vi.stubGlobal('fetch', fetchMock);
    const clicked = spyOnAnchorClicks();
    renderWithAttachment(undefined);

    fireEvent.click(screen.getByRole('button', { name: 'Download big.pdf' }));

    await waitFor(() => expect(clicked).toEqual([{ href: FILE_URL, download: 'big.pdf' }]));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('still reads a small file into the page and saves the bytes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('%PDF')),
    );
    Object.assign(URL, { createObjectURL: () => 'blob:small', revokeObjectURL: () => {} });
    const clicked = spyOnAnchorClicks();
    renderWithAttachment(4);

    fireEvent.click(screen.getByRole('button', { name: 'Download big.pdf' }));

    await waitFor(() => expect(clicked).toEqual([{ href: 'blob:small', download: 'big.pdf' }]));
  });

  it('reports a download the route refuses for any other reason', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 429 })),
    );
    const clicked = spyOnAnchorClicks();
    renderWithAttachment(4);

    fireEvent.click(screen.getByRole('button', { name: 'Download big.pdf' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(clicked).toEqual([]);
  });
});
