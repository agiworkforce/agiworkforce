import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';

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

const CONVERSATION_ID = 'conv-1';
const REASON = 'Your plan usage for this billing period is used up.';
const RESET_AT = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
const ACTION_LABEL = 'Buy credits';

function input() {
  return screen.getByRole('textbox', { name: /message input/i });
}

beforeEach(() => {
  useChatStore.getState().reset();
  resetSendPendingFlagForTests();
});

describe('WEB-CHAT-MESSAGE-LIST-ACCOUNT-WIDE-QUOTA-01 · composer', () => {
  it('says why it is blocked and offers the recovery the server asked for', () => {
    const onRecover = vi.fn();
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{
          reason: REASON,
          resetAt: RESET_AT,
          actionLabel: ACTION_LABEL,
          onRecover,
        }}
      />,
    );

    const banner = screen.getByTestId('composer-usage-block');
    expect(banner.textContent).toContain(REASON);
    expect(banner.textContent).toMatch(/Resets in (3 hours|2 hr 59 min)\./);

    fireEvent.click(screen.getByRole('button', { name: ACTION_LABEL }));
    expect(onRecover).toHaveBeenCalledTimes(1);
  });

  it('refuses the send and routes the attempt to the recovery instead', () => {
    const onSend = vi.fn();
    const onRecover = vi.fn();
    render(
      <ChatComposerNew
        onSend={onSend}
        conversationId={CONVERSATION_ID}
        usageBlock={{ reason: REASON, actionLabel: ACTION_LABEL, onRecover }}
      />,
    );

    fireEvent.change(input(), { target: { value: 'one more question' } });
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(onSend).not.toHaveBeenCalled();
    expect(onRecover).toHaveBeenCalledTimes(1);
    expect(input()).toHaveValue('one more question');
  });

  it('stays usable for a block that clears outside the chat, and a send still goes out', () => {
    const onSend = vi.fn();
    const onRecover = vi.fn();
    render(
      <ChatComposerNew
        onSend={onSend}
        conversationId={CONVERSATION_ID}
        usageBlock={{
          reason: REASON,
          actionLabel: 'Contact support',
          onRecover,
          allowsRetry: true,
        }}
      />,
    );

    expect(screen.getByTestId('composer-usage-block').textContent).toContain(REASON);
    expect(screen.getAllByRole('button', { name: 'Contact support' })).toHaveLength(1);
    expect(input()).not.toBeDisabled();

    fireEvent.change(input(), { target: { value: 'try again' } });
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onRecover).not.toHaveBeenCalled();
  });

  it('keeps the input disabled for a block without allowsRetry', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{ reason: REASON, actionLabel: ACTION_LABEL, onRecover: vi.fn() }}
      />,
    );

    expect(input()).toBeDisabled();
  });

  // The leader's usage states name the wait, and a wait formatted once and left
  // alone stops being true while the banner is still on screen.
  it('keeps the wait current instead of freezing it at the moment of refusal', () => {
    vi.useFakeTimers();
    try {
      render(
        <ChatComposerNew
          onSend={vi.fn()}
          conversationId={CONVERSATION_ID}
          usageBlock={{ reason: REASON, resetAt: new Date(Date.now() + 3_600_000).toISOString() }}
        />,
      );

      expect(screen.getByTestId('composer-usage-block').textContent).toMatch(/Resets in 1 hour\./);

      act(() => {
        vi.advanceTimersByTime(31 * 60 * 1000);
      });

      expect(screen.getByTestId('composer-usage-block').textContent).toMatch(
        /Resets in 29 min\.|Resets in 28 min\./,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers to notify the user when the limit resets and says once it is set', async () => {
    let settle: (outcome: 'set') => void = () => {};
    const onRemindAtReset = vi.fn(() => new Promise<'set'>((resolve) => (settle = resolve)));
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{ reason: REASON, resetAt: RESET_AT, onRemindAtReset }}
      />,
    );

    const remind = screen.getByRole('button', { name: 'Notify me when it resets' });
    fireEvent.click(remind);

    expect(onRemindAtReset).toHaveBeenCalledTimes(1);
    expect(remind).toBeDisabled();
    await act(async () => settle('set'));
    expect(screen.getByTestId('composer-usage-reminder-status')).toHaveTextContent(
      'We will notify you when it resets.',
    );
    expect(screen.queryByRole('button', { name: 'Notify me when it resets' })).toBeNull();
  });

  it('says why no reminder can arrive instead of pretending one was set', async () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{
          reason: REASON,
          resetAt: RESET_AT,
          onRemindAtReset: vi.fn(async () => 'blocked' as const),
        }}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Notify me when it resets' }));
    });

    expect(screen.getByTestId('composer-usage-reminder-status')).toHaveTextContent(
      'Notifications are blocked for this site in your browser settings.',
    );
  });

  it('offers no reminder when the refusal carried no reset time', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{ reason: REASON, onRemindAtReset: vi.fn() }}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Notify me when it resets' })).toBeNull();
  });

  it('stays out of the way when the account has capacity', () => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId={CONVERSATION_ID} />);

    expect(screen.queryByTestId('composer-usage-block')).toBeNull();
  });

  it('shows one banner, not two, when the free trial is also exhausted', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        freeTrial={{ enabled: true, limitReached: true }}
        usageBlock={{ reason: REASON, actionLabel: ACTION_LABEL, onRecover: vi.fn() }}
      />,
    );

    expect(screen.getByText('Free usage limit reached. Upgrade to continue.')).toBeInTheDocument();
    expect(screen.queryByTestId('composer-usage-block')).toBeNull();
  });

  it('renders the reason alone when the block offers no way out', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{ reason: REASON }}
      />,
    );

    expect(screen.getByTestId('composer-usage-block').textContent).toContain(REASON);
    expect(screen.queryByRole('button', { name: ACTION_LABEL })).toBeNull();
  });

  it('shows the block as its own card above the composer, not inside it', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{ reason: REASON, actionLabel: ACTION_LABEL, onRecover: vi.fn() }}
      />,
    );

    const card = document.getElementById('chat-composer') as HTMLElement;
    const block = screen.getByTestId('composer-usage-block');
    expect(card.contains(block)).toBe(false);
    expect(block.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: ACTION_LABEL })).toBeTruthy();
  });

  it('shows the exhausted free trial notice the same way, with Upgrade', () => {
    const onUpgradeRequest = vi.fn();
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        freeTrial={{ enabled: true, limitReached: true }}
        onUpgradeRequest={onUpgradeRequest}
      />,
    );
    const card = document.getElementById('chat-composer') as HTMLElement;
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toContain('Free usage limit reached. Upgrade to continue.');
    expect(card.contains(notice)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
  });

  it('renders a host notice as the first section inside the card and removes only it on dismissal', () => {
    const { rerender } = render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        notice={<div data-testid="host-notice">notice</div>}
      />,
    );
    const card = document.getElementById('chat-composer') as HTMLElement;
    const childCount = card.childElementCount;
    expect(card.firstElementChild).toBe(screen.getByTestId('host-notice'));

    rerender(<ChatComposerNew onSend={vi.fn()} conversationId={CONVERSATION_ID} notice={null} />);
    expect(screen.queryByTestId('host-notice')).toBeNull();
    expect(document.getElementById('chat-composer')).toBe(card);
    expect(card.childElementCount).toBe(childCount - 1);
    expect(card.className).toContain('rounded-2xl');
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
