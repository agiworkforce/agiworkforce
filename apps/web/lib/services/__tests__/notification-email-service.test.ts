import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TransactionalEmailInput } from '@/lib/support/handoff/resend-client';
import { escapeHtml } from '@/lib/html-escape';

const mocks = vi.hoisted(() => ({ send: vi.fn(), warn: vi.fn() }));
vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
type ResendClientModule = typeof import('@/lib/support/handoff/resend-client');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: mocks.warn },
}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendClientModule>()),
  sendTransactionalEmail: mocks.send,
}));

import {
  sendAccountSecurityEnabledEmail,
  sendScheduleCompletionEmail,
  sendSpendAlertEmail,
} from '../notification-email-service';

const input = {
  to: 'owner@example.test',
  undoUrl: 'https://example.test/login/not-me#fixture-only&<link>',
  undoExpiresAt: 'fixture expiry <UTC>',
  idempotencyKey: 'enrollment-email-fixture',
};
const summary =
  'Advanced Account Security was turned on for your AGI account. Every sign-in now needs one of the passkeys or security keys that were added, and your other devices were signed out.';
const undo = `If this was not you, use the link below to turn off Advanced Account Security without a passkey. This permanently removes its recovery keys and the saved passkey and security-key registrations that existed when it was turned on. Session sign-out and password protection are attempted, but account recovery may need further attention. Review your sign-in methods and active sessions afterwards. The link works until ${input.undoExpiresAt}.`;
const ignore = 'If it was you, you can ignore this email.';

// Preserving the unrelated enrollment summary is not evidence for its sign-out claim.
describe('enabled email undo-specific presentation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('RESEND_API_KEY', 'fixture-not-a-real-api-key');
    vi.stubEnv('AGI_NOTIFICATIONS_FROM_EMAIL', 'security@example.test');
    mocks.send.mockResolvedValue({ delivered: true, providerMessageId: 'message-fixture' });
  });

  afterEach(() => vi.unstubAllEnvs());

  it('bounds undo claims while preserving recipient, transport, link and other content', async () => {
    await expect(sendAccountSecurityEnabledEmail(input)).resolves.toEqual({
      delivered: true,
      providerMessageId: 'message-fixture',
    });

    expect(mocks.send).toHaveBeenCalledTimes(1);
    const message = mocks.send.mock.calls[0]![0] as TransactionalEmailInput;
    expect(message).toEqual({
      from: 'security@example.test',
      to: input.to,
      subject: 'Was this you? Advanced Account Security was turned on',
      text: [summary, '', undo, input.undoUrl, '', ignore].join('\n'),
      html: [
        `<p>${escapeHtml(summary)}</p>`,
        `<p>${escapeHtml(undo)}</p>`,
        `<p><a href="${escapeHtml(input.undoUrl)}">This was not me: turn it off</a></p>`,
        `<p style="color:#666;font-size:12px">${escapeHtml(ignore)}</p>`,
      ].join(''),
      idempotencyKey: input.idempotencyKey,
    });
    expect(undo).not.toMatch(/signs everyone out|resets your password|choose a new password/i);
    expect(message.html).toContain('fixture-only&amp;&lt;link&gt;');
    expect(message.html).toContain('fixture expiry &lt;UTC&gt;');
  });

  it('keeps the not-configured transport guard', async () => {
    vi.stubEnv('RESEND_API_KEY', '');

    await expect(sendAccountSecurityEnabledEmail(input)).resolves.toMatchObject({
      delivered: false,
      reason: 'not_configured',
    });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('returns the existing transport failure and warning without retrying', async () => {
    const failure = { delivered: false, reason: 'rejected', detail: 'fixture rejection' };
    mocks.send.mockResolvedValue(failure);

    await expect(sendAccountSecurityEnabledEmail(input)).resolves.toEqual(failure);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.warn).toHaveBeenCalledWith(
      { reason: 'rejected' },
      '[notifications] account security undo email failed',
    );
  });
});

// WEB-SCHEDULE-CANCELLATION-NOTIFICATION-01
describe('scheduled task email for a pause or a skip', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('RESEND_API_KEY', 'fixture-not-a-real-api-key');
    vi.stubEnv('AGI_NOTIFICATIONS_FROM_EMAIL', 'notify@example.test');
    mocks.send.mockResolvedValue({ delivered: true, providerMessageId: 'message-fixture' });
  });

  afterEach(() => vi.unstubAllEnvs());

  it('names the pause and how to undo it', async () => {
    await sendScheduleCompletionEmail({
      to: 'owner@example.test',
      taskName: 'Daily brief',
      status: 'paused',
      reason: 'credit_cap_reached',
    });

    const sent = mocks.send.mock.calls[0]![0] as TransactionalEmailInput;
    expect(sent.subject).toBe('Scheduled task paused: Daily brief');
    expect(sent.text).toContain('used its credit cap and is paused. Raise the cap');
  });

  it.each([true, false])(
    'says whether new events still start runs while an approval waits (triggers on: %s)',
    async (startsOnEvents) => {
      await sendScheduleCompletionEmail({
        to: 'owner@example.test',
        taskName: 'Daily brief',
        status: 'awaiting_approval',
        approvalSummary: 'send a message',
        startsOnEvents,
      });

      const sent = mocks.send.mock.calls[0]![0] as TransactionalEmailInput;
      expect(sent.text).toContain('approve or deny its next step: send a message.');
      expect(sent.text.includes('New events still start runs')).toBe(startsOnEvents);
      expect(sent.text.includes('is paused')).toBe(!startsOnEvents);
    },
  );

  it.each([
    ['failed', "didn't finish"],
    ['timeout', 'ran out of time'],
  ] as const)('tells the owner of a %s run what to do next', async (status, what) => {
    await sendScheduleCompletionEmail({
      to: 'owner@example.test',
      taskName: 'Daily brief',
      status,
      scheduleUrl: 'https://app.example.test/open/schedule/task-1',
    });

    const sent = mocks.send.mock.calls[0]![0] as TransactionalEmailInput;
    expect(sent.text).toContain(`${what}. Open it to see why and run it again.`);
    expect(sent.text).toContain('Open the task: https://app.example.test/open/schedule/task-1');
    expect(sent.html).toContain('>Open the task</a>');
  });

  it('names a skipped run and why', async () => {
    await sendScheduleCompletionEmail({
      to: 'owner@example.test',
      taskName: 'Daily brief',
      status: 'skipped',
      reason: 'managed_compute_access_denied',
    });

    const sent = mocks.send.mock.calls[0]![0] as TransactionalEmailInput;
    expect(sent.subject).toBe('Scheduled task skipped: Daily brief');
    expect(sent.text).toContain('did not run. Your account cannot run scheduled tasks right now.');
  });
});

describe('the workspace spend e-mail', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('RESEND_API_KEY', 'resend-key-fixture');
    vi.stubEnv('AGI_NOTIFICATIONS_FROM_EMAIL', 'notify@example.test');
    mocks.send.mockResolvedValue({ delivered: true, providerMessageId: 'message-fixture' });
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['threshold', 'block', 'will be refused when the limit is reached'],
    ['cap', 'block', 'are now refused until an owner or admin raises the limit'],
    ['threshold', 'notify', 'This limit only sends notices'],
    ['cap', 'notify', 'This limit only sends notices'],
  ] as const)('says what a %s on a %s limit does', async (kind, enforcement, sentence) => {
    await sendSpendAlertEmail({
      to: 'owner@example.test',
      workspaceName: 'Northwind',
      kind,
      enforcement,
      spent: '17,000 credits',
      cap: '20,000 credits',
      thresholdPct: 80,
      idempotencyKey: 'spend-fixture',
    });

    const sent = mocks.send.mock.calls[0]![0] as TransactionalEmailInput;
    expect(sent.text).toContain(sentence);
    expect(sent.html).toContain(sentence);
    // The policy cap can still refuse requests, so this e-mail speaks for its own limit only.
    expect(sent.text).not.toContain('nothing is refused');
  });
});
