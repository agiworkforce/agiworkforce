import { describe, expect, it, vi } from 'vitest';
type ModuleLibLogger = typeof import('@/lib/logger');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibLogger>()),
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
  notifyTeamOfBugReport,
  type BugReportEmailInput,
} from '../escalation-email';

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
