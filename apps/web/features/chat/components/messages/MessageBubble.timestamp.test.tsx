import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getManagedModelPresentationLabel } from '@agiworkforce/unified-chat';
import { getModels, isModelLive } from '@agiworkforce/types';
import { MessageBubble } from './MessageBubble';
import { sentAtLabel } from './sent-at-label';

beforeEach(() => {
  useSettingsStore.setState({ showModelName: true });
});
type ScanModule0 = typeof import('@agiworkforce/unified-chat');

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    MarkdownContent: ({ content }: { content: string }) => (
      <span data-testid="markdown-content">{content}</span>
    ),
  };
});

const SENT_AT = new Date('2024-05-04T15:37:00Z');

const SERVED_MODEL = getModels({ requireCapabilities: { streaming: true } }).find(
  (model) => isModelLive(model) && model.modelType !== 'image' && model.modelType !== 'video',
);
if (!SERVED_MODEL) throw new Error('The canonical model catalog must expose a live chat model');
const SERVED_LABEL = getManagedModelPresentationLabel(SERVED_MODEL.id);

function message(role: 'user' | 'assistant') {
  return {
    id: `msg-${role}`,
    role,
    content: 'Hello',
    timestamp: SENT_AT,
    isStreaming: false,
  };
}

describe('MessageBubble timestamp (CLR-03)', () => {
  it.each(['assistant', 'user'] as const)(
    'keeps the time a %s message was sent under More, not in the action row',
    async (role) => {
      const user = userEvent.setup();
      render(<MessageBubble message={message(role)} />);

      expect(screen.queryByTestId('message-timestamp')).toBeNull();
      await user.click(screen.getByLabelText('More message actions'));

      const stamp = screen.getByTestId('message-timestamp');
      expect(stamp.tagName).toBe('TIME');
      expect(stamp.getAttribute('dateTime')).toBe(SENT_AT.toISOString());
      expect(stamp.getAttribute('title')).toBe(SENT_AT.toLocaleString());
      expect(stamp.textContent).toBe(sentAtLabel(SENT_AT));
      expect(stamp.textContent).toContain('2024');
    },
  );

  it('names the model that answered on the turn itself, not only under More', () => {
    render(
      <MessageBubble message={{ ...message('assistant'), metadata: { model: SERVED_MODEL.id } }} />,
    );

    expect(screen.getByTestId('message-answered-by')).toHaveTextContent(SERVED_LABEL);
  });

  it('names the model that answered, not the one picked, when the turn was served by another (REGEN-01)', () => {
    const picked = getModels({ requireCapabilities: { streaming: true } }).find(
      (model) =>
        isModelLive(model) &&
        model.id !== SERVED_MODEL.id &&
        getManagedModelPresentationLabel(model.id) !== SERVED_LABEL,
    );
    if (!picked) throw new Error('The canonical model catalog must expose a second chat model');

    render(
      <MessageBubble
        message={{
          ...message('assistant'),
          metadata: { model: SERVED_MODEL.id, requestedModel: picked.id },
        }}
      />,
    );

    const chip = screen.getByTestId('message-answered-by');
    expect(chip).toHaveTextContent(SERVED_LABEL);
    expect(chip).not.toHaveTextContent(getManagedModelPresentationLabel(picked.id));
    expect(chip.textContent ?? '').not.toMatch(/limit|usage|allowance/i);
  });

  it('says Auto chose the model when the composer asked for Auto', () => {
    render(
      <MessageBubble
        message={{
          ...message('assistant'),
          metadata: { model: SERVED_MODEL.id, requestedModel: 'auto' },
        }}
      />,
    );

    expect(screen.getByTestId('message-answered-by')).toHaveTextContent(
      `Auto chose ${SERVED_LABEL}`,
    );
  });

  it('keeps the conversational attribution when an image tool used another model', () => {
    const imageModel = getModels({
      modelTypes: ['image'],
      requireCapabilities: { imageGen: true },
    }).find(isModelLive);
    if (!imageModel) throw new Error('The canonical model catalog must expose an image model');
    render(
      <MessageBubble
        message={{
          ...message('assistant'),
          model: SERVED_MODEL.id,
          metadata: { model: SERVED_MODEL.id, imageGenModel: imageModel.id },
        }}
      />,
    );
    expect(screen.getByTestId('message-answered-by')).toHaveTextContent(SERVED_LABEL);
  });

  it('keeps the chip visible under the reply while the setting is on', () => {
    render(
      <MessageBubble message={{ ...message('assistant'), metadata: { model: SERVED_MODEL.id } }} />,
    );

    const chip = screen.getByTestId('message-answered-by');
    for (const hidden of [
      'opacity-0',
      'group-hover:opacity-100',
      'group-focus-within:opacity-100',
      'pointer-coarse:opacity-100',
    ]) {
      expect(chip).not.toHaveClass(hidden);
    }
  });

  it('hides the model name under the reply by default and keeps it in the More menu', async () => {
    useSettingsStore.setState({ showModelName: false });
    const user = userEvent.setup();
    render(
      <MessageBubble message={{ ...message('assistant'), metadata: { model: SERVED_MODEL.id } }} />,
    );

    expect(screen.queryByTestId('message-answered-by')).toBeNull();
    await user.click(screen.getByLabelText('More message actions'));
    expect(screen.getByText(SERVED_LABEL)).toBeInTheDocument();
  });

  it('shows the model name under the reply once the preference is on', () => {
    useSettingsStore.setState({ showModelName: true });
    render(
      <MessageBubble message={{ ...message('assistant'), metadata: { model: SERVED_MODEL.id } }} />,
    );

    expect(screen.getByTestId('message-answered-by')).toHaveTextContent(SERVED_LABEL);
  });

  it('claims no model on a user turn or on an unresolved Auto turn', () => {
    const { rerender } = render(
      <MessageBubble message={{ ...message('user'), metadata: { model: SERVED_MODEL.id } }} />,
    );
    expect(screen.queryByTestId('message-answered-by')).toBeNull();

    rerender(<MessageBubble message={{ ...message('assistant'), metadata: { model: 'auto' } }} />);
    expect(screen.queryByTestId('message-answered-by')).toBeNull();
  });

  it('offers no timestamp while the response is still streaming', () => {
    render(<MessageBubble message={{ ...message('assistant'), isStreaming: true }} />);

    expect(screen.queryByLabelText('More message actions')).toBeNull();
    expect(screen.queryByTestId('message-timestamp')).toBeNull();
  });
});
