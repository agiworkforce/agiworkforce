import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '@shared/stores/web-chat-store';
import { __resetComposerDraftStorageForTests } from './composer-draft-storage';
import { ChatComposerNew } from './ChatComposerNew';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

async function queue(text: string) {
  const textarea = screen.getByRole('textbox', { name: /message input/i });
  await userEvent.type(textarea, text);
  fireEvent.keyDown(textarea, { key: 'Enter' });
}

function box(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: /message input/i }) as HTMLTextAreaElement;
}

const CHAT = 'conv-1';
const OTHER_CHAT = 'conv-2';

/** Drops what a document keeps in memory; the browser's storage stays. */
function reloadDocument() {
  act(() => useChatStore.getState().reset());
  __resetComposerDraftStorageForTests();
  vi.spyOn(window.performance, 'getEntriesByType').mockReturnValue([
    { type: 'reload' },
  ] as unknown as PerformanceEntryList);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useChatStore.getState().reset();
  __resetComposerDraftStorageForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('follow-up queue holds more than one message (COMPOSER-005)', () => {
  it('keeps Stop in reach, in grey before the blue Send, while a follow-up is typed', async () => {
    const onStop = vi.fn();
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} onStop={onStop} isLoading isGenerating />);

    expect(screen.queryByRole('button', { name: 'Send update' })).toBeNull();
    await userEvent.type(box(), 'one more thing');

    const stop = screen.getByRole('button', { name: 'Stop the current response' });
    const send = screen.getByRole('button', { name: 'Send update' });
    expect(stop.compareDocumentPosition(send)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(stop).toHaveClass('bg-muted');
    fireEvent.click(stop);
    expect(onStop).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    expect(box().value).toBe('one more thing');
  });

  it('keeps both follow-ups instead of letting the second overwrite the first', async () => {
    const onSend = vi.fn();
    const { rerender } = render(<ChatComposerNew onSend={onSend} isLoading isGenerating />);

    await queue('first follow up');
    await queue('second follow up');

    expect(screen.getAllByTestId('queued-followup')).toHaveLength(2);
    expect(screen.getByText(/first follow up/)).not.toBeNull();
    expect(screen.getByText(/second follow up/)).not.toBeNull();

    // One message per finished turn: the server rejects concurrent turns on a
    // conversation, so the queue must not flush everything at once.
    rerender(<ChatComposerNew onSend={onSend} isLoading={false} isGenerating={false} />);
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe('first follow up');
    expect(screen.getAllByTestId('queued-followup')).toHaveLength(1);

    rerender(<ChatComposerNew onSend={onSend} isLoading isGenerating />);
    rerender(<ChatComposerNew onSend={onSend} isLoading={false} isGenerating={false} />);
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
    expect(onSend.mock.calls[1]?.[0]).toBe('second follow up');
    expect(screen.queryAllByTestId('queued-followup')).toHaveLength(0);
  });

  it('marks a delivered follow-up as queued, and a message sent from the draft as not, so a host that holds one back knows which the composer still has', async () => {
    const onSend = vi.fn();
    const { rerender } = render(<ChatComposerNew onSend={onSend} isLoading isGenerating />);

    await queue('queued while a reply ran');
    rerender(<ChatComposerNew onSend={onSend} isLoading={false} isGenerating={false} />);
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    await queue('sent from the draft');
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));

    expect(onSend.mock.calls[0]?.[3]).toMatchObject({ queuedFollowUp: true });
    expect(onSend.mock.calls[1]?.[0]).toBe('sent from the draft');
    expect(onSend.mock.calls[1]?.[3]).not.toHaveProperty('queuedFollowUp');
  });

  it('cancels one queued message without dropping the others', async () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} isLoading isGenerating />);

    await queue('keep me');
    await queue('drop me');

    fireEvent.click(screen.getByRole('button', { name: 'Remove queued message: drop me' }));

    expect(screen.getAllByTestId('queued-followup')).toHaveLength(1);
    expect(screen.getByText(/keep me/)).not.toBeNull();
  });

  it('edits a queued message in place rather than appending a duplicate', async () => {
    const onSend = vi.fn();
    const { rerender } = render(<ChatComposerNew onSend={onSend} isLoading isGenerating />);

    await queue('typo herre');
    await queue('second follow up');

    fireEvent.click(screen.getByRole('button', { name: 'Edit queued message: typo herre' }));
    const textarea = screen.getByRole('textbox', { name: /message input/i }) as HTMLTextAreaElement;
    expect(textarea.value).toBe('typo herre');

    await act(async () => {
      fireEvent.change(textarea, { target: { value: 'typo here' } });
    });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(screen.getAllByTestId('queued-followup')).toHaveLength(2);
    expect(screen.queryByText(/typo herre/)).toBeNull();

    rerender(<ChatComposerNew onSend={onSend} isLoading={false} isGenerating={false} />);
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe('typo here');
  });
});

describe('the outline of the box when a waiting message is edited', () => {
  async function waiting() {
    render(<ChatComposerNew onSend={vi.fn()} isLoading isGenerating />);
    await queue('change me');
    box().blur();
    return screen.getByRole('button', { name: 'Edit queued message: change me' });
  }

  it('stays away after a press with the mouse', async () => {
    await userEvent.click(await waiting());
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute('data-pointer-focus');
  });

  it('is drawn when the keyboard pressed the button', async () => {
    (await waiting()).focus();
    await userEvent.keyboard('{Enter}');
    expect(box()).toHaveFocus();
    expect(box()).not.toHaveAttribute('data-pointer-focus');
  });
});

describe('a queued message survives leaving its page', () => {
  it('comes back after a reload as queued, and is sent only when the person says so', async () => {
    const onSend = vi.fn();
    const first = render(
      <ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading isGenerating />,
    );
    await queue('do not lose me');
    first.unmount();
    reloadDocument();

    render(<ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading={false} />);

    expect(await screen.findByText(/Queued: do not lose me/)).toBeInTheDocument();
    expect(box().value).toBe('');
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Send now: do not lose me' }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[0]).toBe('do not lose me');
    expect(onSend.mock.calls[0]?.[3]).toMatchObject({ queuedFollowUp: true });
    expect(screen.queryByTestId('queued-followup')).toBeNull();
    expect(JSON.stringify({ ...localStorage })).not.toContain('do not lose me');
  });

  it('goes with the reply the reload came back to', async () => {
    const onSend = vi.fn();
    const first = render(
      <ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading isGenerating />,
    );
    await queue('after this answer');
    first.unmount();
    reloadDocument();

    const { rerender } = render(
      <ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading isGenerating />,
    );
    await screen.findByText(/after this answer/);
    rerender(<ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading={false} />);

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe('after this answer');
  });

  it('stays with its chat while another chat is open, and says so', async () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading isGenerating />,
    );
    await queue('for the first chat');

    rerender(<ChatComposerNew onSend={onSend} conversationId={OTHER_CHAT} isLoading={false} />);
    expect(screen.queryByTestId('queued-followup')).toBeNull();
    expect(
      screen.getByText(
        /A queued message is waiting in the chat you left\. Open that chat to send it\./,
      ),
    ).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();

    rerender(<ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading={false} />);
    expect(screen.getByText(/Queued: for the first chat/)).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('is mentioned in the next chat when that one has a composer of its own', async () => {
    const first = render(
      <ChatComposerNew onSend={vi.fn()} conversationId={CHAT} isLoading isGenerating />,
    );
    await queue('for the first chat');
    first.unmount();

    const second = render(<ChatComposerNew onSend={vi.fn()} conversationId={OTHER_CHAT} />);
    expect(
      screen.getByText(
        /A queued message is waiting in the chat you left\. Open that chat to send it\./,
      ),
    ).toBeInTheDocument();

    second.unmount();
    render(<ChatComposerNew onSend={vi.fn()} conversationId={OTHER_CHAT} />);
    expect(
      screen.queryByText(
        /A queued message is waiting in the chat you left\. Open that chat to send it\./,
      ),
    ).toBeNull();
  });

  it('follows a new chat onto its saved id and is sent when the reply ends', async () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <ChatComposerNew onSend={onSend} conversationId="placeholder" isLoading isGenerating />,
    );
    await queue('second question');
    act(() => useChatStore.getState().renameConversationId('placeholder', CHAT));
    rerender(<ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading isGenerating />);
    expect(
      screen.queryByText(
        /A queued message is waiting in the chat you left\. Open that chat to send it\./,
      ),
    ).toBeNull();
    rerender(<ChatComposerNew onSend={onSend} conversationId={CHAT} isLoading={false} />);

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe('second question');
  });

  it('is forgotten with the account that wrote it', async () => {
    const first = render(
      <ChatComposerNew onSend={vi.fn()} conversationId={CHAT} isLoading isGenerating />,
    );
    await queue('only mine');
    expect(JSON.stringify({ ...localStorage })).toContain('only mine');
    const { cleanupAllStores } = await import('@shared/stores/authentication-store');
    await act(async () => {
      await cleanupAllStores();
    });
    first.unmount();

    expect(JSON.stringify({ ...localStorage })).not.toContain('only mine');
  });
});

describe('a queued message being edited is held', () => {
  it('does not go out with its old words when the reply ends, nor let a later one pass it', async () => {
    const onSend = vi.fn();
    const { rerender } = render(<ChatComposerNew onSend={onSend} isLoading isGenerating />);
    await queue('old words');
    await queue('later message');
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued message: old words' }));
    fireEvent.change(box(), { target: { value: 'new words' } });

    rerender(<ChatComposerNew onSend={onSend} isLoading={false} isGenerating={false} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText(/Editing: old words/)).toBeInTheDocument();
    expect(box().value).toBe('new words');

    fireEvent.keyDown(box(), { key: 'Enter' });
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe('new words');
    expect(screen.getAllByTestId('queued-followup')).toHaveLength(1);
    expect(screen.getByText(/later message/)).toBeInTheDocument();
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));
