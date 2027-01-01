import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import postcss from 'postcss';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SupportWidgetMount } from '../components/SupportWidgetMount';
import {
  forgetSupportMessengerAccount,
  onBeforeMessengerAccountForgotten,
  openSupportMessenger,
  resetMessengerStateForTests,
} from '../lib/messenger-store';
import { SUPPORT_WIDGET_ROUTE_PREFIXES, isSupportWidgetVisible } from '../lib/route-visibility';

type CsrfModule = typeof import('@/lib/client/csrf');
type HostModule = typeof import('@/features/desktop-host/lib/host');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: (headers: HeadersInit = {}) => Promise.resolve(headers),
  getCsrfToken: () => Promise.resolve('test-csrf'),
}));
vi.mock('@/features/desktop-host/lib/host', async (importOriginal) => ({
  ...(await importOriginal<HostModule>()),
  isDesktopHost: () => false,
}));

/** The account that this browser's cookie names. */
function holdBrowserAs(account: string): void {
  document.cookie = `__session=h.${btoa(JSON.stringify({ sub: account }))}.s; path=/`;
}

const mockPathname = vi.fn(() => '/help');
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const SUMMARY = {
  id: 'conv-1',
  referenceId: 'S-100',
  title: 'Refund for a duplicate charge',
  status: 'active',
  handler: 'human_requested',
  createdAt: '2026-12-12T10:00:00.000Z',
  lastActivityAt: '2026-12-12T10:05:00.000Z',
  lastSeq: 6,
  assistantPending: false,
  case: {
    ticketId: 't-1',
    referenceId: 'S-100',
    status: 'awaiting_customer',
    customerStatus: 'waiting_for_you',
    statusLabel: 'Waiting for your reply',
    statusDetail: 'The support team needs something from you.',
    assigned: true,
    assigneeDisplayName: 'Maya',
    category: 'billing',
    waitingOn: 'customer',
    responseDueAt: null,
    openedAt: '2026-12-12T10:01:00.000Z',
    resolvedAt: null,
    closedAt: null,
  },
  lastMessagePreview: 'Could you confirm the last four digits?',
  lastMessageAuthor: 'agent',
};

function installSignedOutFetch(conversations: unknown[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/support/account/context')) {
        return Promise.resolve(jsonResponse({ error: 'unauthorized' }, 401));
      }
      if (url.startsWith('/api/support/conversations') && !url.includes('/conversations/')) {
        return Promise.resolve(jsonResponse({ conversations, nextCursor: null }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    }),
  );
}

describe('SupportWidgetMount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMessengerStateForTests();
    window.localStorage.clear();
    mockPathname.mockReturnValue('/help');
    installSignedOutFetch();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = '__session=; path=/; max-age=0';
    // A case that fails before its own last line would otherwise leave its address behind.
    window.history.pushState({}, '', '/');
  });

  it('exposes a labelled launcher with dialog semantics', () => {
    render(<SupportWidgetMount launcher />);
    const launcher = screen.getByRole('button', { name: /open product support/i });
    expect(launcher).toHaveAttribute('aria-haspopup', 'dialog');
    expect(launcher).toHaveAttribute('aria-expanded', 'false');
    expect(launcher).not.toHaveAttribute('aria-controls');
  });

  it('opens a dialog whose id matches aria-controls, and Escape returns focus to the launcher', async () => {
    const user = userEvent.setup();
    render(<SupportWidgetMount launcher />);

    const launcher = screen.getByRole('button', { name: /open product support/i });
    await user.click(launcher);

    const dialog = await screen.findByRole('dialog', { name: 'Product support' });
    expect(dialog.id).not.toBe('');
    expect(launcher).toHaveAttribute('aria-controls', dialog.id);

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /open product support/i }),
    );
  });

  it('says on every view that the support team reads the conversation, linking the privacy policy', async () => {
    const user = userEvent.setup();
    render(<SupportWidgetMount launcher />);
    await user.click(screen.getByRole('button', { name: /open product support/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Product support' });
    const disclosure = /stored and read by the AGI Workforce support team/u;
    expect(dialog).toHaveTextContent(disclosure);
    expect(screen.getByRole('link', { name: /privacy/i })).toHaveAttribute('href', '/privacy');

    await user.click(screen.getByRole('button', { name: /send us a message/i }));
    await screen.findByRole('textbox', { name: 'Message support' });
    expect(screen.getByRole('dialog', { name: 'Product support' })).toHaveTextContent(disclosure);
  });

  it('lists earlier conversations with the status the server gave and opens one', async () => {
    installSignedOutFetch([SUMMARY]);
    const user = userEvent.setup();
    render(<SupportWidgetMount launcher />);
    await user.click(screen.getByRole('button', { name: /open product support/i }));

    const row = await screen.findByRole('button', { name: /refund for a duplicate charge/i });
    expect(row).toHaveTextContent('Waiting for your reply');
    expect(row).toHaveTextContent('Support team: Could you confirm the last four digits?');
    expect(row).toHaveTextContent('New activity');

    await user.click(row);
    expect(await screen.findByRole('button', { name: /back to support home/i })).toBeVisible();
  });

  it('opens in place from the account menu where no launcher is shown, and returns focus there', async () => {
    mockPathname.mockReturnValue('/chat');
    const opener = document.createElement('button');
    opener.textContent = 'Get help';
    document.body.append(opener);
    opener.focus();

    render(<SupportWidgetMount launcher={false} />);
    expect(screen.queryByRole('button', { name: /product support/i })).not.toBeInTheDocument();

    act(() => {
      openSupportMessenger();
    });
    await screen.findByRole('dialog', { name: 'Product support' });

    await userEvent.setup().click(screen.getByRole('button', { name: 'Close support' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('keeps the messenger open across navigation, as one per-tab state', async () => {
    const { unmount } = render(<SupportWidgetMount launcher />);
    act(() => {
      openSupportMessenger({ newConversation: true });
    });
    await screen.findByRole('textbox', { name: 'Message support' });
    unmount();

    mockPathname.mockReturnValue('/pricing');
    render(<SupportWidgetMount launcher />);
    expect(await screen.findByRole('textbox', { name: 'Message support' })).toBeInTheDocument();
  });

  it('shows nothing of the previous account once the account changes, and asks again who is signed in', async () => {
    let conversations: unknown[] = [SUMMARY];
    let signedIn = false;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/support/account/context')) {
        return Promise.resolve(
          signedIn ? jsonResponse({}) : jsonResponse({ error: 'unauthorized' }, 401),
        );
      }
      if (url.startsWith('/api/support/conversations') && !url.includes('/conversations/')) {
        return Promise.resolve(jsonResponse({ conversations, nextCursor: null }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
    const signedInReads = () =>
      fetchMock.mock.calls.filter(([input]) =>
        String(input).includes('/api/support/account/context'),
      ).length;
    // Only a signed-in visitor is offered the conversations this browser started signed out.
    const claimableReads = () =>
      fetchMock.mock.calls.filter(([input]) => String(input).includes('/conversations/claimable'))
        .length;
    const user = userEvent.setup();
    render(<SupportWidgetMount launcher />);
    await user.click(screen.getByRole('button', { name: /open product support/i }));
    const row = await screen.findByRole('button', { name: /refund for a duplicate charge/i });
    expect(signedInReads()).toBe(1);
    expect(claimableReads()).toBe(0);
    await user.click(row);
    expect(
      await screen.findByRole('link', { name: 'Sign in to see your conversations' }),
    ).toBeVisible();
    const before = { signedIn: signedInReads(), claimable: claimableReads() };

    conversations = [{ ...SUMMARY, id: 'conv-2', title: 'A question about an invoice' }];
    signedIn = true;
    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    document.cookie = '__session=; path=/; max-age=0';

    await user.click(screen.getByRole('button', { name: /open product support/i }));
    expect(
      await screen.findByRole('button', { name: /a question about an invoice/i }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /back to support home/i })).not.toBeInTheDocument();
    expect(signedInReads()).toBe(before.signedIn + 1);
    await waitFor(() => {
      expect(claimableReads()).toBe(before.claimable + 1);
    });
  });

  it("stops sending an email link's token once the account changes", async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
        if (url.includes('/api/support/account/context')) {
          return Promise.resolve(jsonResponse({ error: 'unauthorized' }, 401));
        }
        if (url.startsWith('/api/support/conversations/conv-1')) {
          return Promise.resolve(
            jsonResponse({
              conversation: { ...SUMMARY, handler: 'ai', case: null },
              messages: [],
              nextAfter: 6,
              hasMore: false,
              pollIntervalMs: 60_000,
            }),
          );
        }
        return Promise.resolve(jsonResponse({}, 404));
      }),
    );
    const readsOfTheConversation = () =>
      calls.filter((call) => call.url.startsWith('/api/support/conversations/conv-1'));
    window.history.pushState({}, '', '/support?conversation=conv-1#access=link-token-123');

    render(<SupportWidgetMount launcher />);
    await screen.findByText(/opened from an email link/i);
    expect(readsOfTheConversation()[0]?.headers['x-support-access']).toBe('link-token-123');

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    document.cookie = '__session=; path=/; max-age=0';
    calls.length = 0;
    act(() => {
      openSupportMessenger({ conversationId: 'conv-1' });
    });

    await waitFor(() => {
      expect(readsOfTheConversation().length).toBeGreaterThan(0);
    });
    await screen.findByRole('textbox', { name: 'Message support' });
    for (const read of readsOfTheConversation()) {
      expect(read.headers['x-support-access']).toBeUndefined();
    }
    expect(screen.queryByText(/opened from an email link/i)).not.toBeInTheDocument();
  });

  it('opens an email link from the fragment, sends its token only as a header, clears the address and allows only reading and replying', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
        if (url.includes('/api/support/account/context')) {
          return Promise.resolve(jsonResponse({ error: 'unauthorized' }, 401));
        }
        if (url.startsWith('/api/support/conversations/conv-1')) {
          return Promise.resolve(
            jsonResponse({
              conversation: { ...SUMMARY, handler: 'ai', case: null },
              messages: [],
              nextAfter: 6,
              hasMore: false,
              pollIntervalMs: 60_000,
            }),
          );
        }
        return Promise.resolve(jsonResponse({}, 404));
      }),
    );
    window.history.pushState({}, '', '/support?conversation=conv-1#access=link-token-123');

    render(<SupportWidgetMount launcher />);
    await screen.findByText(/opened from an email link/i);

    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
    const read = calls.find((call) => call.url.startsWith('/api/support/conversations/conv-1'));
    expect(read?.url).not.toContain('link-token-123');
    expect(read?.headers['x-support-access']).toBe('link-token-123');
    expect(screen.queryByRole('button', { name: 'Talk to a person' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message support' })).toBeInTheDocument();
    window.history.pushState({}, '', '/');
  });

  describe('left open on a visitor’s conversation, after signing in', () => {
    const NOT_FOUND = jsonResponse.bind(
      null,
      { error: { code: 'NOT_FOUND', details: { reason: 'conversation_not_found' } } },
      404,
    );

    const THREAD = {
      conversation: { ...SUMMARY, handler: 'ai', case: null },
      messages: [
        {
          seq: 1,
          author: 'user',
          kind: 'message',
          eventType: null,
          authorDisplayName: null,
          clientMessageId: 'client-id-1',
          createdAt: SUMMARY.createdAt,
          payload: {},
          body: 'I was charged twice',
        },
      ],
      nextAfter: 6,
      hasMore: false,
      pollIntervalMs: 60_000,
    };

    /** The server of a signed-in account; `claimable` is what this browser started signed out. */
    function installSignedInFetch(
      claimable: () => Response,
      {
        account = () => jsonResponse({ plan: 'free' }),
        claim = () => jsonResponse({ conversation: THREAD.conversation }),
      }: { account?: () => Response; claim?: () => Response } = {},
    ) {
      const claims: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/api/support/account/context')) return account();
          if (url === '/api/support/conversations/claimable') return claimable();
          if (url === '/api/support/conversations/conv-1/claim' && init?.method === 'POST') {
            const answer = claim();
            if (answer.ok) claims.push(url);
            return answer;
          }
          if (url.startsWith('/api/support/conversations/conv-1') && claims.length > 0) {
            return jsonResponse(THREAD);
          }
          if (url.startsWith('/api/support/conversations?')) {
            return jsonResponse({ conversations: [], nextCursor: null });
          }
          return NOT_FOUND();
        }),
      );
      return claims;
    }
    const unavailable = 'This conversation is no longer available.';

    it('offers to add it to the account in place, and goes on with it', async () => {
      const claims = installSignedInFetch(() =>
        jsonResponse({ conversations: [{ ...SUMMARY, case: null }] }),
      );
      const user = userEvent.setup();
      act(() => openSupportMessenger({ conversationId: 'conv-1' }));
      render(<SupportWidgetMount launcher />);

      await user.click(await screen.findByRole('button', { name: 'Add to my account' }));
      expect(screen.queryByText(unavailable)).not.toBeInTheDocument();
      expect(claims).toEqual([]);
      const question = await screen.findByRole('alertdialog');
      await user.click(within(question).getByRole('button', { name: 'Add to my account' }));

      expect(await screen.findByText('I was charged twice')).toBeInTheDocument();
      expect(claims).toHaveLength(1);
      expect(screen.queryByRole('button', { name: 'Add to my account' })).not.toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByRole('textbox', { name: 'Message support' })).toHaveFocus();
      });
    });

    it('leads to the home, and shows nothing of it, when this browser did not start it', async () => {
      const claims = installSignedInFetch(() =>
        jsonResponse({ conversations: [{ ...SUMMARY, id: 'conv-2', title: 'Another one' }] }),
      );
      const user = userEvent.setup();
      act(() => openSupportMessenger({ conversationId: 'conv-1' }));
      render(<SupportWidgetMount launcher />);

      expect(await screen.findByText(unavailable)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add to my account' })).not.toBeInTheDocument();
      expect(screen.queryByText('Another one')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Go to support home' }));
      expect(await screen.findByText('How can we help?')).toBeInTheDocument();
      expect(claims).toEqual([]);
    });

    it('asks again when it could not look for it', async () => {
      let failing = true;
      installSignedInFetch(() =>
        failing ? jsonResponse({}, 503) : jsonResponse({ conversations: [SUMMARY] }),
      );
      const user = userEvent.setup();
      act(() => openSupportMessenger({ conversationId: 'conv-1' }));
      render(<SupportWidgetMount launcher />);

      const again = await screen.findByRole('button', { name: 'Try again' });
      expect(screen.queryByText(unavailable)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Go to support home' })).toBeInTheDocument();
      failing = false;
      await user.click(again);
      expect(await screen.findByRole('button', { name: 'Add to my account' })).toBeInTheDocument();
    });

    it('offers it after a sign-in in another tab, here and on the home', async () => {
      let signedInElsewhere = false;
      let added = false;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes('/api/support/account/context')) {
            return signedInElsewhere ? jsonResponse({}) : jsonResponse({}, 401);
          }
          if (url === '/api/support/conversations/claimable') {
            return jsonResponse({ conversations: signedInElsewhere ? [SUMMARY] : [] });
          }
          if (url.startsWith('/api/support/conversations/conv-1')) {
            if (url.endsWith('/claim')) added = true;
            return signedInElsewhere && !added ? NOT_FOUND() : jsonResponse(THREAD);
          }
          return jsonResponse({ conversations: [], nextCursor: null });
        }),
      );
      const user = userEvent.setup();
      act(() => openSupportMessenger({ conversationId: 'conv-1' }));
      render(<SupportWidgetMount launcher />);
      expect(await screen.findByText('I was charged twice')).toBeInTheDocument();
      await user.type(screen.getByRole('textbox', { name: 'Message support' }), 'On the 3rd');

      signedInElsewhere = true;
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(await screen.findByRole('button', { name: 'Add to my account' })).toBeInTheDocument();
      expect(screen.queryByText('I was charged twice')).not.toBeInTheDocument();
      expect(screen.queryByText(unavailable)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'Sign in to see your conversations' }),
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Go to support home' }));
      expect(
        await screen.findByRole('heading', {
          name: 'Conversations from this browser while signed out',
        }),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Add to my account' }));
      const question = await screen.findByRole('alertdialog');
      await user.click(within(question).getByRole('button', { name: 'Add to my account' }));
      expect(await screen.findByText('I was charged twice')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Message support' })).toHaveValue('On the 3rd');
    });

    it('knows a sign-in in another tab once the messenger is opened again', async () => {
      let account = () => jsonResponse({}, 401);
      installSignedInFetch(() => jsonResponse({ conversations: [SUMMARY] }), {
        account: () => account(),
      });
      const user = userEvent.setup();
      render(<SupportWidgetMount launcher />);
      await user.click(screen.getByRole('button', { name: /open product support/i }));
      await screen.findByText('How can we help?');
      const offered = { name: 'Conversations from this browser while signed out' };
      expect(screen.queryByRole('heading', offered)).not.toBeInTheDocument();

      account = () => jsonResponse({});
      await user.click(screen.getByRole('button', { name: 'Close support' }));
      await user.click(screen.getByRole('button', { name: /open product support/i }));
      expect(await screen.findByRole('heading', offered)).toBeInTheDocument();
    });

    it.each([429, 500, 503])(
      'does not take an account check that failed with %s for a visitor',
      async (status) => {
        installSignedInFetch(() => jsonResponse({ conversations: [SUMMARY] }), {
          account: () => jsonResponse({}, status),
        });
        act(() => openSupportMessenger({ conversationId: 'conv-1' }));
        render(<SupportWidgetMount launcher />);
        expect(
          await screen.findByRole('button', { name: 'Add to my account' }),
        ).toBeInTheDocument();
        expect(screen.queryByText(unavailable)).not.toBeInTheDocument();
      },
    );

    it('asks nobody to sign in while it is not known whether they are', async () => {
      installSignedInFetch(() => jsonResponse({ conversations: [] }), {
        account: () => jsonResponse({}, 503),
      });
      act(() => openSupportMessenger({ conversationId: 'conv-1' }));
      render(<SupportWidgetMount launcher />);
      expect(await screen.findByText(unavailable)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Go to support home' })).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'Sign in to see your conversations' }),
      ).not.toBeInTheDocument();
    });

    it('says of an expired email link only what it knows, and leads on once it knows more', async () => {
      let status = 503;
      installSignedInFetch(() => jsonResponse({ conversations: [SUMMARY] }), {
        account: () => jsonResponse({}, status),
      });
      window.history.pushState({}, '', '/support?conversation=conv-1#access=link-token-123');
      render(<SupportWidgetMount launcher />);
      expect(await screen.findByText('This link has expired.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Go to support home' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add to my account' })).not.toBeInTheDocument();

      status = 200;
      expect(
        await screen.findByText(
          'This link has expired. Your conversations are on the support home.',
          {},
          { timeout: 4_000 },
        ),
      ).toBeInTheDocument();
    });

    it('stops offering one that can no longer be added', async () => {
      installSignedInFetch(() => jsonResponse({ conversations: [SUMMARY] }), { claim: NOT_FOUND });
      const user = userEvent.setup();
      act(() => openSupportMessenger({ conversationId: 'conv-1' }));
      render(<SupportWidgetMount launcher />);
      await user.click(await screen.findByRole('button', { name: 'Add to my account' }));
      const question = await screen.findByRole('alertdialog');
      await user.click(within(question).getByRole('button', { name: 'Add to my account' }));

      expect(await screen.findByText(unavailable)).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('button', { name: 'Add to my account' })).not.toBeInTheDocument();
      expect(screen.queryByText(/You started this conversation/u)).not.toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Go to support home' })).toHaveFocus();
      });
    });
  });

  it('gives a visitor whose conversation is gone the way to sign in and to the home', async () => {
    act(() => openSupportMessenger({ conversationId: 'conv-gone' }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/support/account/context')) {
          return jsonResponse({ error: 'unauthorized' }, 401);
        }
        if (url.endsWith('/claimable')) return jsonResponse({ conversations: [] });
        return jsonResponse(
          { error: { code: 'NOT_FOUND', details: { reason: 'conversation_not_found' } } },
          404,
        );
      }),
    );
    render(<SupportWidgetMount launcher />);
    expect(await screen.findByText('This conversation is no longer available.')).toBeVisible();
    expect(
      await screen.findByRole('link', { name: 'Sign in to see your conversations' }),
    ).toHaveAttribute('href', expect.stringMatching(/^\/login\?redirectTo=.*conv-gone$/u));
    expect(screen.getByRole('button', { name: 'Go to support home' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to my account' })).not.toBeInTheDocument();
  });

  it('opens on a request for a person marked as an accessibility barrier, from the home or from outside', async () => {
    const escalations: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/support/account/context')) {
          return Promise.resolve(jsonResponse({ error: 'unauthorized' }, 401));
        }
        if (url === '/api/support/conversations' && init?.method === 'POST') {
          return Promise.resolve(
            jsonResponse({
              conversation: { ...SUMMARY, id: 'conv-a11y', case: null, handler: 'ai' },
              replayed: false,
            }),
          );
        }
        if (url.endsWith('/escalate')) {
          escalations.push(JSON.parse(String(init?.body)));
          return Promise.resolve(jsonResponse({ error: { code: 'X' } }, 503));
        }
        if (url.startsWith('/api/support/conversations')) {
          return Promise.resolve(jsonResponse({ conversations: [], nextCursor: null }));
        }
        return Promise.resolve(jsonResponse({}, 404));
      }),
    );
    const user = userEvent.setup();
    render(<SupportWidgetMount launcher />);
    await user.click(screen.getByRole('button', { name: /open product support/i }));
    await user.click(
      await screen.findByRole('button', { name: 'Report an accessibility barrier' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Report an accessibility barrier' }),
    ).toBeVisible();
    const topic = screen.getByLabelText('What is it about?');
    expect(topic).toHaveValue('accessibility');
    expect(topic).toHaveDisplayValue('Accessibility barrier');
    // The address field appears once the messenger knows the visitor is signed out.
    const email = await screen.findByLabelText('Your email');
    fireEvent.change(email, { target: { value: 'visitor@example.invalid' } });
    await user.click(screen.getByRole('button', { name: 'Request a person' }));
    await waitFor(() => {
      expect(escalations).toHaveLength(1);
    });
    expect(escalations[0]).toMatchObject({
      reason: 'user_requested',
      category: 'accessibility',
      contactEmail: 'visitor@example.invalid',
    });
    expect(escalations[0]).not.toHaveProperty('priority');
    expect(escalations[0]).not.toHaveProperty('clientMessageId');

    // Sent again after a failure the same words keep their id, and other words get their own.
    const details = screen.getByLabelText('Anything the specialist should know (optional)');
    const ask = async (words: string) => {
      fireEvent.change(details, { target: { value: words } });
      const before = escalations.length;
      await user.click(await screen.findByRole('button', { name: 'Request a person' }));
      await waitFor(() => {
        expect(escalations).toHaveLength(before + 1);
      });
      return (escalations[before] as { clientMessageId?: string }).clientMessageId;
    };
    const first = await ask('The menu cannot be reached.');
    expect(first).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(await ask('The menu cannot be reached. ')).toBe(first);
    expect(await ask('The menu and the search.')).not.toBe(first);
  });

  it('opens straight on the accessibility report when another page asks for it', async () => {
    render(<SupportWidgetMount launcher={false} />);
    act(() => {
      openSupportMessenger({ requestCategory: 'accessibility' });
    });
    expect(
      await screen.findByRole('heading', { name: 'Report an accessibility barrier' }),
    ).toBeVisible();
    expect(screen.getByLabelText('What is it about?')).toHaveValue('accessibility');
  });

  it('keeps keyboard focus on the launcher when the account changes', () => {
    render(<SupportWidgetMount launcher />);
    screen.getByRole('button', { name: /open product support/i }).focus();

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /open product support/i }),
    );
  });

  it('returns focus to the launcher when the account changes while the messenger is open', async () => {
    const user = userEvent.setup();
    render(<SupportWidgetMount launcher />);
    await user.click(screen.getByRole('button', { name: /open product support/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Product support' });
    screen.getByRole('button', { name: 'Close support' }).focus();
    expect(dialog.contains(document.activeElement)).toBe(true);

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /open product support/i }),
    );
  });

  it('returns focus to the control that opened the messenger when the account changes where no launcher is shown', async () => {
    mockPathname.mockReturnValue('/chat');
    const opener = document.createElement('button');
    opener.textContent = 'Get help';
    document.body.append(opener);
    opener.focus();
    render(<SupportWidgetMount launcher={false} />);
    act(() => {
      openSupportMessenger();
    });
    const dialog = await screen.findByRole('dialog', { name: 'Product support' });
    screen.getByRole('button', { name: 'Close support' }).focus();
    expect(dialog.contains(document.activeElement)).toBe(true);

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('leaves focus where it is when the account changes and focus is outside the widget', () => {
    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Elsewhere';
    document.body.append(elsewhere);
    render(<SupportWidgetMount launcher />);
    elsewhere.focus();

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('still forgets the account when noting where focus sat fails', async () => {
    const user = userEvent.setup();
    render(<SupportWidgetMount launcher />);
    await user.click(screen.getByRole('button', { name: /open product support/i }));
    await screen.findByRole('dialog', { name: 'Product support' });
    const stop = onBeforeMessengerAccountForgotten(() => {
      throw new Error('a holder that fails');
    });

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });
    stop();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('carries the public page palette', () => {
    const { container } = render(<SupportWidgetMount launcher />);
    const root = container.querySelector('[data-support-widget]');
    expect(root).toHaveAttribute('data-design', 'agi');
    expect(root).toHaveClass('agi-modal-scope');
  });
});

describe('route visibility rules', () => {
  it('shows the launcher only on the pages people open to ask for help', () => {
    for (const route of ['/help', '/help/getting-started', '/support']) {
      expect(isSupportWidgetVisible(route), route).toBe(true);
    }
    for (const route of [
      '/pricing',
      '/refund-policy',
      '/sla',
      '/contact',
      '/contact-sales',
      '/status',
      '/faq',
    ]) {
      expect(isSupportWidgetVisible(route), route).toBe(false);
    }
    expect(isSupportWidgetVisible(null)).toBe(false);
  });

  it('keeps it off the signed-in product, whose account menu opens the messenger instead', () => {
    for (const route of [
      '/',
      '/chat',
      '/chat/abc',
      '/settings/billing',
      '/billing',
      '/login',
      '/docs',
      '/docs/get-started/web',
    ]) {
      expect(isSupportWidgetVisible(route)).toBe(false);
    }
    expect(isSupportWidgetVisible('/connect/vscode')).toBe(false);
  });

  it('does not treat a prefix collision as a match', () => {
    expect(isSupportWidgetVisible('/helpful')).toBe(false);
    expect(isSupportWidgetVisible('/supporting')).toBe(false);
    expect(isSupportWidgetVisible('/contact-us')).toBe(false);
  });

  it('lists only absolute paths', () => {
    for (const prefix of SUPPORT_WIDGET_ROUTE_PREFIXES) expect(prefix).toMatch(/^\/[a-z-]+$/u);
  });
});

describe('support launcher clearance', () => {
  const MINIMUM_TARGET_PX = 24;
  const MINIMUM_TOUCH_TARGET_PX = 44;
  // The half pixel against the viewport edge does not hit-test, so a launcher
  // docked there at exactly the floor measures under it in a browser.
  const EDGE_LOSS_PX = 0.5;
  const ICON_ONLY_BELOW = '(max-width: 80rem)';
  const DOCKED_BELOW = '(max-width: 72.25rem)';
  const DOCKED_LAUNCHER = ':global(body:has(#help-article-title)) .launcher';
  const DOCKED_ON_TOUCH = '(max-width: 72.25rem) and (pointer: coarse)';
  const SINGLE_COLUMN_ARTICLE = '(max-width: 56rem)';
  const SINGLE_COLUMN_ARTICLE_ON_TOUCH = '(max-width: 56rem) and (pointer: coarse)';
  const ARTICLE_GUTTER = '.dx-main:where(:has(#help-article-title))';

  const widgetCss = postcss.parse(
    readFileSync(join(__dirname, '..', 'components', 'Messenger.module.css'), 'utf8'),
  );
  const docsCss = postcss.parse(
    readFileSync(join(__dirname, '..', '..', 'docs', 'docs.css'), 'utf8'),
  );
  const spaceTokens = new Map<string, number>();
  postcss
    .parse(
      readFileSync(
        createRequire(__filename).resolve('@agiworkforce/design-tokens/foundation.css'),
        'utf8',
      ),
    )
    .walkDecls(/^--space-\d+$/u, (declaration) => {
      spaceTokens.set(declaration.prop, Number.parseFloat(declaration.value));
    });

  function declarations(css: postcss.Root, media: string | null, selector: string) {
    const found = new Map<string, string>();
    css.walkRules((rule) => {
      const parent = rule.parent;
      const ruleMedia =
        parent instanceof postcss.AtRule && parent.name === 'media' ? parent.params : null;
      if (ruleMedia !== media || !rule.selectors.includes(selector)) return;
      rule.walkDecls((declaration) => {
        found.set(declaration.prop, declaration.value);
      });
    });
    return found;
  }

  function pixels(value: string | undefined): number {
    if (value === undefined) throw new Error('The length is not declared');
    const resolved = value.replace(/var\((--space-\d+)\)/gu, (_match, name: string) => {
      const token = spaceTokens.get(name);
      if (token === undefined) throw new Error(`Unknown spacing token ${name}`);
      return `${token}px`;
    });
    const terms = resolved
      .replace(/^calc\((.*)\)$/u, '$1')
      .split('+')
      .map((term) => term.trim());
    if (!terms.every((term) => /^\d+(?:\.\d+)?px$/u.test(term))) {
      throw new Error(`Cannot resolve the length ${value}`);
    }
    return terms.reduce((sum, term) => sum + Number.parseFloat(term), 0);
  }

  it('lets the page show through and take clicks everywhere but the launcher and the panel', () => {
    const root = declarations(widgetCss, null, '.root[data-support-widget]');
    expect(root.get('background')).toBe('transparent');
    expect(root.get('pointer-events')).toBe('none');
    expect(declarations(widgetCss, null, '.launcher').get('pointer-events')).toBe('auto');
    expect(declarations(widgetCss, null, '.panel').get('pointer-events')).toBe('auto');
  });

  it('starts the words of a link in a notice at the edge of the lines around it', () => {
    const link = declarations(widgetCss, null, '.textButton');
    const inNotice = declarations(widgetCss, null, '.notice > .textButton');
    const [, sides] = (link.get('padding') ?? '').split(' ');
    expect(inNotice.get('margin-inline-start')).toBe(`-${String(sides)}`);
  });

  it('drops the label while the documentation is one column, so the pill cannot reach the article', () => {
    const label = declarations(widgetCss, ICON_ONLY_BELOW, '.launcherLabel');
    expect(label.get('position')).toBe('absolute');
    expect(label.get('clip')).toBe('rect(0, 0, 0, 0)');
    expect(declarations(widgetCss, ICON_ONLY_BELOW, '.launcher').get('padding')).toBe('0');
  });

  it('docks to the screen edge at no less than the minimum target width', () => {
    const docked = declarations(widgetCss, DOCKED_BELOW, DOCKED_LAUNCHER);
    expect(pixels(docked.get('min-width')) - EDGE_LOSS_PX).toBeGreaterThanOrEqual(
      MINIMUM_TARGET_PX,
    );
    expect(docked.get('margin-right')).toBe('calc(-1 * var(--msg-edge))');
    expect(declarations(widgetCss, null, '.root').get('right')).toBe('var(--msg-edge)');
    expect(pixels(docked.get('min-height'))).toBeGreaterThanOrEqual(MINIMUM_TARGET_PX);
  });

  it('docks as a full touch target on a coarse pointer', () => {
    const docked = declarations(widgetCss, DOCKED_ON_TOUCH, DOCKED_LAUNCHER);
    expect(pixels(docked.get('min-width')) - EDGE_LOSS_PX).toBeGreaterThanOrEqual(
      MINIMUM_TOUCH_TARGET_PX,
    );
    expect(
      pixels(declarations(widgetCss, DOCKED_BELOW, DOCKED_LAUNCHER).get('min-height')),
    ).toBeGreaterThanOrEqual(MINIMUM_TOUCH_TARGET_PX);
  });

  it('draws the focus ring of the docked launcher inside it, clear of the screen edge', () => {
    const ring = declarations(widgetCss, null, '.launcher:focus-visible');
    const docked = declarations(widgetCss, DOCKED_BELOW, `${DOCKED_LAUNCHER}:focus-visible`);
    const width = Number.parseFloat(ring.get('outline') ?? '');
    const offset = Number.parseFloat(docked.get('outline-offset') ?? '');
    expect(width).toBeGreaterThan(0);
    expect(width + offset).toBeLessThanOrEqual(0);
  });

  it('keeps a gutter beside a help article wider than the docked launcher', () => {
    const docked = pixels(declarations(widgetCss, DOCKED_BELOW, DOCKED_LAUNCHER).get('min-width'));
    const gutter = pixels(
      declarations(docsCss, SINGLE_COLUMN_ARTICLE, ARTICLE_GUTTER).get('padding-inline-end'),
    );
    expect(gutter).toBeGreaterThan(docked);
  });

  it('keeps that gutter wider than the touch launcher at every width it docks', () => {
    const docked = pixels(
      declarations(widgetCss, DOCKED_ON_TOUCH, DOCKED_LAUNCHER).get('min-width'),
    );
    const singleColumn = pixels(
      declarations(docsCss, SINGLE_COLUMN_ARTICLE_ON_TOUCH, ARTICLE_GUTTER).get(
        'padding-inline-end',
      ),
    );
    const shell = pixels(declarations(docsCss, null, '.dx-shell').get('padding-inline'));
    const besideTheRail = pixels(
      declarations(docsCss, DOCKED_ON_TOUCH, ARTICLE_GUTTER).get('padding-inline-end'),
    );
    expect(singleColumn).toBeGreaterThan(docked);
    expect(shell + besideTheRail).toBeGreaterThan(docked);
  });

  it('orders the article gutters so the narrowest touch layout is decided last', () => {
    const order: (string | null)[] = [];
    docsCss.walkRules((rule) => {
      if (rule.selector !== ARTICLE_GUTTER) return;
      const parent = rule.parent;
      order.push(
        parent instanceof postcss.AtRule && parent.name === 'media' ? parent.params : null,
      );
    });
    expect(order).toEqual([SINGLE_COLUMN_ARTICLE, DOCKED_ON_TOUCH, SINGLE_COLUMN_ARTICLE_ON_TOUCH]);
  });

  it('leaves a printed help article to the print reset, which a launcher gutter must not outrank', () => {
    expect(declarations(docsCss, 'print', '.dx .dx-main').get('padding')).toBe('0');
    const gutterSelectors: string[] = [];
    docsCss.walkRules((rule) => {
      if (rule.selector.endsWith(' .dx-toc')) return;
      if (rule.selector.includes('#help-article-title')) gutterSelectors.push(...rule.selectors);
    });
    expect(gutterSelectors.length).toBeGreaterThan(0);
    for (const selector of gutterSelectors) {
      expect(selector).toBe(ARTICLE_GUTTER);
      expect(selector.replace(/:where\(.*\)$/u, '')).toBe('.dx-main');
    }
  });
});
