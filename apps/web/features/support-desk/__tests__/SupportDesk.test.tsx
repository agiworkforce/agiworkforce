import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibClientCsrf = typeof import('@/lib/client/csrf');
type ModuleNavigation = typeof import('next/navigation');
type ModuleReact = typeof import('react');
import type {
  SupportDeskCaseDetail,
  SupportDeskInboxPage,
} from '@agiworkforce/cloud-contracts/support';

/** As Next does: the hook follows the address, whoever changed it and however. */
const ADDRESS_CHANGED = 'test:address-changed';
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', async (importOriginal) => {
  const { useMemo, useSyncExternalStore } = await vi.importActual<ModuleReact>('react');
  const subscribe = (changed: () => void) => {
    window.addEventListener('popstate', changed);
    window.addEventListener('test:address-changed', changed);
    return () => {
      window.removeEventListener('popstate', changed);
      window.removeEventListener('test:address-changed', changed);
    };
  };
  return {
    ...(await importOriginal<ModuleNavigation>()),
    useRouter: () => router,
    useSearchParams: () => {
      const search = useSyncExternalStore(subscribe, () => window.location.search);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibClientCsrf>()),
  addCsrfHeaders: async (headers: Record<string, string>) => ({ ...headers, 'x-csrf-token': 't' }),
}));

import SupportDesk from '../components/SupportDesk';

const TICKET = '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55';
const REPORT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const VIEWER = {
  userId: 'user_support',
  isPlatformAdmin: false,
  accounts: { accountsPath: '/admin/staff/support', accountsHash: '' },
};

const ROW = {
  ticketId: TICKET,
  reference: 'AGI-20261213-ABCDEF12',
  conversationId: '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56',
  title: 'Charged twice',
  customer: {
    userId: 'user_c',
    displayName: 'Casey',
    email: 'casey@example.com',
    plan: 'Premium',
    isSender: true,
    senderEmail: null,
  },
  productSurface: 'web',
  category: 'billing',
  priority: 'normal',
  status: 'open',
  waitingOn: 'support',
  handler: 'human_requested',
  assignee: null,
  escalationReason: 'user_requested',
  tags: [],
  createdAt: '2026-12-13T09:00:00.000Z',
  updatedAt: '2026-12-13T09:00:00.000Z',
  lastCustomerMessageAt: '2026-12-13T09:00:00.000Z',
  lastStaffMessageAt: null,
  lastCustomerMessagePreview: 'I was charged twice this month',
  lastCustomerMessageVia: null,
  firstResponseDueAt: '2099-12-15T09:00:00.000Z',
  firstResponseAt: null,
  responseDueAt: '2099-12-15T09:00:00.000Z',
  pendingRefund: null,
  openEngineeringEscalation: false,
  version: 3,
} as const;

const COUNTS = {
  all_open: 1,
  new: 1,
  unassigned: 1,
  mine: 0,
  waiting_support: 1,
  waiting_customer: 0,
  escalated: 0,
  refund_review: 0,
  overdue: 0,
  resolved: 0,
  closed: 0,
};

const INBOX: SupportDeskInboxPage = {
  cases: [ROW as never],
  nextCursor: null,
  counts: COUNTS,
  serverTime: '2026-12-13T09:01:00.000Z',
};

const DETAIL = {
  report: null,
  case: {
    ...ROW,
    handover: {
      issue: 'Duplicate charge',
      findings: [],
      stepsTried: [],
      actionsTaken: [],
      references: {},
    },
    assignedAt: null,
    reopenedCount: 0,
    reopenedAt: null,
    resolvedAt: null,
    closedAt: null,
    diagnostics: null,
  },
  conversation: {
    id: ROW.conversationId,
    status: 'active',
    handler: 'human_requested',
    handlerChangedAt: null,
    resolution: null,
    visitor: false,
    surface: 'web-app',
    createdAt: '2026-12-13T09:00:00.000Z',
    lastActivityAt: '2026-12-13T09:00:00.000Z',
    messageSeq: 2,
  },
  messages: [
    {
      seq: 1,
      author: 'user',
      kind: 'message',
      eventType: null,
      authorDisplayName: null,
      clientMessageId: null,
      payload: {},
      body: 'I was charged twice this month',
      createdAt: '2026-12-13T09:00:00.000Z',
      authorUserId: null,
    },
    {
      seq: 2,
      author: 'system',
      kind: 'event',
      eventType: 'case_opened',
      authorDisplayName: null,
      clientMessageId: null,
      payload: {},
      body: 'Your request has been submitted successfully. A human support specialist will review your case and get back to you within',
      createdAt: '2026-12-13T09:00:01.000Z',
      authorUserId: null,
    },
  ],
  nextAfter: 2,
  notes: [],
  events: [],
  toolRuns: [],
  refundRequests: [],
  engineeringEscalations: [],
  customer: null,
  assignableStaff: [{ userId: 'user_support', displayName: 'Sam' }],
  serverTime: '2026-12-13T09:01:00.000Z',
} as unknown as SupportDeskCaseDetail;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderDesk(viewer = VIEWER) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SupportDesk viewer={viewer} />
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

const openAt = (search: string) =>
  window.history.replaceState(null, '', `/admin/support${search ? `?${search}` : ''}`);

beforeEach(() => {
  window.sessionStorage.clear();
  router.push.mockClear();
  for (const how of ['pushState', 'replaceState'] as const) {
    const original = window.history[how].bind(window.history);
    vi.spyOn(window.history, how).mockImplementation((...args) => {
      original(...args);
      window.dispatchEvent(new Event(ADDRESS_CHANGED));
    });
  }
  openAt(`case=${TICKET}`);
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/support/staff/tickets?')) return json(INBOX);
    if (url === `/api/support/staff/tickets/${TICKET}`) return json(DETAIL);
    if (url.startsWith(`/api/support/staff/tickets/${TICKET}?after=`)) {
      return json({
        ticketId: TICKET,
        version: 3,
        updatedAt: ROW.updatedAt,
        conversation: DETAIL.conversation,
        messages: [],
        nextAfter: 2,
      });
    }
    if (url === `/api/support/staff/tickets/${TICKET}/replies` && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { body: string };
      return json(
        {
          case: { ...DETAIL.case, status: 'awaiting_customer', waitingOn: 'customer', version: 4 },
          conversation: { ...DETAIL.conversation, handler: 'human', messageSeq: 3 },
          messages: [
            {
              ...DETAIL.messages[0],
              seq: 3,
              author: 'agent',
              authorDisplayName: 'Sam',
              authorUserId: 'user_support',
              body: body.body,
            },
          ],
          nextAfter: 3,
          replayed: false,
        },
        201,
      );
    }
    return json({ error: { message: 'unexpected' } }, 500);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('SupportDesk', () => {
  it('shows the inbox row with its reference, status, deadline and preview, and the open case thread', async () => {
    renderDesk();
    const list = await screen.findByRole('region', { name: /All open cases/ });
    expect(await within(list).findByText('AGI-20261213-ABCDEF12')).toBeTruthy();
    expect(within(list).getByText('I was charged twice this month')).toBeTruthy();
    expect(within(list).getByText(/Reply due in/)).toBeTruthy();
    const thread = await screen.findByRole('log', { name: 'Conversation with the customer' });
    expect(within(thread).getByText('I was charged twice this month')).toBeTruthy();
    expect(
      within(thread).getByText(
        'Your request has been submitted successfully. A human support specialist will review your case and get back to you within',
      ),
    ).toBeTruthy();
  });

  it('keeps the public reply and the internal note in separate composers', async () => {
    renderDesk();
    await screen.findByRole('log', { name: 'Conversation with the customer' });
    expect(
      screen.getByRole('tab', { name: 'Reply to customer' }).getAttribute('aria-selected'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Internal note' }));
    expect(
      screen.getByText('Internal. Never shown to the customer and never emailed.'),
    ).toBeTruthy();
  });

  it('sends a reply once with its client id, shows it in the thread, and clears the draft', async () => {
    renderDesk();
    await screen.findByRole('log', { name: 'Conversation with the customer' });
    const box = screen.getByLabelText('Reply to the customer');
    fireEvent.change(box, { target: { value: 'I can see the duplicate charge.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));

    await waitFor(() =>
      expect(
        within(screen.getByRole('log')).getByText('I can see the duplicate charge.'),
      ).toBeTruthy(),
    );
    const sends = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/replies'));
    expect(sends).toHaveLength(1);
    const sent = JSON.parse(String((sends[0]?.[1] as RequestInit).body)) as Record<string, unknown>;
    expect(sent).toMatchObject({
      body: 'I can see the duplicate charge.',
      then: 'awaiting_customer',
      lastSeenSeq: 2,
    });
    expect(String(sent['clientMessageId'])).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect((box as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps the case open, the text and the newer message when a resolving reply was refused', async () => {
    const served = fetchMock.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    let wroteAgain = false;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/replies')) {
        wroteAgain = true;
        return json(
          { error: { message: 'x', details: { reason: 'unseen_customer_message' } } },
          409,
        );
      }
      if (wroteAgain && url === `/api/support/staff/tickets/${TICKET}`) {
        return json({
          ...DETAIL,
          messages: [
            ...DETAIL.messages,
            { ...DETAIL.messages[0], seq: 3, body: 'Wait, it also deleted my file.' },
          ],
          nextAfter: 3,
        });
      }
      return served(url, init);
    });
    renderDesk();
    const thread = await screen.findByRole('log', { name: 'Conversation with the customer' });
    const box = screen.getByLabelText('Reply to the customer') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'All done.' } });
    fireEvent.change(screen.getByLabelText('After sending'), { target: { value: 'resolved' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));

    expect(await within(thread).findByText('Wait, it also deleted my file.')).toBeTruthy();
    expect((await screen.findByRole('alert')).textContent).toMatch(/customer wrote again/);
    expect(box.value).toBe('All done.');

    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => {
      const sends = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/replies'));
      expect(sends).toHaveLength(2);
      expect(JSON.parse(String((sends[1]?.[1] as RequestInit).body))).toMatchObject({
        then: 'resolved',
        lastSeenSeq: 3,
      });
    });
  });

  it('keeps an unsent reply when the desk is opened again', async () => {
    const first = renderDesk();
    await screen.findByRole('log', { name: 'Conversation with the customer' });
    fireEvent.change(screen.getByLabelText('Reply to the customer'), {
      target: { value: 'Half-written' },
    });
    first.unmount();
    renderDesk();
    await screen.findByRole('log', { name: 'Conversation with the customer' });
    await waitFor(() =>
      expect((screen.getByLabelText('Reply to the customer') as HTMLTextAreaElement).value).toBe(
        'Half-written',
      ),
    );
  });

  it('asks before a status change that the customer will see', async () => {
    renderDesk();
    await screen.findByRole('log', { name: 'Conversation with the customer' });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'resolved' } });
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toBe(false);
  });

  it.each([
    ['open', ['Open', 'In progress', 'Awaiting customer', 'Resolved', 'Closed']],
    ['in_progress', ['In progress', 'Awaiting customer', 'Resolved', 'Closed']],
    ['awaiting_customer', ['In progress', 'Awaiting customer', 'Resolved', 'Closed']],
    ['resolved', ['Open', 'In progress', 'Awaiting customer', 'Resolved', 'Closed']],
  ])(
    'offers a case that is %s only the statuses the server lets it take',
    async (status, names) => {
      const served = fetchMock.getMockImplementation() as (
        url: string,
        init?: RequestInit,
      ) => Promise<Response>;
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
        url === `/api/support/staff/tickets/${TICKET}`
          ? json({ ...DETAIL, case: { ...DETAIL.case, status } })
          : served(url, init),
      );
      renderDesk();
      const list = await screen.findByLabelText('Status');
      expect(
        within(list)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(names);
    },
  );

  it.each([
    [
      'the assistant holds',
      'ai',
      'in_progress',
      /^The assistant stops answering, and the customer sees that their case is waiting/,
    ],
    ['a person holds', 'human', 'open', /^The customer sees that their case is waiting/],
    ['is resolved', 'human', 'resolved', /The customer is not told\.$/],
    ['waits for the customer', 'human', 'awaiting_customer', /The customer is not told\.$/],
  ])(
    'says what the customer is told when a case that %s loses its assignee',
    async (_case, handler, status, said) => {
      const served = fetchMock.getMockImplementation() as (
        url: string,
        init?: RequestInit,
      ) => Promise<Response>;
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
        url === `/api/support/staff/tickets/${TICKET}`
          ? json({
              ...DETAIL,
              case: { ...DETAIL.case, status, assignee: DETAIL.assignableStaff[0] },
              conversation: { ...DETAIL.conversation, handler },
            })
          : served(url, init),
      );
      renderDesk();
      fireEvent.change(await screen.findByLabelText('Assignee'), { target: { value: '' } });
      const question = await screen.findByRole('alertdialog');
      expect(within(question).getByText(said)).toBeInTheDocument();
    },
  );

  it.each([
    ['open', 'The customer sees that a named specialist from the support team has their case.'],
    ['resolved', 'They have the case if it opens again. The customer is not told.'],
    ['closed', 'They have the case if it opens again. The customer is not told.'],
  ])(
    'says what the customer is told when a case that is %s gets a person',
    async (status, said) => {
      const served = fetchMock.getMockImplementation() as (
        url: string,
        init?: RequestInit,
      ) => Promise<Response>;
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
        url === `/api/support/staff/tickets/${TICKET}`
          ? json({ ...DETAIL, case: { ...DETAIL.case, status } })
          : served(url, init),
      );
      renderDesk();
      fireEvent.change(await screen.findByLabelText('Assignee'), {
        target: { value: 'user_support' },
      });
      const question = await screen.findByRole('alertdialog');
      expect(within(question).getByText(said)).toBeInTheDocument();
    },
  );

  it.each(['resolved', 'closed'] as const)(
    'says of a case that is %s neither that it waits nor who answers, and offers no handover',
    async (status) => {
      const served = fetchMock.getMockImplementation() as (
        url: string,
        init?: RequestInit,
      ) => Promise<Response>;
      let handler = 'human_requested';
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.startsWith('/api/support/staff/tickets?')) {
          return json({ ...INBOX, cases: [{ ...ROW, status, handler }] });
        }
        return url === `/api/support/staff/tickets/${TICKET}`
          ? json({
              ...DETAIL,
              case: { ...DETAIL.case, status, handler },
              conversation: { ...DETAIL.conversation, handler },
            })
          : served(url, init);
      });
      const { unmount } = renderDesk();
      expect(await screen.findByLabelText('Status')).toHaveValue(status);
      await screen.findByRole('button', { name: /Casey/ });
      expect(screen.queryByText('Waiting for a person')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Take over' })).toBeNull();
      unmount();

      handler = 'human';
      renderDesk();
      expect(await screen.findByLabelText('Status')).toHaveValue(status);
      expect(screen.queryByText('Specialist answering')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Return to assistant' })).toBeNull();
    },
  );

  it('says on an open case that it waits for a person, and offers to take it over', async () => {
    renderDesk();
    const row = await screen.findByRole('button', { name: /Casey/ });
    expect(within(row).getByText('Waiting for a person')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Take over' })).toBeInTheDocument();
    expect(screen.getAllByText('Waiting for a person')).toHaveLength(2);
  });

  it('spells a priority the same in the list, the case and the filter', async () => {
    renderDesk();
    const names = ['Low', 'Normal', 'High', 'Urgent'];
    const optionsOf = (select: HTMLElement) =>
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent);
    const row = await screen.findByRole('button', { name: /Casey/ });
    expect(within(row).getByText('Normal')).toBeInTheDocument();
    expect(optionsOf(await screen.findByLabelText('Priority'))).toEqual(names);
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(optionsOf(screen.getAllByLabelText('Priority')[0]!)).toEqual(['Any', ...names]);
  });

  it('marks a message that came through an emailed link', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/support/staff/tickets?')) return json(INBOX);
      return json({
        ...DETAIL,
        messages: [
          { ...DETAIL.messages[0], payload: { via: 'access_link' }, body: 'Please reset my email' },
        ],
      });
    });
    renderDesk();
    const thread = await screen.findByRole('log', { name: 'Conversation with the customer' });
    expect(await within(thread).findByText(/Sent from an email link/)).toBeTruthy();
  });

  describe('a recovery request somebody not signed in sent about an account', () => {
    const words = 'Lost: the two-factor device';
    const row = {
      ...ROW,
      title: 'Account recovery request',
      escalationReason: 'recovery',
      customer: { ...ROW.customer, isSender: false, senderEmail: 'stranger@example.com' },
      lastCustomerMessagePreview: words,
      lastCustomerMessageVia: 'signed_out',
    };
    const event = (id: string, eventType: string, detail: Record<string, unknown>) => ({
      id,
      actorKind: 'customer',
      actor: null,
      eventType,
      detail,
      createdAt: ROW.createdAt,
    });
    beforeEach(() => {
      const served = fetchMock.getMockImplementation() as (
        url: string,
        init?: RequestInit,
      ) => Promise<Response>;
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.startsWith('/api/support/staff/tickets?')) return json({ ...INBOX, cases: [row] });
        if (url === `/api/support/staff/tickets/${TICKET}`) {
          return json({
            ...DETAIL,
            case: { ...DETAIL.case, ...row },
            conversation: { ...DETAIL.conversation, visitor: true },
            messages: [{ ...DETAIL.messages[0], payload: { via: 'signed_out' }, body: words }],
            nextAfter: 1,
            events: [
              event('e1', 'case_opened', {}),
              event('e2', 'customer_replied', { via: 'access_link' }),
            ],
          });
        }
        return served(url, init);
      });
    });

    it('never calls the words the customer’s, in the list, the thread or the history', async () => {
      renderDesk();
      const list = await screen.findByRole('region', { name: /All open cases/ });
      expect(await within(list).findByText('About Casey')).toBeTruthy();
      expect(within(list).getByText('stranger@example.com')).toBeTruthy();
      expect(within(list).queryByText('casey@example.com')).toBeNull();
      expect(within(list).getByText(/Sent while signed out, not verified/)).toBeTruthy();
      expect(within(list).getByText(/^Someone not signed in wrote/)).toBeTruthy();
      expect(within(list).queryByText(/Customer wrote/)).toBeNull();

      const thread = await screen.findByRole('log', { name: 'Conversation with the customer' });
      expect(within(thread).getByText(/Sent while signed out, not verified/)).toBeTruthy();
      expect(within(thread).queryByText(/Customer,/)).toBeNull();

      const history = screen.getByRole('region', { name: 'History' });
      expect(
        within(history)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual([
        expect.stringMatching(/^Case opened, Someone not signed in,/),
        expect.stringMatching(/^Reply received, Someone not signed in,/),
      ]);
    });

    it('keeps the sender and their address apart from the account it is about', async () => {
      renderDesk();
      const sender = await screen.findByRole('region', { name: 'Who sent this' });
      expect(within(sender).getByText('Sent while signed out, not verified')).toBeTruthy();
      expect(within(sender).getByText('stranger@example.com')).toBeTruthy();
      const account = screen.getByRole('region', { name: 'Account this is about' });
      expect(within(account).getByText('casey@example.com')).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'Customer' })).toBeNull();
    });

    it('does not say the customer wrote again when it was somebody else', async () => {
      const served = fetchMock.getMockImplementation() as (
        url: string,
        init?: RequestInit,
      ) => Promise<Response>;
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
        url.endsWith('/replies')
          ? json({ error: { message: 'x', details: { reason: 'unseen_customer_message' } } }, 409)
          : served(url, init),
      );
      renderDesk();
      fireEvent.change(await screen.findByLabelText('Reply to the customer'), {
        target: { value: 'Send proof.' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
      expect((await screen.findByRole('alert')).textContent).toMatch(
        /^Someone not signed in wrote again/,
      );
    });
  });

  it.each([
    'Duplicate charge',
    "Refund requested for a plan payment (Charged twice). Customer's words: I was charged twice",
    'The provider reported the refund for a plan payment as failed; the request is pending again and needs a person.',
  ])('says what a case is about without naming who wrote it: %s', async (issue) => {
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith('/api/support/staff/tickets?')
        ? json(INBOX)
        : json({
            ...DETAIL,
            case: { ...DETAIL.case, handover: { ...DETAIL.case.handover, issue } },
          }),
    );
    renderDesk();
    const section = await screen.findByRole('region', { name: 'Assistant investigation' });
    const heading = within(section).getByRole('heading', { name: 'What it is about' });
    expect(heading.nextSibling?.textContent).toBe(issue);
    expect(within(section).queryByText(/customer wrote/i)).toBeNull();
  });

  it('calls a visitor without an account a visitor', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith('/api/support/staff/tickets?')
        ? json({ ...INBOX, cases: [{ ...ROW, customer: { ...ROW.customer, userId: null } }] })
        : json({ ...DETAIL, conversation: { ...DETAIL.conversation, visitor: true } }),
    );
    renderDesk();
    const thread = await screen.findByRole('log', { name: 'Conversation with the customer' });
    expect(within(thread).getByText(/^Visitor,/)).toBeTruthy();
    expect(await screen.findByText(/^Visitor wrote/)).toBeTruthy();
    expect(screen.queryByText(/customer wrote/i)).toBeNull();
  });

  it('shows what the report behind a case carried, with its screenshot and the way back', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith('/api/support/staff/tickets?')
        ? json(INBOX)
        : json({
            ...DETAIL,
            report: {
              feedbackId: REPORT,
              sentAt: '2026-12-13T08:00:00.000Z',
              pagePath: '/chat',
              screenshotKey: 'feedback/user_c/shot.png',
              context: { source: 'desktop', type: 'bug', platform: 'macos', version: '1.2.3' },
            },
          }),
    );
    renderDesk();
    const report = await screen.findByRole('region', { name: 'Report' });
    expect(within(report).getByText('Kind').nextSibling?.textContent).toBe('bug');
    expect(within(report).getByText('Source').nextSibling?.textContent).toBe('desktop');
    expect(within(report).getByText('Version').nextSibling?.textContent).toBe('1.2.3');
    expect(within(report).getByRole('img').getAttribute('src')).toBe(
      '/api/operator?view=feedback-screenshot&key=feedback%2Fuser_c%2Fshot.png',
    );
    expect(within(report).getByRole('link', { name: 'Open the report' }).getAttribute('href')).toBe(
      `/admin/support?pane=feedback&report=${REPORT}`,
    );
  });

  it('opens the reports pane on the one report a case links to', async () => {
    openAt(`pane=feedback&report=${REPORT}`);
    renderDesk();
    expect(await screen.findByRole('region', { name: 'Reports and feedback' })).toBeTruthy();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes(`view=feedback&id=${REPORT}`)),
      ).toBe(true),
    );
  });

  describe('going back', () => {
    const heading = () =>
      screen.getByRole('region', { name: / cases$/ }).getAttribute('aria-label');
    const rail = () => screen.getByRole('navigation', { name: 'Support views' });
    const back = async () => {
      const arrived = new Promise((resolve) =>
        window.addEventListener('popstate', resolve, { once: true }),
      );
      act(() => window.history.back());
      await act(async () => void (await arrived));
    };

    it('returns from a case to its list, and from a view to the one before', async () => {
      openAt('');
      renderDesk();
      fireEvent.click(within(rail()).getByRole('button', { name: /^Resolved/ }));
      expect(heading()).toBe('Resolved cases');
      fireEvent.click(await screen.findByRole('button', { name: /AGI-20261213-ABCDEF12/ }));
      await screen.findByRole('log', { name: 'Conversation with the customer' });

      await back();
      expect(screen.queryByRole('log')).toBeNull();
      expect(heading()).toBe('Resolved cases');
      await back();
      expect(heading()).toBe('All open cases');
    });

    it('steps over filters, and adds nothing for a view that is already open', async () => {
      openAt('');
      renderDesk();
      fireEvent.click(within(rail()).getByRole('button', { name: /^Closed/ }));
      const entries = window.history.length;
      fireEvent.click(within(rail()).getByRole('button', { name: /^Closed/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
      fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'high' } });
      expect(window.location.search).toBe('?view=closed&priority=high');
      expect(window.history.length).toBe(entries);
      await back();
      expect(heading()).toBe('All open cases');
    });
  });

  it('says a chosen view is loading instead of showing the cases of the one before', async () => {
    openAt('');
    let answer: (response: Response) => void = () => undefined;
    const served = fetchMock.getMockImplementation() as (url: string) => Promise<Response>;
    fetchMock.mockImplementation((url: string) =>
      url.includes('view=closed')
        ? new Promise<Response>((resolve) => {
            answer = resolve;
          })
        : served(url),
    );
    renderDesk();
    expect(await screen.findByText('AGI-20261213-ABCDEF12')).toBeTruthy();
    const rail = screen.getByRole('navigation', { name: 'Support views' });
    fireEvent.click(within(rail).getByRole('button', { name: /^Closed/ }));
    expect(screen.getByText('Loading cases')).toBeTruthy();
    expect(screen.queryByText('AGI-20261213-ABCDEF12')).toBeNull();
    // The numbers beside the views stay while the list loads.
    expect(within(rail).getByRole('button', { name: /^All open/ }).textContent).toBe('All open1');
    await act(async () => answer(json({ ...INBOX, cases: [] })));
    expect(await screen.findByText('Nothing in closed.')).toBeTruthy();
  });

  it('shows in History at once what this window changed', async () => {
    const served = fetchMock.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    const changed = { ...DETAIL.case, priority: 'high', version: 4 };
    let written = false;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        written = true;
        return json({
          case: changed,
          conversation: DETAIL.conversation,
          messages: [],
          nextAfter: 0,
          replayed: false,
        });
      }
      if (written && url === `/api/support/staff/tickets/${TICKET}`) {
        const event = {
          id: 'e1',
          actorKind: 'staff',
          actor: { userId: 'user_support', displayName: 'Sam' },
          eventType: 'priority_changed',
          detail: {},
          createdAt: ROW.createdAt,
        };
        return json({ ...DETAIL, case: changed, events: [event] });
      }
      return served(url, init);
    });
    renderDesk();
    await screen.findByRole('log', { name: 'Conversation with the customer' });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'high' } });
    const history = screen.getByRole('region', { name: 'History' });
    expect(await within(history).findByText('Priority changed')).toBeTruthy();
  });

  it('goes back to waiting for the customer after a reply that resolved the case', async () => {
    renderDesk();
    const box = await screen.findByLabelText('Reply to the customer');
    const then = screen.getByLabelText('After sending') as HTMLSelectElement;
    fireEvent.change(box, { target: { value: 'All done.' } });
    fireEvent.change(then, { target: { value: 'resolved' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe(''));
    expect(then.value).toBe('awaiting_customer');
  });

  it('offers every pane in the rail and in the narrow-screen view list', async () => {
    openAt('');
    renderDesk();
    const rail = screen.getByRole('navigation', { name: 'Support views' });
    const select = await screen.findByLabelText('View');
    for (const name of ['All conversations', 'Reports and feedback', 'Review', 'Metrics']) {
      expect(within(rail).getByRole('button', { name })).toBeTruthy();
      expect(within(select).getByRole('option', { name })).toBeTruthy();
    }
  });

  it('offers refund decisions in the rail and in the narrow-screen view list to who may read them', async () => {
    openAt('');
    const { unmount } = renderDesk({ ...VIEWER, isPlatformAdmin: true });
    const rail = screen.getByRole('navigation', { name: 'Support views' });
    const link = within(rail).getByRole('link', { name: 'Refund decisions' });
    const select = await screen.findByLabelText('View');
    const option = within(select).getByRole<HTMLOptionElement>('option', {
      name: 'Refund decisions',
    });
    fireEvent.change(select, { target: { value: option.value } });
    expect(router.push).toHaveBeenCalledWith(link.getAttribute('href'));
    expect(window.location.search).toBe('');
    unmount();

    renderDesk();
    expect(
      within(await screen.findByLabelText('View')).queryByRole('option', {
        name: 'Refund decisions',
      }),
    ).toBeNull();
  });
});
