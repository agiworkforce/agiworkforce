import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

type ResendClientModule = typeof import('../resend-client');

const sendSupportEmail = vi.hoisted(() => vi.fn());

vi.mock('../resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendClientModule>()),
  sendSupportEmail,
}));

import {
  buildBugReportEmail,
  buildEscalationEmail,
  notifyTeamOfBugReport,
  type BugReportEmailInput,
} from '../escalation-email';
import type { HandoffSessionRow } from '../store';

function row(overrides: Partial<HandoffSessionRow> = {}): HandoffSessionRow {
  return {
    id: 'session-1',
    reference_id: 'AGI-20260805-ABCDEFGH',
    owner_user_id: 'user_1',
    owner_session_key: 'user_1',
    surface: 'web-app',
    reason: 'hard_abstain',
    status: 'emailed',
    contact_email: 'customer@example.com',
    summary: 'Invoice doubled; agent hard-abstained on billing.',
    priority: 'normal',
    support_tier: null,
    diagnostics: null,
    transcript: [
      { role: 'user', content: 'Why did my invoice double?', at: '2026-08-05T10:00:00.000Z' },
      {
        role: 'assistant',
        content: 'I will not guess about billing.',
        at: '2026-08-05T10:00:02.000Z',
      },
    ],
    attempted_actions: [
      {
        action: 'open_billing_portal',
        outcome: 'refused',
        detail: 'hard-abstain',
        at: '2026-08-05T10:00:03.000Z',
      },
    ],
    citations: [{ title: 'Refund policy', url: 'https://agiworkforce.com/refund-policy' }],
    account_context: {
      signedIn: true,
      userId: 'user_1',
      planTier: 'pro',
      subscriptionStatus: 'active',
      currentPeriodEnd: '2026-09-01T00:00:00.000Z',
      usagePercentage: 42,
      usageResetAt: '2026-09-01T00:00:00.000Z',
      hasUsageRemaining: true,
    },
    page_path: '/settings/billing',
    locale: 'en-GB',
    agent_user_id: null,
    wait_expires_at: null,
    connected_at: null,
    last_activity_at: '2026-08-05T10:00:04.000Z',
    closed_at: null,
    email_sent_at: null,
    email_provider_message_id: null,
    email_error: null,
    created_at: '2026-08-05T10:00:05.000Z',
    ...overrides,
  };
}

describe('buildEscalationEmail', () => {
  it('puts the reference, reason and plan in the subject so a mailbox is triageable', () => {
    const email = buildEscalationEmail(row());
    expect(email.subject).toBe('[AGI Support] AGI-20260805-ABCDEFGH · hard_abstain · pro');
  });

  it('orders the body so a human can act from the top', () => {
    const { text } = buildEscalationEmail(row());
    const order = [
      'Reference: AGI-20260805-ABCDEFGH',
      'SUMMARY',
      'WHAT THE AGENT ALREADY TRIED',
      'SOURCES THE AGENT CITED',
      'ACCOUNT CONTEXT',
      'TRANSCRIPT',
    ].map((heading) => text.indexOf(heading));

    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('sets Reply-To to the user, so replying actually reaches them', () => {
    expect(buildEscalationEmail(row()).replyTo).toBe('customer@example.com');
  });

  it('says explicitly when the agent tried nothing, instead of leaving a blank a human must interpret', () => {
    const { text } = buildEscalationEmail(row({ attempted_actions: [], citations: [] }));
    expect(text).toContain('(nothing, the agent did not attempt any account action)');
    expect(text).toContain('(none, the agent had nothing to cite)');
  });

  it('reports an unknown fact as unknown rather than as zero', () => {
    const { text } = buildEscalationEmail(
      row({
        account_context: {
          signedIn: true,
          userId: 'user_1',
          planTier: null,
          subscriptionStatus: null,
          currentPeriodEnd: null,
          usagePercentage: null,
          usageResetAt: null,
          hasUsageRemaining: null,
          degraded: 'usage lookup unavailable',
        },
      }),
    );
    expect(text).toContain('Usage: unknown');
    expect(text).not.toContain('Usage: 0%');
    expect(text).toContain('NOTE: usage lookup unavailable');
  });

  it('announces dropped turns instead of silently truncating the record', () => {
    const { text } = buildEscalationEmail(row(), { droppedTurns: 12 });
    expect(text).toContain('[12 earlier turns omitted to fit the size cap]');
  });

  it('explains a timed-out live request so the human knows why it arrived by email', () => {
    const { text } = buildEscalationEmail(row(), { timedOut: true });
    expect(text).toContain('Nobody picked it up before the wait deadline');
  });

  it('escapes user content in the HTML part so a pasted tag cannot execute in a mail client', () => {
    const { html, text } = buildEscalationEmail(
      row({
        transcript: [
          { role: 'user', content: '<script>alert(1)</script>', at: '2026-08-05T10:00:00.000Z' },
        ],
      }),
    );
    expect(text).toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

function bugReport(overrides: Partial<BugReportEmailInput> = {}): BugReportEmailInput {
  return {
    userId: 'user_1',
    source: 'web',
    subject: 'Something is broken · Web chat',
    message: 'The answer stopped. My key is sk-live-abcdefghijklmnopqrstuvwxyz0123.',
    appVersion: '1.2.3',
    serverRelease: 'abc1234',
    pagePath: '/chat/conversation-7',
    conversationId: 'conversation-7',
    screenshotAttached: true,
    diagnostics: {
      collectedAt: '2026-12-04T10:00:00.000Z',
      surface: 'web',
      appVersion: null,
      releaseSha: 'abc1234',
      deployEnv: 'production',
      platform: 'Mozilla/5.0',
      locale: 'en-US',
      timeZone: 'UTC',
      viewport: { width: 1440, height: 900 },
      online: true,
      pagePath: '/chat/conversation-7',
      conversationId: 'conversation-7',
      recentEvents: [
        { at: '2026-12-04T09:59:00.000Z', kind: 'request_failed', message: 'POST /api/chat 502' },
      ],
    },
    ...overrides,
  };
}

describe('buildBugReportEmail', () => {
  it('names the source and subject in the mail subject so the inbox is triageable', () => {
    expect(buildBugReportEmail(bugReport()).subject).toBe(
      '[AGI Support] Bug report · web · Something is broken · Web chat',
    );
  });

  it('carries what triage needs and links the feedback inbox', () => {
    const { text, html } = buildBugReportEmail(bugReport());

    expect(text).toContain('Account: user_1');
    expect(text).toContain('App version: 1.2.3');
    expect(text).toContain('Server release: abc1234');
    expect(text).toContain('Conversation: conversation-7');
    expect(text).toContain('Screenshot: attached');
    expect(text).toContain('/admin#feedback');
    expect(text).toContain("DIAGNOSTICS (attached with the reporter's consent)");
    expect(text).toContain('server release: abc1234');
    expect(text).toContain('[request_failed] POST /api/chat 502');
    expect(html).toContain('/admin#feedback');
  });

  it('redacts a credential pasted into the message', () => {
    expect(buildBugReportEmail(bugReport()).text).not.toContain(
      'sk-live-abcdefghijklmnopqrstuvwxyz0123',
    );
  });

  it('says when the reporter attached no diagnostics instead of leaving a blank', () => {
    const { text } = buildBugReportEmail(bugReport({ diagnostics: null, pagePath: null }));

    expect(text).toContain('DIAGNOSTICS: not attached');
    expect(text).toContain('Page: not given');
  });

  it('escapes the message in the HTML part', () => {
    const { html } = buildBugReportEmail(bugReport({ message: '<img src=x onerror=alert(1)>' }));

    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img');
  });
});

describe('notifyTeamOfBugReport', () => {
  it('reports a delivered mail', async () => {
    sendSupportEmail.mockResolvedValueOnce({ delivered: true, providerMessageId: 'm1' });

    await expect(notifyTeamOfBugReport(bugReport())).resolves.toBe(true);
    expect(sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: expect.stringContaining('Bug report') }),
    );
  });

  it('returns false rather than throwing when mail is not configured or fails', async () => {
    sendSupportEmail.mockResolvedValueOnce({
      delivered: false,
      reason: 'not_configured',
      detail: 'no key',
    });
    await expect(notifyTeamOfBugReport(bugReport())).resolves.toBe(false);

    sendSupportEmail.mockRejectedValueOnce(new Error('network'));
    await expect(notifyTeamOfBugReport(bugReport())).resolves.toBe(false);
  });
});
