import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleIntake = typeof import('@/lib/support/tickets/intake');

vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => {
  const handle = { query: vi.fn(), execute: vi.fn(), transaction: vi.fn() };
  return handle;
});
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => db, getStripeWebhookDb: vi.fn() }));
const intake = vi.hoisted(() => ({ openCaseFromIntakeIn: vi.fn() }));
vi.mock('@/lib/support/tickets/intake', async (importOriginal) => ({
  ...(await importOriginal<ModuleIntake>()),
  openCaseFromIntakeIn: intake.openCaseFromIntakeIn,
}));

import { openTicketFromFeedback, setFeedbackTriageStatus } from '../founder-feedback';

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

beforeEach(() => {
  vi.resetAllMocks();
  db.transaction.mockImplementation(async (run: (tx: typeof db) => unknown) => run(db));
});

describe('setFeedbackTriageStatus', () => {
  it('returns the status it replaced so the audit record can carry both', async () => {
    db.query
      .mockResolvedValueOnce([{ triage_status: 'new', support_ticket_id: null }])
      .mockResolvedValueOnce([{ triaged_at: '2026-11-30T10:00:00Z' }]);
    await expect(setFeedbackTriageStatus(ID, 'read', 'operator_1')).resolves.toEqual({
      feedbackId: ID,
      previous: 'new',
      status: 'read',
      triagedAt: '2026-11-30T10:00:00.000Z',
    });
    expect(db.query.mock.calls[1]?.[1]).toEqual([ID, 'read', 'operator_1']);
  });

  it('answers not found for an id that matches nothing', async () => {
    db.query.mockResolvedValue([]);
    await expect(setFeedbackTriageStatus(ID, 'read', 'operator_1')).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('refuses to set the status of a report that has a case', async () => {
    db.query.mockResolvedValue([{ triage_status: 'read', support_ticket_id: 'ticket_0' }]);
    await expect(setFeedbackTriageStatus(ID, 'new', 'operator_1')).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(db.query).toHaveBeenCalledTimes(1);
  });
});

describe('openTicketFromFeedback', () => {
  const diagnostics = {
    collectedAt: '2026-12-04T10:00:00.000Z',
    surface: 'desktop',
    appVersion: '1.2.3',
    releaseSha: 'abc1234',
    deployEnv: 'production',
    platform: 'macos',
    locale: 'en-US',
    timeZone: 'UTC',
    viewport: null,
    online: true,
    pagePath: '/chat',
    conversationId: null,
    recentEvents: [],
  };
  const row = {
    user_id: 'user_1',
    subject: null as string | null,
    message: 'The export button does nothing.\nSecond line.',
    metadata: { source: 'desktop', type: 'bug', diagnostics } as Record<string, unknown>,
    support_ticket_id: null as string | null,
    triage_status: 'new',
    email: 'a@example.com' as string | null,
  };

  it('opens a Feedback case with the report’s app and diagnostics, and links it in one transaction', async () => {
    db.query.mockResolvedValue([row]);
    intake.openCaseFromIntakeIn.mockResolvedValue({ ticketId: 'ticket_1' });

    const result = await openTicketFromFeedback(ID, 'operator_1');

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(intake.openCaseFromIntakeIn).toHaveBeenCalledWith(db, {
      owner: { ownerSessionKey: 'user_1', ownerUserId: 'user_1' },
      contactEmail: 'a@example.com',
      title: 'Feedback: The export button does nothing.',
      message: row.message,
      escalationReason: 'form',
      category: 'feedback',
      productSurface: 'desktop',
      diagnostics: expect.objectContaining({ releaseSha: 'abc1234', surface: 'desktop' }),
      idempotencyKey: `feedback:${ID}`,
    });
    expect(db.execute.mock.calls[0]?.[1]).toEqual([ID, 'ticket_1', 'operator_1']);
    expect(result).toMatchObject({ ticketId: 'ticket_1', created: true, targetUserId: 'user_1' });
  });

  it.each([
    ['the phone', 'bug'],
    ['the web', 'Something is broken · Web chat'],
  ])('titles a report from %s by what it says, not by its kind', async (_app, subject) => {
    db.query.mockResolvedValue([{ ...row, subject }]);
    intake.openCaseFromIntakeIn.mockResolvedValue({ ticketId: 'ticket_1' });
    await openTicketFromFeedback(ID, 'operator_1');
    expect(intake.openCaseFromIntakeIn.mock.calls[0]?.[1]).toMatchObject({
      title: 'Feedback: The export button does nothing.',
    });
  });

  it.each([
    ['an API key', 'My key ', `sk-live-${'a'.repeat(40)}`],
    ['an API key across the cut', `${'x'.repeat(95)} `, `sk-live-${'a'.repeat(40)}`],
    ['an AWS key', '', 'AKIAABCDEFGHIJ123456'],
    ['a GitHub token', '', `ghp_${'a1B2'.repeat(9)}`],
    ['a database address with a password', '', 'postgres://user:hunter2secret@db.example.com:5432'],
  ])('leaves %s out of the title and the text', async (_what, before, secret) => {
    db.query.mockResolvedValue([{ ...row, message: `${before}${secret} fails` }]);
    intake.openCaseFromIntakeIn.mockResolvedValue({ ticketId: 'ticket_1' });
    await openTicketFromFeedback(ID, 'operator_1');
    const { title, message } = intake.openCaseFromIntakeIn.mock.calls[0]?.[1] as {
      title: string;
      message: string;
    };
    expect(title).toContain(before.trim());
    for (const text of [title, message]) expect(text).not.toContain(secret.slice(0, 12));
  });

  it('returns the linked ticket instead of opening a second one', async () => {
    db.query.mockResolvedValue([{ ...row, support_ticket_id: 'ticket_0' }]);
    const result = await openTicketFromFeedback(ID, 'operator_1');
    expect(intake.openCaseFromIntakeIn).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ticketId: 'ticket_0', created: false });
  });

  it('refuses signed-out feedback, which has no account to answer', async () => {
    db.query.mockResolvedValue([{ ...row, user_id: null, email: null }]);
    await expect(openTicketFromFeedback(ID, 'operator_1')).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(intake.openCaseFromIntakeIn).not.toHaveBeenCalled();
  });
});
