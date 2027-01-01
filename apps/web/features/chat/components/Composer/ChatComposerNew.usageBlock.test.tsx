import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useFreeTrialStore } from '@features/chat/stores/freeTrialStore';
import type { AccountUsageBlock } from '@features/chat/stores/account-usage-block';
import { useFreeLimitHydration } from '@features/chat/hooks/use-free-limit-hydration';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { baseInitOptions } from '@agiworkforce/i18n';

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
const RESET_AT = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
const RESET_MOMENT = new Date(RESET_AT).toLocaleString(undefined, {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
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
    expect(banner.textContent).toContain(`Resets ${RESET_MOMENT}.`);

    fireEvent.click(screen.getByRole('button', { name: ACTION_LABEL }));
    expect(onRecover).toHaveBeenCalledTimes(1);
  });

  it('says it in the place the page gives it, so the box does not move', () => {
    const slot = document.body.appendChild(document.createElement('div'));
    const view = render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        noticeSlot={slot}
        usageBlock={{ reason: REASON, actionLabel: ACTION_LABEL, onRecover: vi.fn() }}
      />,
    );

    expect(slot).toContainElement(screen.getByTestId('composer-usage-block'));
    expect(view.container).not.toContainElement(screen.getByTestId('composer-usage-block'));
    view.unmount();
    slot.remove();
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

  // A wait formatted once and left alone stops being true while the banner is
  // still on screen; the hour it lifts does not.
  it('names the hour it lifts, which stays true while the banner is on screen', () => {
    vi.useFakeTimers();
    try {
      const resetAt = new Date(Date.now() + 3_600_000);
      const notice = `Resets ${resetAt.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })}.`;
      render(
        <ChatComposerNew
          onSend={vi.fn()}
          conversationId={CONVERSATION_ID}
          usageBlock={{ reason: REASON, resetAt: resetAt.toISOString() }}
        />,
      );

      expect(screen.getByTestId('composer-usage-block').textContent).toContain(notice);

      act(() => {
        vi.advanceTimersByTime(31 * 60 * 1000);
      });

      expect(screen.getByTestId('composer-usage-block').textContent).toContain(notice);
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

    expect(screen.getByText('Free limit reached.')).toBeInTheDocument();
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
    expect(notice.textContent).toContain('Free limit reached.');
    expect(card.contains(notice)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
  });

  describe('WEB-FREE-LIMIT-NOTICE-NO-RESET-TIME-01 · Free limit names the reset time', () => {
    const NOW = new Date(2026, 11, 4, 12, 0);
    const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
    const unbroken = (text: string) => text.replace(/\s/g, '\u00a0');

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function renderFreeLimit(
      resetAt: Date | undefined,
      {
        lng = 'en',
        onUpgradeRequest = vi.fn(),
      }: { lng?: string; onUpgradeRequest?: () => void } = {},
    ) {
      const i18n = createInstance();
      void i18n.use(initReactI18next).init({ ...baseInitOptions, lng });
      render(
        <I18nextProvider i18n={i18n}>
          <ChatComposerNew
            onSend={vi.fn()}
            conversationId={CONVERSATION_ID}
            freeTrial={{ enabled: true, limitReached: true }}
            onUpgradeRequest={onUpgradeRequest}
            usageBlock={{
              reason: REASON,
              ...(resetAt ? { resetAt: resetAt.toISOString() } : {}),
            }}
          />
        </I18nextProvider>,
      );
      return onUpgradeRequest;
    }

    it('says the local time it resets today, on one line with Upgrade', () => {
      const resetAt = new Date(2026, 11, 4, 15, 30);
      const onUpgradeRequest = vi.fn();
      renderFreeLimit(resetAt, { onUpgradeRequest });

      const notice = screen.getByRole('alert');
      expect(notice.textContent).toContain(
        `Limit reached. Resets ${unbroken(resetAt.toLocaleString(undefined, TIME))}`,
      );
      expect(notice.textContent).not.toMatch(/\d+\s*%|credits?/i);
      fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
      expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
    });

    it('keeps the time alone when the reset is under half a day away, even after midnight', () => {
      vi.setSystemTime(new Date(2026, 11, 4, 22, 0));
      const resetAt = new Date(2026, 11, 5, 2, 49);
      renderFreeLimit(resetAt);

      expect(screen.getByRole('alert').textContent).toContain(
        `Limit reached. Resets ${unbroken(resetAt.toLocaleString(undefined, TIME))}`,
      );
    });

    it('names the weekday when it resets on a later day', () => {
      const resetAt = new Date(2026, 11, 6, 9, 0);
      renderFreeLimit(resetAt);

      expect(screen.getByRole('alert').textContent).toContain(
        `Limit reached. Resets ${unbroken(
          resetAt.toLocaleString(undefined, {
            weekday: 'short',
            ...TIME,
          }),
        )}`,
      );
    });

    it("writes the time on the reader's own clock, as Settings does, whatever the interface language", () => {
      const resetAt = new Date(2026, 11, 4, 15, 30);
      renderFreeLimit(resetAt, { lng: 'de' });

      expect(screen.getByRole('alert').textContent).toContain(
        `Resets ${unbroken(resetAt.toLocaleString(undefined, TIME))}`,
      );
    });

    it('keeps the plain notice when no reset time came with the refusal', () => {
      renderFreeLimit(undefined);

      expect(screen.getByRole('alert').textContent).toContain('Free limit reached.');
    });

    it('names the day, not a minute, when the monthly window is what stopped the account', () => {
      const resetAt = new Date(2027, 0, 4, 0, 0);
      renderFreeLimit(resetAt);

      const text = screen.getByRole('alert').textContent ?? '';
      expect(text).toContain(
        `Limit reached. Resets ${unbroken(
          resetAt.toLocaleString(undefined, { month: 'short', day: 'numeric' }),
        )}`,
      );
      expect(text).not.toMatch(/\d+\s*%|credits?/i);
    });

    it('names the reset time in one unbroken piece, reads the lead aloud where it is not shown, and keeps Upgrade in view', () => {
      const resetAt = new Date(2026, 11, 7, 9, 45);
      renderFreeLimit(resetAt);

      const notice = screen.getByRole('alert');
      expect(notice.closest('[data-notice-card]')).toHaveClass('@container');
      const lead = screen.getByText('Limit reached.', { exact: false, selector: 'span.sr-only' });
      expect(lead.className).toContain('sr-only');
      expect(lead.className).toContain('@[22rem]:not-sr-only');
      expect(lead.textContent).toBe('Limit reached. ');
      const message = lead.parentElement as HTMLElement;
      expect(message.className).not.toContain('truncate');
      const moment = (message.textContent ?? '').replace('Limit reached. Resets ', '');
      expect(moment).not.toMatch(/ /);
      expect(moment).toMatch(/\u00a0/);
      const upgrade = screen.getByRole('button', { name: 'Upgrade' });
      expect(upgrade.className).toContain('shrink-0');
    });

    it('shows no meter, percentage or credit count with the notice', () => {
      renderFreeLimit(new Date(2026, 11, 4, 15, 30));

      expect(screen.getByRole('alert').textContent).not.toMatch(
        /\d+\s*%|credits?|\bleft\b|\bused\b/i,
      );
      expect(screen.queryByRole('progressbar')).toBeNull();
    });

    it('keeps the notice, its reset time and Upgrade after a reload, from the first usage reading', () => {
      // A reload empties both stores; only the server's reading brings the limit back.
      useChatStore.getState().reset();
      useFreeTrialStore.getState().clearLimitReached();
      const resetAt = new Date(2026, 11, 4, 21, 40);
      renderHook(() =>
        useFreeLimitHydration(
          {
            plan_tier: 'free',
            usage_percentage: 30,
            usage_reset_at: new Date(2027, 0, 1).toISOString(),
            has_usage_remaining: false,
            period_start: null,
            period_end: null,
            subscription_status: 'none',
            session_usage_percentage: 100,
            session_reset_at: resetAt.toISOString(),
            weekly_usage_percentage: 50,
            weekly_reset_at: new Date(2026, 11, 10).toISOString(),
            flagship_weekly_usage_percentage: 0,
            flagship_weekly_reset_at: null,
            usage_windows: ['session', 'weekly', 'period'],
          },
          { enabled: true },
        ),
      );
      const block = useChatStore.getState().accountUsageBlock;
      expect(block?.resetAt).toBe(resetAt.toISOString());

      const onUpgradeRequest = vi.fn();
      render(
        <ChatComposerNew
          onSend={vi.fn()}
          conversationId={CONVERSATION_ID}
          freeTrial={{ enabled: true, limitReached: useFreeTrialStore.getState().limitReached }}
          onUpgradeRequest={onUpgradeRequest}
          usageBlock={{ reason: block?.reason ?? '', resetAt: block?.resetAt as string }}
        />,
      );

      expect(screen.getByRole('alert').textContent).toContain(
        `Limit reached. Resets ${unbroken(resetAt.toLocaleString(undefined, TIME))}`,
      );
      expect(input()).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
      expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe('a limit lifts at the reset time it named', () => {
    const NOW = new Date(2026, 11, 4, 12, 0);
    const RESET = new Date(2026, 11, 4, 15, 30);

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
      useFreeTrialStore.getState().clearLimitReached();
    });

    afterEach(() => {
      vi.useRealTimers();
      useFreeTrialStore.getState().clearLimitReached();
    });

    function accountBlock(resetAt: Date): AccountUsageBlock {
      return {
        feature: 'token_cap',
        requiredTier: 'premium',
        reason: REASON,
        resetAt: resetAt.toISOString(),
        showResetTime: true,
      } as AccountUsageBlock;
    }

    function renderFreeLimitAt(resetAt: Date, onSend = vi.fn(), onUpgradeRequest = vi.fn()) {
      useFreeTrialStore.getState().markLimitReached();
      useChatStore.getState().setAccountUsageBlock(accountBlock(resetAt));
      render(
        <ChatComposerNew
          onSend={onSend}
          conversationId={CONVERSATION_ID}
          freeTrial={{ enabled: true, limitReached: true }}
          onUpgradeRequest={onUpgradeRequest}
          usageBlock={{ reason: REASON, resetAt: resetAt.toISOString() }}
        />,
      );
      return { onSend, onUpgradeRequest };
    }

    it('drops the Free notice at the reset, clears the limit, and the next Enter sends', () => {
      const { onSend, onUpgradeRequest } = renderFreeLimitAt(RESET);
      expect(screen.getByRole('alert').textContent).toContain('Resets ');

      act(() => {
        vi.advanceTimersByTime(RESET.getTime() - NOW.getTime());
      });

      expect(screen.queryByRole('alert')).toBeNull();
      expect(useFreeTrialStore.getState().limitReached).toBe(false);
      expect(useChatStore.getState().accountUsageBlock).toBeNull();
      expect(input()).not.toBeDisabled();

      fireEvent.change(input(), { target: { value: 'after the reset' } });
      fireEvent.keyDown(input(), { key: 'Enter' });

      expect(onSend).toHaveBeenCalledTimes(1);
      expect(onUpgradeRequest).not.toHaveBeenCalled();
    });

    it('stays blocked until the reset time arrives', () => {
      renderFreeLimitAt(RESET);

      act(() => {
        vi.advanceTimersByTime(RESET.getTime() - NOW.getTime() - 60_000);
      });

      expect(screen.getByRole('alert').textContent).toContain('Resets ');
      expect(useFreeTrialStore.getState().limitReached).toBe(true);
      expect(input()).toBeDisabled();
    });

    it('trusts a refusal whose reset already looks past to this clock', () => {
      renderFreeLimitAt(new Date(NOW.getTime() - 60_000));

      act(() => {
        vi.advanceTimersByTime(2 * 60_000);
      });

      expect(screen.getByRole('alert').textContent).toContain('Free limit reached.');
      expect(useFreeTrialStore.getState().limitReached).toBe(true);
      expect(useChatStore.getState().accountUsageBlock).not.toBeNull();
      expect(input()).toBeDisabled();
    });

    it('lifts a paid account-wide block at its reset too', () => {
      const onSend = vi.fn();
      const onRecover = vi.fn();
      useChatStore.getState().setAccountUsageBlock(accountBlock(RESET));
      render(
        <ChatComposerNew
          onSend={onSend}
          conversationId={CONVERSATION_ID}
          usageBlock={{
            reason: REASON,
            resetAt: RESET.toISOString(),
            actionLabel: ACTION_LABEL,
            onRecover,
          }}
        />,
      );
      expect(screen.getByTestId('composer-usage-block')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(RESET.getTime() - NOW.getTime());
      });

      expect(screen.queryByTestId('composer-usage-block')).toBeNull();
      expect(useChatStore.getState().accountUsageBlock).toBeNull();
      fireEvent.change(input(), { target: { value: 'after the reset' } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      expect(onSend).toHaveBeenCalledTimes(1);
      expect(onRecover).not.toHaveBeenCalled();
    });

    it('lifts on the next mount when the reset passed while the composer was away', () => {
      const { onUpgradeRequest } = renderFreeLimitAt(RESET);
      cleanup();

      act(() => {
        vi.advanceTimersByTime(RESET.getTime() - NOW.getTime() + 60_000);
      });
      const onSend = vi.fn();
      render(
        <ChatComposerNew
          onSend={onSend}
          conversationId={CONVERSATION_ID}
          freeTrial={{ enabled: true, limitReached: true }}
          onUpgradeRequest={onUpgradeRequest}
          usageBlock={{ reason: REASON, resetAt: RESET.toISOString() }}
        />,
      );

      expect(screen.queryByRole('alert')).toBeNull();
      expect(useFreeTrialStore.getState().limitReached).toBe(false);
      fireEvent.change(input(), { target: { value: 'back after the reset' } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      expect(onSend).toHaveBeenCalledTimes(1);
      expect(onUpgradeRequest).not.toHaveBeenCalled();
    });

    it('trusts a fresh refusal naming a reset that already lifted', () => {
      const reset = new Date(2026, 11, 4, 16, 45);
      renderFreeLimitAt(reset);
      act(() => {
        vi.advanceTimersByTime(reset.getTime() - NOW.getTime());
      });
      expect(screen.queryByRole('alert')).toBeNull();
      cleanup();

      const { onSend, onUpgradeRequest } = renderFreeLimitAt(reset);

      expect(screen.getByRole('alert').textContent).toContain('Free limit reached.');
      expect(useFreeTrialStore.getState().limitReached).toBe(true);
      expect(input()).toBeDisabled();
      expect(onSend).not.toHaveBeenCalled();
      expect(onUpgradeRequest).not.toHaveBeenCalled();
    });

    it('leaves a newer block alone when an older reset passes', () => {
      renderFreeLimitAt(RESET);
      const newer = accountBlock(new Date(RESET.getTime() + 5 * 60 * 60 * 1000));
      useChatStore.getState().setAccountUsageBlock(newer);

      act(() => {
        vi.advanceTimersByTime(RESET.getTime() - NOW.getTime());
      });

      expect(useChatStore.getState().accountUsageBlock).toEqual(newer);
    });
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
    expect(card).toHaveClass('rounded-[var(--corner-bubble)]');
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
