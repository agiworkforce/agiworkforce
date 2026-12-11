import { act } from '@testing-library/react';
import { vi } from 'vitest';

import type { Message } from '@shared/stores/web-chat-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore, type FeatureFlags } from '@shared/stores/web-auth-store';

import { useAdsStore } from '../ads-store';
import { SponsoredSlot } from '../SponsoredSlot';

export const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
export const USER_MESSAGE_ID = '22222222-2222-4222-8222-222222222221';
export const MESSAGE_ID = '22222222-2222-4222-8222-222222222222';
export const NEXT_USER_MESSAGE_ID = '22222222-2222-4222-8222-222222222223';
export const NEXT_MESSAGE_ID = '22222222-2222-4222-8222-222222222224';
export const DECISION_ID = '33333333-3333-4333-8333-333333333333';

export const AD = {
  id: 'acme-notes',
  advertiser: 'Acme Notes',
  title: 'Notes that sync everywhere',
  body: 'Capture ideas on any device and find them again in seconds.',
  ctaLabel: 'Try Acme Notes',
  href: '/partners/acme-notes',
} as const;

export const AD_RESPONSE = {
  outcome: 'ad',
  decisionId: DECISION_ID,
  ad: AD,
  why: { topic: 'productivity', signals: ['current_turn'] },
} as const;

export const CONTROLS = {
  history: [
    {
      decisionId: DECISION_ID,
      shownAt: '2026-12-01T10:00:00.000Z',
      ad: { id: AD.id, advertiser: AD.advertiser, title: AD.title },
      why: { topic: 'productivity', signals: ['current_turn'] },
    },
  ],
  hiddenAds: [{ id: AD.id, advertiser: AD.advertiser, title: AD.title }],
  hiddenTopics: ['travel'],
} as const;

export type FlagState = 'absent' | 'empty' | 'false' | 'undefined' | 'true';

export function setAdsFlag(state: FlagState): void {
  const base = { advanced_model_access: true } satisfies FeatureFlags;
  const featureFlags: FeatureFlags | null =
    state === 'absent'
      ? null
      : state === 'empty'
        ? base
        : state === 'false'
          ? { ...base, 'ads.serving': false }
          : state === 'undefined'
            ? { ...base, 'ads.serving': undefined }
            : { ...base, 'ads.serving': true };
  useBillingStore.setState({ featureFlags });
}

export function chatMessage(
  id: string,
  role: Message['role'],
  extra: Partial<Message> = {},
): Message {
  return {
    id,
    role,
    content: role === 'user' ? 'Which note app should I use?' : 'Here is how to choose one.',
    createdAt: '2026-12-08T10:00:00.000Z',
    ...extra,
  };
}

export function seedChat(
  options: {
    temporary?: boolean;
    knownConversation?: boolean;
    messages?: Message[];
  } = {},
): void {
  const { temporary = false, knownConversation = true } = options;
  useChatStore.setState({
    activeConversationId: CONVERSATION_ID,
    conversations: knownConversation
      ? [
          {
            id: CONVERSATION_ID,
            title: 'Notes',
            createdAt: '2026-12-08T10:00:00.000Z',
            updatedAt: '2026-12-08T10:00:00.000Z',
            isTemporary: temporary,
          },
        ]
      : [],
    messages: options.messages ?? [
      chatMessage(USER_MESSAGE_ID, 'user'),
      chatMessage(MESSAGE_ID, 'assistant', { isStreaming: true }),
    ],
  });
}

export function patchMessage(id: string, updates: Partial<Message>): void {
  act(() => {
    useChatStore.setState((state) => ({
      messages: state.messages.map((message) =>
        message.id === id ? { ...message, ...updates } : message,
      ),
    }));
  });
}

export function appendMessages(...messages: Message[]): void {
  act(() => {
    useChatStore.setState((state) => ({ messages: [...state.messages, ...messages] }));
  });
}

/** The thread as the list lays it out: only the last answer is the latest turn. */
export function Thread() {
  const messages = useChatStore((state) => state.messages);
  return (
    <div data-testid="thread">
      {messages.map((message, index) => (
        <div key={message.id} data-message={message.id}>
          <SponsoredSlot
            message={message}
            isLatestTurn={message.role === 'assistant' && index === messages.length - 1}
          />
        </div>
      ))}
    </div>
  );
}

export function resetAdsState(): void {
  useAdsStore.setState({ byMessage: {} });
  useChatStore.setState({ activeConversationId: null, conversations: [], messages: [] });
  setAdsFlag('absent');
}

export interface FetchCall {
  url: string;
  method: string;
  body: unknown;
  keepalive: boolean;
  signal: AbortSignal | null;
}

export interface Routes {
  /** The decision route's answer. A function may return a pending promise to hold the request. */
  decision?: (signal: AbortSignal | null) => Promise<Response> | Response;
  patch?: () => Response;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A doubled ads backend. Any request to another path fails the test, so nothing leaves unseen. */
export function installRoutes(routes: Routes = {}) {
  const calls: FetchCall[] = [];
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
    const method = init?.method ?? 'GET';
    calls.push({
      url,
      method,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      keepalive: init?.keepalive === true,
      signal: init?.signal ?? null,
    });
    if (url === '/api/ads/decision') {
      return routes.decision ? routes.decision(init?.signal ?? null) : json(AD_RESPONSE);
    }
    if (url === '/api/ads/events') return new Response(null, { status: 204 });
    if (url === '/api/ads/controls' && method === 'PATCH') {
      return routes.patch ? routes.patch() : json({ ...CONTROLS, hiddenAds: [] });
    }
    if (url === '/api/ads/controls/data' && method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    throw new Error(`unexpected request: ${method} ${url}`);
  });
  vi.stubGlobal('fetch', spy);
  return {
    spy,
    calls,
    to: (path: string) => calls.filter((call) => call.url === path),
    events: () => calls.filter((call) => call.url === '/api/ads/events'),
  };
}

/** A decision that never answers until its request is aborted. */
export function holdUntilAborted(signal: AbortSignal | null): Promise<Response> {
  return new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });
}

type ObserverCallback = (
  entries: Array<Pick<IntersectionObserverEntry, 'isIntersecting' | 'intersectionRatio'>>,
) => void;

export class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly targets = new Set<Element>();
  disconnected = false;
  constructor(
    private readonly callback: ObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeIntersectionObserver.instances.push(this);
  }
  observe(target: Element) {
    this.targets.add(target);
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.disconnected = true;
    this.targets.clear();
  }
  takeRecords() {
    return [];
  }
  show(ratio: number) {
    if (this.disconnected) return;
    this.callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
  }
  static show(ratio: number) {
    act(() => {
      for (const instance of FakeIntersectionObserver.instances) instance.show(ratio);
    });
  }
  static install() {
    FakeIntersectionObserver.instances = [];
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  }
}
