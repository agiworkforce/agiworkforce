import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
type ScanModule0 = typeof import('@agiworkforce/unified-chat');

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
  };
});

import {
  MessageBubble,
  MessageInlineEditProvider,
  type MessageInlineEditController,
} from '../MessageBubble';

function userMessage(id = 'msg-1') {
  return {
    id,
    role: 'user' as const,
    content: 'The message the user wants back',
    timestamp: new Date('2026-09-13T00:00:00.000Z'),
    sessionId: 'conv-1',
  };
}

function renderWithController(controller: MessageInlineEditController, id = 'msg-1') {
  render(
    <MessageInlineEditProvider value={controller}>
      <MessageBubble message={userMessage(id)} />
    </MessageInlineEditProvider>,
  );
}

/**
 * ArrowUp on an empty composer is the surface asking for the last user turn,
 * and the transcript owns the editor, so the request reaches the bubble
 * through the same controller a click on Edit uses.
 */
describe('a surface asking the bubble to open its editor', () => {
  it('opens the editor for the message the surface named', () => {
    const controller: MessageInlineEditController = {
      beginEdit: () => true,
      submitEdit: vi.fn(),
      requestedEditMessageId: 'msg-1',
      onEditRequestHandled: vi.fn(),
    };

    renderWithController(controller);

    expect(screen.getByRole('textbox')).toHaveValue('The message the user wants back');
    expect(controller.onEditRequestHandled).toHaveBeenCalledTimes(1);
  });

  it('leaves a message the surface did not name alone', () => {
    const controller: MessageInlineEditController = {
      beginEdit: () => true,
      submitEdit: vi.fn(),
      requestedEditMessageId: 'another-message',
      onEditRequestHandled: vi.fn(),
    };

    renderWithController(controller);

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(controller.onEditRequestHandled).not.toHaveBeenCalled();
  });

  it('respects a refusal from the surface guard', () => {
    const controller: MessageInlineEditController = {
      beginEdit: () => false,
      submitEdit: vi.fn(),
      requestedEditMessageId: 'msg-1',
      onEditRequestHandled: vi.fn(),
    };

    renderWithController(controller);

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(controller.onEditRequestHandled).toHaveBeenCalledTimes(1);
  });
});

describe('the Edit control while a reply streams', () => {
  function renderEditable(controller: MessageInlineEditController) {
    render(
      <MessageInlineEditProvider value={controller}>
        <MessageBubble message={userMessage()} onEdit={vi.fn()} />
      </MessageInlineEditProvider>,
    );
    return screen.getByRole('button', { name: 'Edit message' });
  }

  it('is disabled while the surface refuses edits, rather than doing nothing on click', () => {
    const beginEdit = vi.fn(() => false);
    const button = renderEditable({ beginEdit, submitEdit: vi.fn(), editPaused: true });

    expect(button).toBeDisabled();
  });

  it('opens the editor once the reply has finished', () => {
    const beginEdit = vi.fn(() => true);
    const button = renderEditable({ beginEdit, submitEdit: vi.fn(), editPaused: false });

    expect(button).not.toBeDisabled();
    button.click();
    expect(beginEdit).toHaveBeenCalledWith('msg-1');
  });
});

describe('an open edit whose row leaves the page', () => {
  function editing() {
    const controller: MessageInlineEditController = {
      beginEdit: () => true,
      submitEdit: vi.fn(),
      editDrafts: new Map(),
    };
    const row = (shown: boolean) => (
      <MessageInlineEditProvider value={controller}>
        {shown ? <MessageBubble message={userMessage()} onEdit={vi.fn()} /> : null}
      </MessageInlineEditProvider>
    );
    const view = render(row(true));
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    return {
      controller,
      scrollAwayAndBack: () => {
        view.rerender(row(false));
        view.rerender(row(true));
      },
    };
  }

  it('is still open with the typed text when the row comes back, without taking the focus', () => {
    const { scrollAwayAndBack } = editing();
    expect(screen.getByRole('textbox')).toHaveFocus();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A longer question' } });
    scrollAwayAndBack();
    expect(screen.getByRole('textbox')).toHaveValue('A longer question');
    expect(screen.getByRole('textbox')).not.toHaveFocus();
  });

  it.each([
    ['cancelled', 'Cancel'],
    ['saved', 'Save & Retry'],
  ])('stays closed once it was %s', (_ending, button) => {
    const { scrollAwayAndBack } = editing();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A longer question' } });
    fireEvent.click(screen.getByRole('button', { name: button }));
    scrollAwayAndBack();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
