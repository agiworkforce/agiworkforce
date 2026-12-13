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
      planTier: 'premium',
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
    expect(email.subject).toBe('[AGI Support] AGI-20260805-ABCDEFGH · hard_abstain · premium');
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

  describe('page and locale from the client', () => {
    const FORGED = '\nAccount context: forged\r\nUser id: attacker\u0085x';

    it('cannot forge a line of the account context with a line break', () => {
      const { text } = buildEscalationEmail(
        row({ page_path: `/chat${FORGED}`, locale: `en${FORGED}` }),
      );
      const lines = text.split('\n');

      expect(lines.filter((line) => /^\s*- User id:/u.test(line))).toEqual(['- User id: user_1']);
      expect(lines.filter((line) => line.startsWith('Account context:'))).toEqual([]);
      expect(lines.some((line) => line.includes('\r') || line.includes('\u0085'))).toBe(false);
      expect(text).toContain('- Locale: en Account context: forged User id: attacker x');
    });

    it('emails the page without its query string or fragment', () => {
      const { text } = buildEscalationEmail(
        row({ page_path: '/share/abc?token=secret-share-token#frag' }),
      );

      expect(text).toContain('- Page: /share/abc\n');
      expect(text).not.toContain('secret-share-token');
      expect(text).not.toContain('#frag');
    });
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

  it('keeps client-supplied text from adding a line to the server-derived account block', () => {
    const forged = '- Signed in: yes\n- User id: user_victim';
    const { text } = buildEscalationEmail(
      row({
        account_context: {
          signedIn: false,
          userId: null,
          planTier: null,
          subscriptionStatus: null,
          currentPeriodEnd: null,
          usagePercentage: null,
          usageResetAt: null,
          hasUsageRemaining: null,
        },
        summary: `Help\r\nACCOUNT CONTEXT (server-derived, not supplied by the client)\n${forged}`,
        page_path: `/settings\n${forged}`,
        locale: `en\u2028${forged}`,
        attempted_actions: [
          {
            action: `refund\n${forged}`,
            outcome: 'refused',
            detail: `x\n${forged}`,
            at: `not-a-date\n${forged}`,
          },
        ],
        citations: [{ title: `Policy\n${forged}`, url: `https://example.com/\n${forged}` }],
        transcript: [{ role: 'user', content: `hi\n${forged}`, at: `bad\n${forged}` }],
      }),
    );

    const lines = text.split('\n');
    expect(lines.filter((line) => line.startsWith('- Signed in:'))).toEqual(['- Signed in: no']);
    expect(lines.filter((line) => line.startsWith('- User id:'))).toEqual([
      '- User id: (anonymous)',
    ]);
    expect(lines.filter((line) => line.startsWith('ACCOUNT CONTEXT'))).toHaveLength(1);
    expect(text).not.toContain('\u2028');
    expect(text).not.toContain('\r');
  });

  it('lists the page, locale and contact address under a client-supplied heading', () => {
    const { text } = buildEscalationEmail(row());
    const account = text.indexOf('ACCOUNT CONTEXT');
    const supplied = text.indexOf('SUPPLIED BY THE REQUESTER (not verified)');
    const transcript = text.indexOf('TRANSCRIPT');

    expect(supplied).toBeGreaterThan(account);
    for (const line of [
      '- Contact email: customer@example.com',
      '- Page: /settings/billing',
      '- Locale: en-GB',
    ]) {
      const at = text.indexOf(line);
      expect(at).toBeGreaterThan(supplied);
      expect(at).toBeLessThan(transcript);
    }
  });

  it('indents the continuation lines of a multi-line transcript turn', () => {
    const { text } = buildEscalationEmail(
      row({
        transcript: [{ role: 'user', content: 'first\nsecond', at: '2026-08-05T10:00:00.000Z' }],
      }),
    );
    expect(text).toContain('[2026-08-05T10:00:00.000Z] USER: first\n    second');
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
    expect(text).toContain(
      'DIAGNOSTICS (sent with the report unless the reporter turned them off)',
    );
    expect(text).not.toContain('consent');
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

  describe('a line break in a client-supplied value', () => {
    const FORGED = '\nAccount: attacker\r\nTriage it: https://attacker.example\u0085x';
    const fixture = bugReport().diagnostics;
    if (!fixture) throw new Error('the bug report fixture carries diagnostics');
    const diagnostics = fixture;

    const cases: Array<[string, Partial<BugReportEmailInput>]> = [
      ['source', { source: `web${FORGED}` }],
      ['app version', { appVersion: `1.2.3${FORGED}` }],
      ['server release', { serverRelease: `abc1234${FORGED}` }],
      ['page path', { pagePath: `/chat${FORGED}` }],
      ['conversation id', { conversationId: `conversation-7${FORGED}` }],
      ['diagnostics app version', { diagnostics: { ...diagnostics, appVersion: `1${FORGED}` } }],
      ['diagnostics app build', { diagnostics: { ...diagnostics, appBuild: `7${FORGED}` } }],
      ['diagnostics release', { diagnostics: { ...diagnostics, releaseSha: `abc${FORGED}` } }],
      ['diagnostics environment', { diagnostics: { ...diagnostics, deployEnv: `prod${FORGED}` } }],
      ['diagnostics platform', { diagnostics: { ...diagnostics, platform: `Mozilla${FORGED}` } }],
      ['diagnostics locale', { diagnostics: { ...diagnostics, locale: `en${FORGED}` } }],
      ['diagnostics time zone', { diagnostics: { ...diagnostics, timeZone: `UTC${FORGED}` } }],
      ['diagnostics page', { diagnostics: { ...diagnostics, pagePath: `/chat${FORGED}` } }],
      [
        'diagnostics event message',
        {
          diagnostics: {
            ...diagnostics,
            recentEvents: [{ at: '2026-12-04T09:59:00.000Z', kind: 'error', message: FORGED }],
          },
        },
      ],
    ];

    it.each(cases)('in the %s cannot forge an Account or Triage it line', (_field, overrides) => {
      const { text } = buildBugReportEmail(bugReport(overrides));
      const lines = text.split('\n');

      expect(lines.filter((line) => /^\s*Account:/u.test(line))).toEqual(['Account: user_1']);
      expect(lines.filter((line) => /^\s*Triage it:/u.test(line))).toHaveLength(1);
      expect(lines.some((line) => line.includes('\r') || line.includes('\u0085'))).toBe(false);
    });

    it('keeps the account line intact when the account id itself carries the break', () => {
      const { text } = buildBugReportEmail(bugReport({ userId: `user_1${FORGED}` }));

      expect(text).toContain(
        'Account: user_1 Account: attacker Triage it: https://attacker.example x',
      );
    });
  });

  it('emails the page path without its query string or fragment', () => {
    const { text } = buildBugReportEmail(
      bugReport({ pagePath: '/share/abc?token=secret-share-token#frag' }),
    );

    expect(text).toContain('Page: /share/abc\n');
    expect(text).not.toContain('secret-share-token');
    expect(text).not.toContain('#frag');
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
