import { describe, expect, it } from 'vitest';

import {
  feedbackDiagnostics,
  feedbackProductSurface,
  feedbackReportContext,
} from '../feedback-report';

const PHONE = {
  source: 'mobile',
  type: 'bug',
  client: {
    appVersion: '1.4.0',
    appBuild: '88',
    platform: 'ios',
    osVersion: '26.1',
    deviceClass: 'phone',
    deviceModel: 'iPhone17,1',
    appMode: 'cloud',
  },
};

const DIAGNOSTICS = {
  collectedAt: '2026-12-04T10:00:00.000Z',
  surface: 'web',
  appVersion: '1.2.3',
  releaseSha: 'abc1234',
  deployEnv: 'production',
  platform: 'Mozilla/5.0',
  locale: 'en-US',
  timeZone: 'UTC',
  viewport: { width: 1440, height: 900 },
  online: true,
  pagePath: '/chat',
  conversationId: null,
  recentEvents: [],
};

describe('feedbackReportContext', () => {
  it('reads the system, version, build and device a phone report keeps under client', () => {
    expect(feedbackReportContext(PHONE)).toEqual({
      source: 'mobile',
      type: 'bug',
      platform: 'iOS',
      os_version: '26.1',
      device: 'iPhone17,1, phone',
      version: '1.4.0',
      build: '88',
      app_mode: 'cloud',
    });
    expect(
      feedbackReportContext({ source: 'mobile', client: { platform: 'android' } }).platform,
    ).toBe('Android');
  });

  it('reads what the other apps keep at the top level, and nothing private', () => {
    expect(
      feedbackReportContext({
        source: 'desktop',
        type: 'bug',
        platform: 'macos',
        version: '1.2.3',
        run_id: 'run-9',
        user_agent: 'Mozilla/5.0',
        claimed_user_id: 'someone-else',
        logs: 'private log text',
      }),
    ).toEqual({
      source: 'desktop',
      type: 'bug',
      platform: 'macos',
      version: '1.2.3',
      run_id: 'run-9',
    });
  });

  it.each([
    [{ ...DIAGNOSTICS, appVersion: null }, 'abc1234'],
    [DIAGNOSTICS, '1.2.3'],
    [{ ...DIAGNOSTICS, appVersion: null, releaseSha: null }, undefined],
    [undefined, undefined],
  ])('takes the version a browser could not state from its diagnostics', (diagnostics, version) => {
    const context = feedbackReportContext({ source: 'web', version: 'unknown', diagnostics });
    expect(context.version).toBe(version);
  });

  it('names a rating and why it was given', () => {
    expect(
      feedbackReportContext({ source: 'web', rating: 'down', reason: 'incorrect' }),
    ).toMatchObject({ rating: 'down', reason: 'incorrect' });
  });

  it('leaves out what is missing, empty or not text, and bounds what it keeps', () => {
    expect(
      feedbackReportContext({
        run_id: '',
        message_id: 42,
        conversation_id: 'c'.repeat(500),
        client: 'not an object',
      }),
    ).toEqual({ conversation_id: 'c'.repeat(200) });
    expect(feedbackReportContext(null)).toEqual({});
  });
});

describe('feedbackProductSurface', () => {
  it.each([
    ['desktop', 'desktop'],
    ['web', 'web'],
    ['chrome', 'chrome'],
    ['vscode', 'vscode'],
    ['cli', 'cli'],
  ])('keeps the app %s names', (source, surface) => {
    expect(feedbackProductSurface({ source })).toBe(surface);
  });

  it('tells the two phone systems apart, and answers null when it cannot', () => {
    expect(feedbackProductSurface(PHONE)).toBe('ios');
    expect(feedbackProductSurface({ source: 'mobile', client: { platform: 'android' } })).toBe(
      'android',
    );
    expect(feedbackProductSurface({ source: 'mobile' })).toBeNull();
    expect(feedbackProductSurface({ source: 'toaster' })).toBeNull();
    expect(feedbackProductSurface(null)).toBeNull();
  });
});

describe('feedbackDiagnostics', () => {
  it('returns a bundle that validates and nothing for one that does not', () => {
    expect(feedbackDiagnostics({ diagnostics: DIAGNOSTICS })).toMatchObject({
      releaseSha: 'abc1234',
    });
    expect(feedbackDiagnostics({ diagnostics: { surface: 'nowhere' } })).toBeNull();
    expect(feedbackDiagnostics({})).toBeNull();
  });
});
