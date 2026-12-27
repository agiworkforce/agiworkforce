import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { render, screen } from '@testing-library/react';
import { getModels, isModelLive } from '@agiworkforce/types';
import { MessageBubble } from './MessageBubble';

beforeEach(() => {
  useSettingsStore.setState({ showModelName: true });
});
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

const SERVED_MODEL = getModels({ requireCapabilities: { streaming: true } }).find(
  (model) => isModelLive(model) && model.modelType !== 'image' && model.modelType !== 'video',
);
if (!SERVED_MODEL) throw new Error('The canonical model catalog must expose a live chat model');

function renderAnswer() {
  render(
    <MessageBubble
      message={{
        id: 'msg-answer',
        role: 'assistant',
        content: 'Hello',
        timestamp: new Date('2026-11-26T12:00:00Z'),
        isStreaming: false,
        metadata: { model: SERVED_MODEL?.id },
      }}
      onRegenerate={vi.fn()}
      onBranch={vi.fn()}
    />,
  );
}

function classesOf(element: Element): string[] {
  return element.className.split(/\s+/);
}

describe('MessageBubble action row fit', () => {
  it('packs 28px buttons with 16px icons without gaps, growing to 44px only on a coarse pointer', () => {
    renderAnswer();
    const row = screen.getByTestId('message-action-row');
    expect(classesOf(row)).toContain('gap-0');
    expect(classesOf(row)).not.toContain('gap-1');
    for (const label of ['Copy message', 'Good response', 'Regenerate response']) {
      const button = screen.getByLabelText(label);
      expect(classesOf(button)).toEqual(
        expect.arrayContaining(['h-7', 'w-7', 'pointer-coarse:h-11', 'pointer-coarse:w-11']),
      );
      expect(classesOf(button)).not.toContain('h-11');
    }
  });

  it('lets the model name shrink beside the icons instead of wrapping onto its own line', () => {
    renderAnswer();
    const name = screen.getByTestId('message-answered-by');
    expect(classesOf(name)).toEqual(
      expect.arrayContaining(['min-w-0', 'flex-1', 'basis-0', 'truncate', 'text-caption']),
    );
    expect(classesOf(name)).not.toContain('max-w-full');
    expect(classesOf(name)).toContain('text-[var(--chat-text-muted)]');
  });
});
