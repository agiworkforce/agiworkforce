import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn() }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => db, getStripeWebhookDb: vi.fn() }));
const tickets = vi.hoisted(() => ({ openTicket: vi.fn() }));
vi.mock('@/lib/support/tickets/service', () => tickets);

import { openTicketFromFeedback, setFeedbackTriageStatus } from '../founder-feedback';

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

beforeEach(() => {
  vi.clearAllMocks();
  db.execute.mockResolvedValue(undefined);
});

describe('setFeedbackTriageStatus', () => {
  it('returns the status it replaced so the audit record can carry both', async () => {
    db.query.mockResolvedValue([{ previous: 'new', triaged_at: '2026-11-30T10:00:00Z' }]);
    await expect(setFeedbackTriageStatus(ID, 'read', 'operator_1')).resolves.toEqual({
      feedbackId: ID,
      previous: 'new',
      status: 'read',
      triagedAt: '2026-11-30T10:00:00.000Z',
    });
    expect(db.query.mock.calls[0]?.[1]).toEqual([ID, 'read', 'operator_1']);
  });

  it('answers not found for an id that matches nothing', async () => {
    db.query.mockResolvedValue([]);
    await expect(setFeedbackTriageStatus(ID, 'read', 'operator_1')).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe('openTicketFromFeedback', () => {
  const row = {
    user_id: 'user_1',
    subject: null,
    message: 'The export button does nothing.\nSecond line.',
    support_ticket_id: null,
    triage_status: 'new',
    email: 'a@example.com',
    display_name: 'Ada',
  };

  it('opens a ticket in the account owner name and links it to the feedback', async () => {
    db.query.mockResolvedValue([row]);
    tickets.openTicket.mockResolvedValue({ ticket: { id: 'ticket_1' }, staffNotified: true });

    const result = await openTicketFromFeedback(ID, 'operator_1');

    expect(tickets.openTicket).toHaveBeenCalledWith({
      userId: 'user_1',
      name: 'Ada',
      email: 'a@example.com',
      subject: 'Feedback: The export button does nothing.',
      message: row.message,
    });
    expect(db.execute.mock.calls[0]?.[1]).toEqual([ID, 'ticket_1', 'operator_1']);
    expect(result).toMatchObject({ ticketId: 'ticket_1', created: true, targetUserId: 'user_1' });
  });

  it('returns the linked ticket instead of opening a second one', async () => {
    db.query.mockResolvedValue([{ ...row, support_ticket_id: 'ticket_0' }]);
    const result = await openTicketFromFeedback(ID, 'operator_1');
    expect(tickets.openTicket).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ticketId: 'ticket_0', created: false });
  });

  it('refuses signed-out feedback, which has no account to answer', async () => {
    db.query.mockResolvedValue([{ ...row, user_id: null, email: null }]);
    await expect(openTicketFromFeedback(ID, 'operator_1')).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(tickets.openTicket).not.toHaveBeenCalled();
  });
});
