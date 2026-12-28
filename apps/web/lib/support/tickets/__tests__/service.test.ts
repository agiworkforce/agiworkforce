import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibLogger = typeof import('@/lib/logger');
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleLibServerIncidentDispatch = typeof import('@/lib/server/incident/dispatch');
type ModuleIntake = typeof import('../intake');
type ModuleStore = typeof import('../store');
type ModuleCaseService = typeof import('@/lib/support/tickets/case-service');
type ModuleConversation = typeof import('@/lib/support/conversation');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibLogger>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  tx: { query: vi.fn() },
  openCaseFromIntake: vi.fn(),
  getTicketForUser: vi.fn(),
  listConversationMessages: vi.fn(),
  appendCustomerMessage: vi.fn(),
  lockConversation: vi.fn(),
  findRepeatedCustomerSend: vi.fn(async (): Promise<string | null> => null),
  onCustomerMessage: vi.fn(),
  closeCaseForCustomer: vi.fn(),
  alertStaffOfCase: vi.fn(async () => true),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({ transaction: async (fn: (tx: unknown) => unknown) => fn(mocks.tx) }),
}));
vi.mock('@/lib/server/incident/dispatch', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerIncidentDispatch>()),
  notifyIncident: vi.fn(),
}));
vi.mock('../staff-alert', () => ({
  alertStaffOfCase: mocks.alertStaffOfCase,
}));
vi.mock('../intake', async (importOriginal) => ({
  ...(await importOriginal<ModuleIntake>()),
  openCaseFromIntake: mocks.openCaseFromIntake,
}));
vi.mock('../case-service', async (importOriginal) => ({
  ...(await importOriginal<ModuleCaseService>()),
  onCustomerMessage: mocks.onCustomerMessage,
  closeCaseForCustomer: mocks.closeCaseForCustomer,
}));
vi.mock('@/lib/support/conversation', async (importOriginal) => ({
  ...(await importOriginal<ModuleConversation>()),
  appendCustomerMessage: mocks.appendCustomerMessage,
  listConversationMessages: mocks.listConversationMessages,
  lockConversation: mocks.lockConversation,
  findRepeatedCustomerSend: mocks.findRepeatedCustomerSend,
}));
vi.mock('../store', async (importOriginal) => ({
  ...(await importOriginal<ModuleStore>()),
  getTicketForUser: mocks.getTicketForUser,
  findLatestTicketBySubject: vi.fn(),
  getTicketForStaff: vi.fn(),
  insertEscalation: vi.fn(),
  listEscalationsForTicket: vi.fn(),
  listTicketsForUser: vi.fn(),
  startTicketForStaff: vi.fn(),
}));

import {
  MAX_TICKET_MESSAGE_CHARS,
  TicketNotFoundError,
  closeTicket,
  openTicket,
  readTicket,
  replyToTicket,
} from '../service';

const USER = 'user_customer';
const TICKET = {
  id: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55',
  subject: 'Export never arrives',
  message: 'No email came.',
  status: 'in_progress',
  priority: 'normal',
  supportTier: null,
  handoffSessionId: '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56',
  diagnostics: null,
  createdAt: '2026-12-13T09:00:00.000Z',
  updatedAt: '2026-12-13T09:05:00.000Z',
  resolvedAt: null,
};

function message(
  seq: number,
  author: string,
  body: string,
  kind = 'message',
  payload: Record<string, unknown> = {},
) {
  return {
    payload,
    seq,
    author,
    body,
    kind,
    createdAt: `2026-12-13T09:0${seq}:00.000Z`,
    authorUserId: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getTicketForUser.mockResolvedValue(TICKET);
  mocks.openCaseFromIntake.mockResolvedValue({
    ticketId: TICKET.id,
    conversationId: TICKET.handoffSessionId,
    reference: 'AGI-1',
    created: true,
    commitment: null,
  });
});

describe('openTicket', () => {
  it('opens the case on a conversation the account owns, redacting and bounding the text', async () => {
    const opened = await openTicket({
      userId: USER,
      name: 'Casey',
      email: 'casey@example.com',
      subject: 'Billing discrepancy',
      message: `My key is sk-live-${'a'.repeat(40)} ${'x'.repeat(MAX_TICKET_MESSAGE_CHARS)}`,
    });
    const [, intake] = mocks.openCaseFromIntake.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(intake).toMatchObject({
      owner: { ownerSessionKey: USER, ownerUserId: USER },
      contactEmail: 'casey@example.com',
      title: 'Billing discrepancy',
      escalationReason: 'form',
      category: 'other',
    });
    expect(String(intake['message'])).not.toContain('sk-live-');
    expect(String(intake['message']).length).toBeLessThanOrEqual(MAX_TICKET_MESSAGE_CHARS + 20);
    expect(opened).toEqual({ ticket: TICKET, staffNotified: true });
    expect(mocks.alertStaffOfCase).toHaveBeenCalledWith(expect.anything(), TICKET.id);
  });

  it('does not say the team was notified when the alert did not go out', async () => {
    mocks.alertStaffOfCase.mockResolvedValueOnce(false);
    const opened = await openTicket({
      userId: USER,
      name: 'Casey',
      email: 'casey@example.com',
      subject: 'Billing discrepancy',
      message: 'The export is empty.',
    });
    expect(opened).toEqual({ ticket: TICKET, staffNotified: false });
  });

  it('uses one idempotency key for the same subject and text, so a double submit is one case', async () => {
    const input = { userId: USER, name: 'C', email: 'c@example.com', subject: 'S', message: 'M' };
    await openTicket(input);
    await openTicket(input);
    const keys = mocks.openCaseFromIntake.mock.calls.map(
      ([, intake]) => (intake as { idempotencyKey: string }).idempotencyKey,
    );
    expect(keys[0]).toBe(keys[1]);
  });
});

describe('readTicket', () => {
  it('refuses a case that is not the caller’s own, the same way as one that does not exist', async () => {
    mocks.getTicketForUser.mockResolvedValue(null);
    await expect(readTicket(TICKET.id, 'user_other')).rejects.toBeInstanceOf(TicketNotFoundError);
    expect(mocks.listConversationMessages).not.toHaveBeenCalled();
  });

  it('returns what followed the opening message: specialist replies and the customer’s answers', async () => {
    mocks.listConversationMessages.mockResolvedValue([
      message(1, 'user', 'No email came.'),
      message(2, 'system', 'Case opened', 'event'),
      message(3, 'agent', 'Re-queued it.'),
      message(4, 'ai', 'An assistant answer'),
      message(5, 'user', 'Got it, thanks.'),
    ]);
    const thread = await readTicket(TICKET.id, USER);
    expect(thread.replies.map((reply) => [reply.message, reply.isStaff])).toEqual([
      ['Re-queued it.', true],
      ['Got it, thanks.', false],
    ]);
  });
});

describe('readTicket and words nobody signed in wrote', () => {
  it('opens a reply from an email link with a line that says so, for apps that show it as yours', async () => {
    mocks.listConversationMessages.mockResolvedValue([
      message(1, 'user', 'Please lift the suspension.'),
      message(2, 'user', 'Change my address.', 'message', { via: 'access_link' }),
    ]);
    const { replies } = await readTicket(TICKET.id, USER);
    expect(replies.map((reply) => reply.message)).toEqual([
      '[Sent from an email link. The sender was not signed in to this account.]\n\nChange my address.',
    ]);
  });
});

describe('replyToTicket', () => {
  it('stores the reply in the conversation and lets the case service react to it', async () => {
    mocks.appendCustomerMessage.mockResolvedValue({
      message: { seq: 9 },
      replayed: false,
      reopened: false,
    });
    mocks.listConversationMessages.mockResolvedValue([]);
    await replyToTicket({ ticketId: TICKET.id, userId: USER, message: 'Still broken' });
    expect(mocks.appendCustomerMessage).toHaveBeenCalledWith(
      mocks.tx,
      expect.objectContaining({
        conversationId: TICKET.handoffSessionId,
        ownerSessionKey: USER,
        body: 'Still broken',
      }),
    );
    expect(mocks.onCustomerMessage).toHaveBeenCalledWith(
      mocks.tx,
      expect.objectContaining({
        conversationId: TICKET.handoffSessionId,
        messageSeq: 9,
        needsPerson: true,
      }),
    );
  });

  it('takes a reply on a closed case, which the case service reopens', async () => {
    mocks.getTicketForUser.mockResolvedValue({ ...TICKET, status: 'closed' });
    mocks.appendCustomerMessage.mockResolvedValue({
      message: { seq: 9 },
      replayed: false,
      reopened: true,
    });
    mocks.listConversationMessages.mockResolvedValue([]);
    await replyToTicket({ ticketId: TICKET.id, userId: USER, message: 'It broke again' });
    expect(mocks.onCustomerMessage).toHaveBeenCalledTimes(1);
  });

  it('does not run the case reaction twice for a retried reply', async () => {
    mocks.appendCustomerMessage.mockResolvedValue({
      message: { seq: 9 },
      replayed: true,
      reopened: false,
    });
    mocks.listConversationMessages.mockResolvedValue([]);
    await replyToTicket({ ticketId: TICKET.id, userId: USER, message: 'Still broken' });
    expect(mocks.onCustomerMessage).not.toHaveBeenCalled();
  });
});

describe('closeTicket', () => {
  it('locks the conversation first, then closes the case', async () => {
    await closeTicket(TICKET.id, USER);
    expect(mocks.lockConversation.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.closeCaseForCustomer.mock.invocationCallOrder[0] as number,
    );
    expect(mocks.closeCaseForCustomer).toHaveBeenCalledWith(mocks.tx, {
      conversationId: TICKET.handoffSessionId,
      outcome: 'no_longer_needed',
    });
  });
});
