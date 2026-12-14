import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MessageBubble } from './MessageBubble';
import { isMessageContentPending } from './message-content-pending';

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

describe('MessageBubble content stand-in', () => {
  it('marks the row as pending until its text renders, then clears the mark', async () => {
    const { container } = render(
      <MessageBubble
        message={{
          id: 'msg-pending',
          role: 'user',
          content: 'zephyrquill older note',
          timestamp: new Date('2026-12-01T10:00:00Z'),
          isStreaming: false,
        }}
      />,
    );

    const row = container.querySelector<HTMLElement>('[data-message-id="msg-pending"]');
    expect(row).not.toBeNull();
    expect(isMessageContentPending(row!)).toBe(true);
    expect(row!.textContent).not.toContain('zephyrquill');

    expect(await screen.findByTestId('markdown-content')).toHaveTextContent(
      'zephyrquill older note',
    );
    expect(isMessageContentPending(row!)).toBe(false);
  });
});
