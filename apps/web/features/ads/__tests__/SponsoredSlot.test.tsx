import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildNewChatHref } from '@/features/chat/lib/new-chat-entry';
import { assistantErrorContent } from '@/features/chat/lib/turn-error-notice';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { sponsoredAskDraft } from '@agiworkforce/unified-chat';

import { AD_CLIENT_BUDGET_MS } from '../ads-client';
import { useAdsStore } from '../ads-store';
import { IMPRESSION_MIN_VISIBLE_MS } from '../use-visible-impression';
import {
  AD,
  DECISION_ID,
  FakeIntersectionObserver,
  MESSAGE_ID,
  NEXT_MESSAGE_ID,
  NEXT_USER_MESSAGE_ID,
  Thread,
  appendMessages,
  chatMessage,
  holdUntilAborted,
  installRoutes,
  json,
  patchMessage,
  resetAdsState,
  seedChat,
  setAdsFlag,
  CONVERSATION_ID,
  USER_MESSAGE_ID,
} from './AdsTestKit';

const push = vi.hoisted(() => vi.fn());

type CsrfModule = typeof import('@/lib/client/csrf');
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({ ...headers, 'x-csrf-token': 'test' }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const card = () => screen.queryByTestId('sponsored-card');

async function finishAnswer() {
  patchMessage(MESSAGE_ID, { isStreaming: false });
  await screen.findByTestId('sponsored-card');
}

function openMenu() {
  fireEvent.click(screen.getByRole('button', { name: 'Ad options' }));
}

function choose(name: string) {
  openMenu();
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name }));
}

beforeEach(() => {
  push.mockReset();
  FakeIntersectionObserver.install();
  resetAdsState();
  setAdsFlag('true');
  seedChat();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SponsoredSlot with the switch on: when it asks', () => {
  it('shows one card under a freshly finished answer and asks for it exactly once', async () => {
    const routes = installRoutes();
    render(<Thread />);
    expect(routes.spy).not.toHaveBeenCalled();

    await finishAnswer();
    patchMessage(MESSAGE_ID, { content: 'Here is how to choose one, in detail.' });

    expect(screen.getAllByTestId('sponsored-card')).toHaveLength(1);
    expect(screen.getByText(AD.title)).toBeInTheDocument();
    expect(routes.to('/api/ads/decision')).toHaveLength(1);
    expect(routes.to('/api/ads/decision')[0]?.body).toEqual({
      conversationId: CONVERSATION_ID,
      messageId: MESSAGE_ID,
    });
    expect(routes.to('/api/ads/decision')[0]?.method).toBe('POST');
  });

  it('asks nothing while the answer is still streaming', async () => {
    const routes = installRoutes();
    render(<Thread />);
    patchMessage(MESSAGE_ID, { content: 'Here is' });
    await act(async () => {});

    expect(routes.spy).not.toHaveBeenCalled();
    expect(card()).toBeNull();
  });

  it.each([
    ['failed on a thrown error', { error: true }],
    ['failed with a saved error code', { metadata: { errorCode: 'provider_unavailable' } }],
    ['cut off by a stream error', { metadata: { streamError: { message: 'upstream closed' } } }],
    ['finished with the error reason', { metadata: { finishReason: 'error' } }],
    ['stopped by the person', { metadata: { finishReason: 'stopped' } }],
    ['refused by the provider', { metadata: { finishReason: 'refusal' } }],
    ['filtered by the provider', { metadata: { finishReason: 'content_filter' } }],
    ['cut at the length limit', { metadata: { finishReason: 'length' } }],
    ['held back by a plan limit', { metadata: { paywall: { kind: 'free_limit' } } }],
    ['left empty', { content: '\u200B' }],
    [
      'written as the failure text the chat saves',
      { content: `Here is a start.\n\n${assistantErrorContent('The model is unavailable.')}` },
    ],
  ])('never asks for an answer that %s', async (_label, patch) => {
    const routes = installRoutes();
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false, ...patch } as Partial<Message>);
    await act(async () => {});

    expect(routes.spy).not.toHaveBeenCalled();
    expect(useAdsStore.getState().byMessage).toEqual({});
    expect(card()).toBeNull();
  });

  it('never shows a card under a message loaded from history', async () => {
    const routes = installRoutes();
    seedChat({
      messages: [
        chatMessage(USER_MESSAGE_ID, 'user'),
        chatMessage(MESSAGE_ID, 'assistant', { isStreaming: false }),
      ],
    });
    render(<Thread />);
    patchMessage(MESSAGE_ID, { content: 'Edited after load.' });
    await act(async () => {});

    expect(routes.spy).not.toHaveBeenCalled();
    expect(card()).toBeNull();
  });

  it('does not ask for an older answer, and drops the card when the next turn is sent', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();

    appendMessages(
      chatMessage(NEXT_USER_MESSAGE_ID, 'user'),
      chatMessage(NEXT_MESSAGE_ID, 'assistant', { isStreaming: true }),
    );
    await waitFor(() => expect(card()).toBeNull());
    patchMessage(NEXT_MESSAGE_ID, { isStreaming: false });
    await screen.findByTestId('sponsored-card');

    const asked = routes.to('/api/ads/decision').map((call) => call.body);
    expect(asked).toEqual([
      { conversationId: CONVERSATION_ID, messageId: MESSAGE_ID },
      { conversationId: CONVERSATION_ID, messageId: NEXT_MESSAGE_ID },
    ]);
    expect(screen.getAllByTestId('sponsored-card')).toHaveLength(1);
  });

  it('never asks in a temporary chat', async () => {
    const routes = installRoutes();
    seedChat({ temporary: true });
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await act(async () => {});

    expect(routes.spy).not.toHaveBeenCalled();
    expect(card()).toBeNull();
  });

  it('fails closed for a conversation the store does not know', async () => {
    const routes = installRoutes();
    seedChat({ knownConversation: false });
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await act(async () => {});

    expect(routes.spy).not.toHaveBeenCalled();
  });

  it.each([
    ['a failed turn', { error: true }],
    ['a turn that ended in an error code', { metadata: { errorCode: 'context_window_full' } }],
  ])('never asks after %s', async (_label, extra) => {
    const routes = installRoutes();
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false, ...extra });
    await act(async () => {});

    expect(routes.spy).not.toHaveBeenCalled();
  });
});

describe('SponsoredSlot: no ad, failure and abort', () => {
  it('renders nothing for "none" and does not ask again', async () => {
    const routes = installRoutes({ decision: () => json({ outcome: 'none' }) });
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await waitFor(() => expect(useAdsStore.getState().byMessage[MESSAGE_ID]?.status).toBe('none'));

    patchMessage(MESSAGE_ID, { content: 'Changed.' });
    await act(async () => {});

    expect(card()).toBeNull();
    expect(routes.to('/api/ads/decision')).toHaveLength(1);
  });

  it.each([
    ['a server error', () => json({ error: 'nope' }, 500)],
    ['a not-found answer', () => json({ error: 'Not found' }, 404)],
    ['a body that breaks the contract', () => json({ outcome: 'ad', ad: { href: '//evil.test' } })],
    [
      'a link off this origin',
      () =>
        json({
          ...{ outcome: 'ad' },
          decisionId: DECISION_ID,
          ad: { ...AD, href: 'https://evil.test' },
          why: { topic: 'productivity', signals: ['region'] },
        }),
    ],
    ['a network failure', () => Promise.reject(new TypeError('offline'))],
  ])('renders nothing after %s and does not retry', async (_label, decision) => {
    const routes = installRoutes({ decision });
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await waitFor(() => expect(useAdsStore.getState().byMessage[MESSAGE_ID]?.status).toBe('none'));
    await act(async () => {});

    expect(card()).toBeNull();
    expect(routes.to('/api/ads/decision')).toHaveLength(1);
  });

  it('gives up at the client budget, aborts the request and does not retry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const routes = installRoutes({ decision: holdUntilAborted });
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await act(async () => {});
    const request = routes.to('/api/ads/decision')[0];
    expect(request?.signal?.aborted).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(AD_CLIENT_BUDGET_MS);
    });

    expect(request?.signal?.aborted).toBe(true);
    expect(useAdsStore.getState().byMessage[MESSAGE_ID]?.status).toBe('none');
    expect(card()).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AD_CLIENT_BUDGET_MS);
    });
    expect(routes.to('/api/ads/decision')).toHaveLength(1);
  });

  it('aborts on unmount and leaves no trace', async () => {
    const routes = installRoutes({ decision: holdUntilAborted });
    const { unmount } = render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await waitFor(() => expect(routes.to('/api/ads/decision')).toHaveLength(1));

    unmount();

    expect(routes.to('/api/ads/decision')[0]?.signal?.aborted).toBe(true);
    expect(useAdsStore.getState().byMessage).toEqual({});
  });

  it('aborts on the next send', async () => {
    const routes = installRoutes({ decision: holdUntilAborted });
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await waitFor(() => expect(routes.to('/api/ads/decision')).toHaveLength(1));

    appendMessages(chatMessage(NEXT_USER_MESSAGE_ID, 'user'));

    await waitFor(() => expect(routes.to('/api/ads/decision')[0]?.signal?.aborted).toBe(true));
    expect(card()).toBeNull();
    expect(useAdsStore.getState().byMessage).toEqual({});
  });
});

describe('SponsoredSlot actions', () => {
  it('records one impression after a second at half visibility, and none before', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const routes = installRoutes();
    render(<Thread />);
    patchMessage(MESSAGE_ID, { isStreaming: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(card()).not.toBeNull();

    FakeIntersectionObserver.show(0.49);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(IMPRESSION_MIN_VISIBLE_MS * 2);
    });
    expect(routes.events()).toHaveLength(0);

    FakeIntersectionObserver.show(0.5);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(IMPRESSION_MIN_VISIBLE_MS - 1);
    });
    expect(routes.events()).toHaveLength(0);
    FakeIntersectionObserver.show(0.2);
    FakeIntersectionObserver.show(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(IMPRESSION_MIN_VISIBLE_MS - 1);
    });
    expect(routes.events()).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(routes.events().map((call) => call.body)).toEqual([
      { decisionId: DECISION_ID, type: 'impression' },
    ]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(IMPRESSION_MIN_VISIBLE_MS * 5);
    });
    expect(routes.events()).toHaveLength(1);
  });

  it('records a click before the same-origin navigation, kept alive for it', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();
    const stopNavigation = (event: Event) => event.preventDefault();
    document.addEventListener('click', stopNavigation);

    try {
      const link = screen.getByRole('link', { name: AD.ctaLabel });
      expect(link).toHaveAttribute('href', AD.href);
      fireEvent.click(link);
    } finally {
      document.removeEventListener('click', stopNavigation);
    }

    await waitFor(() => expect(routes.events()).toHaveLength(1));
    expect(routes.events()[0]).toMatchObject({
      body: { decisionId: DECISION_ID, type: 'click' },
      keepalive: true,
    });
  });

  it('hides to the one-line notice with a hide event, and Undo restores it and unhides the ad', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();

    choose('Hide ad');

    expect(screen.getByText('Ad hidden.')).toBeInTheDocument();
    expect(screen.queryByText(AD.title)).toBeNull();
    await waitFor(() => expect(routes.events()).toHaveLength(1));
    expect(routes.events()[0]?.body).toEqual({ decisionId: DECISION_ID, type: 'hide' });

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(screen.getByText(AD.title)).toBeInTheDocument();
    await waitFor(() => expect(routes.to('/api/ads/controls')).toHaveLength(1));
    expect(routes.to('/api/ads/controls')[0]).toMatchObject({
      method: 'PATCH',
      body: { action: 'unhide_ad', adId: AD.id },
    });
  });

  it('reports with a closed reason, then shows the thanks line', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();

    choose('Report ad');
    fireEvent.click(screen.getByRole('button', { name: "It's misleading" }));

    expect(screen.getByText("Thanks, we'll review this ad.")).toBeInTheDocument();
    await waitFor(() => expect(routes.events()).toHaveLength(1));
    expect(routes.events()[0]?.body).toEqual({
      decisionId: DECISION_ID,
      type: 'report',
      reason: 'misleading',
    });
  });

  it('cancelling a report sends nothing and returns to the ad', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();

    choose('Report ad');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText(AD.title)).toBeInTheDocument();
    expect(routes.events()).toHaveLength(0);
  });

  it('explains the match without sending an event', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();

    choose('Why this ad');

    expect(screen.getByText('Matched topic: Productivity')).toBeInTheDocument();
    expect(screen.getByText('Ads never change your answers.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByText(AD.title)).toBeInTheDocument();
    expect(routes.events()).toHaveLength(0);
  });

  it('opens a new chat with the draft and sends nothing', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();

    choose('Ask about this ad');

    expect(push).toHaveBeenCalledExactlyOnceWith(
      buildNewChatHref({ draft: sponsoredAskDraft(AD) }),
    );
    expect(routes.events()).toHaveLength(0);
    expect(routes.spy.mock.calls.map(([url]) => url)).toEqual(['/api/ads/decision']);
    expect(useChatStore.getState().messages).toHaveLength(2);
  });

  it('links to the Ads controls page', async () => {
    installRoutes();
    render(<Thread />);
    await finishAnswer();

    choose('Ads controls');

    expect(push).toHaveBeenCalledExactlyOnceWith('/settings/ads');
  });

  it('talks only to the first-party ads routes', async () => {
    const routes = installRoutes();
    render(<Thread />);
    await finishAnswer();
    choose('Hide ad');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(routes.to('/api/ads/controls')).toHaveLength(1));

    const allowed = new Set(['/api/ads/decision', '/api/ads/events', '/api/ads/controls']);
    expect(routes.calls.every((call) => allowed.has(call.url))).toBe(true);
  });
});
