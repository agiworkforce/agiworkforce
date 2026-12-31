import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const db = vi.hoisted(() => ({ query: vi.fn(async (): Promise<unknown[]> => []) }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  getNeonDb: () => db,
}));
vi.mock('@/lib/support/handoff/escalation-email', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  sendCustomerTicketEmail: vi.fn(async () => ({ delivered: true })),
}));

const service = vi.hoisted(() => ({
  findLatestTicket: vi.fn(),
  fileTicket: vi.fn(),
  readTicket: vi.fn(),
  replyToTicket: vi.fn(),
}));
vi.mock('../service', () => service);

import { APPEAL_TICKET_SUBJECT } from '@agiworkforce/cloud-contracts/support';
import { sendCustomerTicketEmail } from '@/lib/support/handoff/escalation-email';
import { SIGNED_OUT_APPEAL_NOTICE } from '../case-words';
import { readLatestAppeal, submitAccountAppeal, submitSignedOutAppeal } from '../appeals';

const APPEAL = { id: 'appeal-1', subject: APPEAL_TICKET_SUBJECT, status: 'resolved' };

describe('readLatestAppeal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('finds the appeal by its own subject rather than inside a window of recent tickets', async () => {
    service.findLatestTicket.mockResolvedValue(APPEAL);
    service.readTicket.mockResolvedValue({ ticket: APPEAL, replies: [] });

    await expect(readLatestAppeal('user_1')).resolves.toEqual({ ticket: APPEAL, replies: [] });
    expect(service.findLatestTicket).toHaveBeenCalledWith('user_1', APPEAL_TICKET_SUBJECT);
    expect(service.readTicket).toHaveBeenCalledWith('appeal-1', 'user_1');
  });

  it('says there is no appeal when the account never raised one', async () => {
    service.findLatestTicket.mockResolvedValue(null);

    await expect(readLatestAppeal('user_1')).resolves.toBeNull();
    expect(service.readTicket).not.toHaveBeenCalled();
  });
});

const SUSPENDED = { id: 'user_1', email: 'owner@example.com', account_status: 'suspended' };
const OPEN_APPEAL = { id: 'appeal-1', subject: APPEAL_TICKET_SUBJECT, status: 'open' };
const MESSAGE = 'Please review my suspension.';

function storedMessage(): string {
  const reply = service.replyToTicket.mock.calls[0]?.[0] as { message: string } | undefined;
  const opened = service.fileTicket.mock.calls[0]?.[0] as { message: string } | undefined;
  return (reply ?? opened)?.message ?? '';
}

describe('appeal authorship', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.query.mockResolvedValue([SUSPENDED]);
    service.readTicket.mockImplementation(async (id: string) => ({
      ticket: { ...OPEN_APPEAL, id, updatedAt: '2026-12-05T10:00:00.000Z' },
      replies: [],
    }));
    service.replyToTicket.mockImplementation(async ({ ticketId }: { ticketId: string }) => ({
      ticket: { ...OPEN_APPEAL, id: ticketId, updatedAt: '2026-12-05T10:00:00.000Z' },
      replies: [],
    }));
    service.fileTicket.mockResolvedValue({ ...OPEN_APPEAL, id: 'appeal-new' });
  });

  it('marks a signed-out reply to an open appeal as unverified before the sender text', async () => {
    service.findLatestTicket.mockResolvedValue(OPEN_APPEAL);

    await submitSignedOutAppeal({ email: 'owner@example.com', message: MESSAGE });

    expect(service.replyToTicket).toHaveBeenCalledTimes(1);
    expect(storedMessage().split('\n')[0]).toBe(SIGNED_OUT_APPEAL_NOTICE);
    expect(storedMessage().endsWith(MESSAGE)).toBe(true);
    expect(service.replyToTicket.mock.calls[0]?.[0]).toMatchObject({ via: 'signed_out' });
  });

  it('marks a signed-out appeal that opens a new ticket as unverified', async () => {
    service.findLatestTicket.mockResolvedValue(null);

    await submitSignedOutAppeal({ email: 'owner@example.com', message: MESSAGE });

    expect(service.fileTicket).toHaveBeenCalledTimes(1);
    expect(service.fileTicket.mock.calls[0]?.[0]).toMatchObject({ via: 'signed_out' });
    expect(storedMessage().split('\n')[0]).toBe(SIGNED_OUT_APPEAL_NOTICE);
  });

  it('stores the appeal without emailing the receipt, which the caller sends after answering', async () => {
    service.findLatestTicket.mockResolvedValue(null);

    const filed = await submitSignedOutAppeal({ email: 'owner@example.com', message: MESSAGE });
    expect(filed).toMatchObject({ userId: 'user_1', ticketId: 'appeal-new' });
    expect(sendCustomerTicketEmail).not.toHaveBeenCalled();

    await filed?.sendReceipt();
    expect(sendCustomerTicketEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'owner@example.com', ticketId: 'appeal-new' }),
    );
    // The owner of the address may not be who wrote it.
    const [receipt] = vi.mocked(sendCustomerTicketEmail).mock.calls[0] as [{ body: string }];
    expect(receipt.body).not.toMatch(/your appeal/i);
    expect(receipt.body).toMatch(
      /We received an appeal for this account from someone who wasn['’]t signed in\. A person will review it and reply here\./,
    );
  });

  it('stores a signed-in appeal as the owner wrote it, with no unverified line', async () => {
    service.findLatestTicket.mockResolvedValue(OPEN_APPEAL);

    await submitAccountAppeal('user_1', MESSAGE);

    expect(storedMessage()).toBe(MESSAGE);
    expect(service.replyToTicket.mock.calls[0]?.[0]).toMatchObject({ via: null });
  });
});

type ImportedModule2 = typeof import('@/lib/logger');
type ImportedModule1 = typeof import('@/lib/server/neon-db');
type ImportedModule0 = typeof import('@/lib/support/handoff/escalation-email');
