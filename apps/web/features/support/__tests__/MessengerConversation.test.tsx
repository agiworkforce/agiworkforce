import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  SupportConversationView,
  SupportMessageView,
} from '@agiworkforce/cloud-contracts/support';
import {
  MessengerConversation,
  caseDetailFor,
  whoHasIt,
} from '../components/MessengerConversation';
import type { SupportThread } from '../hooks/useSupportThread';

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: (headers: Record<string, string> = {}) => Promise.resolve(headers),
}));

const BASE = { createdAt: '2026-12-13T10:00:00.000Z' };
const EMPTY_PAYLOAD = {
  turn: 'answer' as const,
  citations: [],
  abstention: null,
  offeredActions: [],
  humanOffered: false,
  verifiedFacts: [],
};

function conversation(overrides: Partial<SupportConversationView> = {}): SupportConversationView {
  return {
    id: 'conv-1',
    referenceId: 'S-1',
    title: null,
    status: 'active',
    handler: 'human',
    createdAt: BASE.createdAt,
    lastActivityAt: BASE.createdAt,
    lastSeq: 6,
    assistantPending: false,
    case: {
      ticketId: 't-1',
      referenceId: 'S-1',
      status: 'in_progress',
      customerStatus: 'in_progress',
      statusLabel: 'In progress',
      statusDetail: 'A specialist is working on it.',
      assigned: true,
      assigneeDisplayName: 'Maya',
      category: 'billing',
      waitingOn: 'support',
      responseDueAt: null,
      openedAt: BASE.createdAt,
      resolvedAt: null,
      closedAt: null,
    },
    ...overrides,
  } as SupportConversationView;
}

const MESSAGES: SupportMessageView[] = [
  {
    ...BASE,
    seq: 1,
    author: 'user',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    clientMessageId: 'client-id-1',
    payload: {},
    body: 'I was charged twice',
  },
  {
    ...BASE,
    seq: 2,
    author: 'ai',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    clientMessageId: null,
    payload: {
      ...EMPTY_PAYLOAD,
      citations: [{ id: 'refunds', title: 'Refund policy', url: '/refund-policy' }],
    },
    body: 'I can see two charges on your account.',
  },
  {
    ...BASE,
    seq: 3,
    author: 'system',
    kind: 'event',
    eventType: 'case_opened',
    authorDisplayName: null,
    clientMessageId: null,
    payload: { referenceId: 'S-1', commitment: null },
    body: 'Your request is with the support team.',
  },
  {
    ...BASE,
    seq: 4,
    author: 'agent',
    kind: 'message',
    eventType: null,
    authorDisplayName: 'Maya',
    clientMessageId: null,
    payload: {},
    body: 'I am looking at the second charge now.',
  },
  {
    ...BASE,
    seq: 5,
    author: 'agent',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    clientMessageId: null,
    payload: {},
    body: 'Earlier reply from the live chat.',
  },
  {
    ...BASE,
    seq: 6,
    author: 'system',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    clientMessageId: null,
    payload: {},
    body: 'This conversation was moved from email.',
  },
];

function thread(overrides: Partial<SupportThread> = {}): SupportThread {
  const ok = () => Promise.resolve({ ok: true as const, data: {} });
  return {
    conversation: conversation(),
    messages: MESSAGES,
    outgoing: [],
    load: 'ready',
    loadFailure: null,
    assistantPending: false,
    pollFailure: null,
    send: vi.fn(),
    retry: vi.fn(),
    discard: vi.fn(),
    reload: vi.fn(),
    escalate: vi.fn(() =>
      Promise.resolve({ ok: true as const, data: { commitment: null, alreadyOpen: false } }),
    ),
    feedback: vi.fn(ok),
    close: vi.fn(ok),
    ...overrides,
  };
}

function renderConversation(value: SupportThread) {
  return render(
    <MessengerConversation
      thread={value}
      signedIn
      pendingFirstMessage={null}
      onFirstMessageTaken={vi.fn()}
      withStepUp={null}
    />,
  );
}

describe('MessengerConversation', () => {
  it('tells the customer, the assistant, a named specialist and status events apart', () => {
    renderConversation(thread());
    const log = screen.getByRole('log', { name: 'Conversation' });

    expect(within(log).getByText('I was charged twice').closest('[data-author]')).toHaveAttribute(
      'data-author',
      'user',
    );
    const answer = within(log).getByText('I can see two charges on your account.').closest('li');
    expect(answer).toHaveTextContent('AGI Workforce Support assistant');
    expect(
      within(answer as HTMLElement).getByRole('link', { name: /refund policy/i }),
    ).toHaveAttribute('href', '/refund-policy');

    const specialist = within(log)
      .getByText('I am looking at the second charge now.')
      .closest('li');
    expect(specialist).toHaveTextContent('Maya, Support team');
    expect(specialist).toHaveTextContent('Person');
    expect(specialist).not.toHaveTextContent('assistant');

    const unnamed = within(log).getByText('Earlier reply from the live chat.').closest('li');
    expect(unnamed).toHaveTextContent('Support team');
    expect(unnamed).not.toHaveTextContent('null');

    expect(
      within(log).getByText('Your request is with the support team.').closest('li'),
    ).toHaveAttribute('data-event', 'case_opened');
    expect(
      within(log).getByText('This conversation was moved from email.').closest('li'),
    ).toHaveAttribute('data-author', 'system');
  });

  it.each([
    ['access_link', 'Sent from an email link'],
    ['signed_out', 'Sent while signed out'],
  ] as const)('never tells the owner they said what came by %s', (via, label) => {
    const [first] = MESSAGES;
    renderConversation(
      thread({ messages: [{ ...first, payload: { via } } as SupportMessageView] }),
    );
    const words = screen.getByText('I was charged twice').closest('li');
    expect(words).toHaveTextContent(label);
    expect(words).not.toHaveTextContent('You said');
  });

  it('shows the case status the server gave and who has the conversation, with no person request while one does', () => {
    renderConversation(thread());
    expect(screen.getByText('In progress')).toBeVisible();
    expect(screen.getByText('Maya from the support team is handling it.')).toBeVisible();
    expect(screen.queryByText(/has this conversation/u)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Talk to a person' })).not.toBeInTheDocument();
  });

  describe('after "No" on a case support resolved', () => {
    const resolved = () =>
      conversation({
        case: {
          ...conversation().case!,
          status: 'resolved',
          customerStatus: 'resolved',
          statusLabel: 'Resolved',
          resolvedAt: BASE.createdAt,
        },
      });
    const line = 'Tell us what is still wrong and your case opens again.';
    const view = (value: SupportThread) => (
      <MessengerConversation
        thread={value}
        signedIn
        pendingFirstMessage={null}
        onFirstMessageTaken={vi.fn()}
        withStepUp={null}
      />
    );

    it('says what to do next, ready to type, until the customer has written', async () => {
      window.sessionStorage.clear();
      const { rerender } = render(view(thread({ conversation: resolved() })));
      await userEvent.click(screen.getByRole('button', { name: 'No' }));
      expect(await screen.findByText(line)).toBeVisible();
      expect(screen.getByRole('textbox', { name: 'Message support' })).toHaveFocus();

      const wrote: SupportMessageView[] = [
        ...MESSAGES,
        { ...MESSAGES[0], seq: 7, body: 'It still fails' } as SupportMessageView,
        { ...MESSAGES[2], seq: 8, eventType: 'case_status_changed' } as SupportMessageView,
      ];
      rerender(view(thread({ messages: wrote })));
      expect(screen.queryByText(line)).not.toBeInTheDocument();
    });
  });

  it('keeps a person one control away while the assistant answers', () => {
    renderConversation(thread({ conversation: conversation({ handler: 'ai', case: null }) }));
    expect(screen.getByRole('button', { name: 'Talk to a person' })).toBeVisible();
  });

  it('marks a send as not delivered, with retry and delete, until the server stores it', async () => {
    const retry = vi.fn();
    const discard = vi.fn();
    renderConversation(
      thread({
        retry,
        discard,
        outgoing: [
          { clientMessageId: 'pending-1', body: 'Still there?', status: 'sending', failure: null },
          {
            clientMessageId: 'failed-1',
            body: 'Hello?',
            status: 'failed',
            failure: { kind: 'offline' },
          },
        ],
      }),
    );
    expect(screen.getByText('Still there?').closest('li')).toHaveTextContent('Sending');
    const failed = screen.getByText('Hello?').closest('li') as HTMLElement;
    expect(failed).toHaveTextContent('You appear to be offline');
    const user = userEvent.setup();
    await user.click(within(failed).getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalledWith('failed-1');
    await user.click(within(failed).getByRole('button', { name: 'Delete' }));
    expect(discard).toHaveBeenCalledWith('failed-1');
  });

  it('keeps words that were not sent in sight when the conversation is gone, and promises no answer', () => {
    renderConversation(
      thread({
        conversation: null,
        messages: [],
        load: 'missing',
        outgoing: [
          {
            clientMessageId: 'failed-1',
            body: 'Hello?',
            status: 'failed',
            failure: { kind: 'not_found' },
          },
        ],
      }),
    );
    const failed = screen.getByText('Hello?').closest('li') as HTMLElement;
    expect(within(failed).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.queryByText(/answers right away/u)).not.toBeInTheDocument();
  });

  it('shows the writing state only while the server says the assistant is answering', () => {
    const { rerender } = renderConversation(
      thread({ assistantPending: true, conversation: conversation({ handler: 'ai', case: null }) }),
    );
    expect(screen.getByRole('status', { name: 'The assistant is writing' })).toBeInTheDocument();
    rerender(
      <MessengerConversation
        thread={thread({ conversation: conversation({ handler: 'ai', case: null }) })}
        signedIn
        pendingFirstMessage={null}
        onFirstMessageTaken={vi.fn()}
        withStepUp={null}
      />,
    );
    expect(
      screen.queryByRole('status', { name: 'The assistant is writing' }),
    ).not.toBeInTheDocument();
  });

  it('on a rate limit says when to try again and offers email to reach a person', () => {
    renderConversation(
      thread({
        conversation: null,
        messages: [],
        outgoing: [
          {
            clientMessageId: 'limited-1',
            body: 'Help please',
            status: 'failed',
            failure: { kind: 'rate_limited', retryAfterMs: 30_000 },
          },
        ],
      }),
    );
    const failed = screen.getByText('Help please').closest('li') as HTMLElement;
    expect(failed).toHaveTextContent('Try again in 30 seconds');
    expect(within(failed).getByRole('link', { name: /email /i })).toHaveAttribute(
      'href',
      expect.stringMatching(/^mailto:/u),
    );
  });

  describe('who has the conversation, from server state only', () => {
    const base = conversation().case;
    if (!base) throw new Error('fixture needs a case');
    const unassigned = { ...base, assigned: false, assigneeDisplayName: null };
    const specialist = MESSAGES.filter((message) => message.author === 'agent');
    const noSpecialist = MESSAGES.filter((message) => message.author !== 'agent');

    it('waits for a person while the case is unassigned', () => {
      expect(whoHasIt('human_requested', unassigned, noSpecialist)).toBe(
        'Waiting for a person from the support team',
      );
      expect(whoHasIt('human_requested', null, [])).toBe(
        'Waiting for a person from the support team',
      );
    });

    it('names the assigned specialist before they have written', () => {
      expect(whoHasIt('human_requested', base, noSpecialist)).toBe(
        'Maya from the support team has your case',
      );
      expect(
        whoHasIt('human_requested', { ...base, assigneeDisplayName: null }, noSpecialist),
      ).toBe(base.statusLabel);
    });

    it('says a person has the conversation once one handles it and has written', () => {
      expect(whoHasIt('human', base, specialist)).toBe('Maya, Support team, has this conversation');
      expect(whoHasIt('human', unassigned, specialist)).toBe(
        'A person from the support team has this conversation',
      );
    });

    it('shows the waiting line once, in the banner, for an unassigned request', () => {
      renderConversation(
        thread({
          conversation: conversation({ handler: 'human_requested', case: unassigned }),
          messages: noSpecialist,
        }),
      );
      expect(screen.getAllByText(/Waiting for a person from the support team/u)).toHaveLength(1);
      expect(screen.queryByText(/has this conversation/u)).not.toBeInTheDocument();
    });
  });

  describe('the case banner says who is answering, for every status and handler', () => {
    const base = conversation().case;
    if (!base) throw new Error('fixture needs a case');
    const statuses = [
      'submitted',
      'assigned',
      'in_progress',
      'waiting_for_you',
      'resolved',
      'closed',
    ] as const;
    const handlers = ['ai', 'human_requested', 'human'] as const;
    const cases = statuses.flatMap((customerStatus) =>
      handlers.flatMap((handler) =>
        [true, false].map((assigned) => ({ customerStatus, handler, assigned })),
      ),
    );

    it.each(cases)('$customerStatus, handler $handler, assigned $assigned', (combination) => {
      const view = {
        ...base,
        customerStatus: combination.customerStatus,
        assigned: combination.assigned,
        assigneeDisplayName: combination.assigned ? 'Maya' : null,
        statusDetail: `server detail for ${combination.customerStatus}`,
      };
      const line = caseDetailFor(combination.handler, view);
      if (combination.customerStatus === 'resolved' || combination.customerStatus === 'closed') {
        expect(line).toBe(view.statusDetail);
        return;
      }
      if (combination.handler === 'ai') {
        expect(line).toBe(
          'The support assistant is answering. You can ask for a person at any time.',
        );
        expect(line).not.toMatch(/specialist is working|Maya/u);
        return;
      }
      expect(line).not.toMatch(/assistant/u);
      if (!combination.assigned) {
        expect(line).not.toMatch(/Maya/u);
        expect(line).toBe(
          combination.customerStatus === 'waiting_for_you'
            ? view.statusDetail
            : combination.handler === 'human'
              ? 'A person from the support team is handling it.'
              : 'Waiting for a person from the support team.',
        );
      } else {
        expect(line).toContain('Maya from the support team');
      }
    });

    it('asks for the reply it waits for, when no specialist has the case any more', () => {
      const waiting = 'The support team needs something from you.';
      renderConversation(
        thread({
          conversation: conversation({
            handler: 'human_requested',
            case: {
              ...base,
              customerStatus: 'waiting_for_you',
              statusLabel: 'Waiting for your reply',
              statusDetail: waiting,
              assigned: false,
              assigneeDisplayName: null,
            },
          }),
        }),
      );
      expect(screen.getByText(waiting)).toBeVisible();
      expect(screen.queryByText(/Waiting for a person/u)).not.toBeInTheDocument();
      expect(screen.getByPlaceholderText('Reply to the support team')).toBeInTheDocument();
    });

    it('renders that line in the banner above the thread', () => {
      renderConversation(
        thread({
          conversation: conversation({
            handler: 'ai',
            case: { ...base, customerStatus: 'in_progress', statusLabel: 'In progress' },
          }),
        }),
      );
      expect(screen.getByText('In progress')).toBeVisible();
      expect(
        screen.getByText(
          'The support assistant is answering. You can ask for a person at any time.',
        ),
      ).toBeVisible();
      expect(screen.queryByText('A specialist is working on it.')).not.toBeInTheDocument();
    });
  });
});
