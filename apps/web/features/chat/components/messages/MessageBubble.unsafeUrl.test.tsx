import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MessageBubble } from './MessageBubble';

type UnifiedChatModule = typeof import('@agiworkforce/unified-chat');

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<UnifiedChatModule>();
  return {
    ...actual,
    MarkdownContent: ({ content }: { content: string }) => (
      <span data-testid="markdown-content">{content}</span>
    ),
  };
});

afterEach(cleanup);

const UNSAFE_ADDRESSES: ReadonlyArray<readonly [string, string]> = [
  ['javascript:', 'javascript:alert(document.cookie)'],
  ['data:', 'data:text/html,<script>alert(1)</script>'],
  ['host-less', 'attacker.example/report.pdf'],
  ['protocol-relative', '//attacker.example/report.pdf'],
  ['backslash', '/\\attacker.example/report.pdf'],
  ['tab after the slash', '/\t/attacker.example/report.pdf'],
  ['newline after the slash', '/\n/attacker.example/report.pdf'],
  ['sentinel host, protocol-relative', '//in-app.invalid/report.pdf'],
  ['sentinel host, backslash', '/\\in-app.invalid/report.pdf'],
  ['sentinel host, tab', '/\t/in-app.invalid/report.pdf'],
  ['sentinel host with credentials', '//u:p@in-app.invalid/report.pdf'],
  ['another origin blob:', 'blob:https://attacker.example/0b9d4b5e'],
];

function messageWith(fields: Record<string, unknown>) {
  return {
    id: 'msg-unsafe',
    role: 'assistant' as const,
    content: '',
    timestamp: new Date('2026-12-19T12:00:00Z'),
    isStreaming: false,
    sessionId: 'conv-unsafe-url',
    ...fields,
  } as never;
}

function attachment(url: string, type: string, name: string) {
  return { id: `att-${name}`, name, type, size: 2048, url };
}

describe('MessageBubble · attachment addresses that are not a path of this app or http(s)', () => {
  it.each(UNSAFE_ADDRESSES)('renders a %s file attachment as plain text', (_, url) => {
    render(
      <MessageBubble
        message={messageWith({
          attachments: [attachment(url, 'application/pdf', 'report.pdf')],
        })}
      />,
    );

    expect(screen.getByText('report.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /report\.pdf/i })).toBeNull();
    const hrefs = Array.from(document.querySelectorAll('[href]'), (node) =>
      node.getAttribute('href'),
    );
    expect(hrefs).not.toContain(url);
  });

  it.each(UNSAFE_ADDRESSES)(
    'loads no image and opens no viewer for a %s image attachment',
    (_, url) => {
      render(
        <MessageBubble
          message={messageWith({ attachments: [attachment(url, 'image/png', 'diagram.png')] })}
        />,
      );

      expect(screen.getByText('diagram.png')).toBeInTheDocument();
      expect(screen.queryByAltText('diagram.png')).toBeNull();
      expect(screen.queryByRole('button', { name: /view diagram\.png full size/i })).toBeNull();
    },
  );

  it.each([
    ['a path of this app', '/api/files/att-1'],
    ['an https address', 'https://files.example.org/report.pdf?sig=abc'],
    ['a blob: this page minted', `blob:${window.location.origin}/2f1c`],
  ])('links %s as written', (_, url) => {
    render(
      <MessageBubble
        message={messageWith({
          attachments: [
            attachment(url, 'application/pdf', 'report.pdf'),
            attachment(url, 'image/png', 'diagram.png'),
          ],
        })}
      />,
    );

    expect(screen.getByRole('link', { name: /report\.pdf/i })).toHaveAttribute('href', url);
    expect(screen.getByAltText('diagram.png')).toHaveAttribute('src', url);
    fireEvent.click(screen.getByRole('button', { name: /view diagram\.png full size/i }));
    expect(screen.getByRole('dialog', { name: /image preview/i })).toBeInTheDocument();
  });
});

describe('MessageBubble · generated video addresses that are not a path of this app or http(s)', () => {
  it.each(UNSAFE_ADDRESSES)('plays nothing and offers no download for a %s video', (_, url) => {
    render(
      <MessageBubble
        message={messageWith({ metadata: { toolType: 'video-generation', videoUrl: url } })}
      />,
    );

    expect(document.querySelector('video')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Download video' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.getByText('Video failed to load')).toBeInTheDocument();
  });

  it('plays and downloads a video served by this app', () => {
    const url = '/api/files/11111111-1111-4111-8111-111111111111';
    render(
      <MessageBubble
        message={messageWith({ metadata: { toolType: 'video-generation', videoUrl: url } })}
      />,
    );

    expect(document.querySelector('video')).toHaveAttribute('src', url);
    expect(screen.getByLabelText('Download video')).toHaveAttribute('href', url);
  });
});

const PREVIEWED_GENERATED_KINDS: ReadonlyArray<readonly [string, string, string]> = [
  ['csv', 'table.csv', 'text/csv'],
  ['xlsx', 'budget.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  [
    'pptx',
    'deck.pptx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
];

const ARTIFACT_ROUTES_PREFIX = '/api/artifacts/';

function generatedFile(kind: string, fileName: string, mimeType: string, uri: string) {
  return { id: `gf-${kind}`, fileName, mimeType, uri, byteCount: 1024, kind };
}

describe('MessageBubble · generated file previews from addresses that are not a path of this app', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(
    PREVIEWED_GENERATED_KINDS.flatMap(([kind, fileName, mimeType]) =>
      [...UNSAFE_ADDRESSES, ['absolute https', 'https://attacker.example/x'] as const].map(
        ([label, uri]) => [`${kind} at a ${label}`, kind, fileName, mimeType, uri] as const,
      ),
    ),
  )('fetches nothing for a %s address', async (_, kind, fileName, mimeType, uri) => {
    const fetchMock = vi.fn((_input: RequestInfo | URL) => Promise.resolve(new Response('a,b')));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MessageBubble
        message={messageWith({
          id: `msg-unsafe-${kind}`,
          metadata: { generatedFiles: [generatedFile(kind, fileName, mimeType, uri)] },
        })}
      />,
    );

    await new Promise((resolve) => setTimeout(resolve, 0));
    const fetched = fetchMock.mock.calls.map(([input]) => String(input));
    expect(fetched.filter((url) => !url.startsWith(ARTIFACT_ROUTES_PREFIX))).toEqual([]);
  });

  it.each(PREVIEWED_GENERATED_KINDS)(
    'fetches the preview of a %s file served by this app',
    async (kind, fileName, mimeType) => {
      const fetchMock = vi.fn((_input: RequestInfo | URL) => Promise.resolve(new Response('a,b')));
      vi.stubGlobal('fetch', fetchMock);
      const uri = `/api/files/gf-${kind}`;
      render(
        <MessageBubble
          message={messageWith({
            id: `msg-safe-${kind}`,
            metadata: { generatedFiles: [generatedFile(kind, fileName, mimeType, uri)] },
          })}
        />,
      );

      await waitFor(() =>
        expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(uri),
      );
    },
  );
});
