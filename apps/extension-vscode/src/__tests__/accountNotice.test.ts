/**
 * What the editor says when the server refuses an account, and where the one
 * action goes. The words are the shared contract's, so a suspension reads here
 * as it does on the web.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  accountStandingFromBody,
  accountStandingFromDeviceRefusal,
  accountStandingFromFailureText,
  clearAccountStanding,
  currentAccountStanding,
  onDidChangeAccountStanding,
  reportAccountStanding,
} from '../features/account-notice/accountStanding';
import {
  accountNoticePayload,
  accountNoticeRecoveryUrl,
} from '../features/account-notice/accountNotice';
import { readAccountRefusal } from '../utils/accountRefusal';

const ORIGIN = 'http://localhost:3100';

const suspendedBody = {
  error: {
    code: 'ACCOUNT_UNAVAILABLE',
    message: 'Your account has been suspended.',
    details: { reason: 'suspended', recoveryPath: '/appeal' },
  },
};

afterEach(() => {
  clearAccountStanding();
});

describe('the standing read from a refusal', () => {
  it('reads a suspension from an API route, whatever the case of the code', () => {
    const expected = {
      reason: 'suspended',
      message: 'Your account has been suspended.',
      recovery: { kind: 'path', path: '/appeal' },
    };
    expect(accountStandingFromBody(suspendedBody)).toEqual(expected);
    expect(
      accountStandingFromBody({
        error: { ...suspendedBody.error, code: 'account_unavailable' },
      }),
    ).toEqual(expected);
  });

  it.each([
    ['a plan refusal', { error: { code: 'DEVELOPER_SURFACE_PLAN_REQUIRED', message: 'Upgrade.' } }],
    ['a passkey refusal', { error: { code: 'PASSKEY_REQUIRED', message: 'Use a passkey.' } }],
    ['a body with no sentence', { error: { code: 'ACCOUNT_UNAVAILABLE', message: ' ' } }],
    ['text that is not a body', 'Forbidden'],
  ])('does not raise a notice for %s', (_case, body) => {
    expect(accountStandingFromBody(body)).toBeUndefined();
  });

  it('keeps a reason this build does not know as no reason, and drops a foreign recovery path', () => {
    expect(
      accountStandingFromBody({
        error: {
          code: 'ACCOUNT_UNAVAILABLE',
          message: 'Held.',
          details: { reason: 'quarantined', recoveryPath: '//evil.example/appeal' },
        },
      }),
    ).toEqual({ reason: null, message: 'Held.', recovery: null });
  });

  it('reads the body a runtime left in a failure, with or without its prefix', () => {
    const json = JSON.stringify(suspendedBody);
    expect(
      accountStandingFromFailureText(`[agi-cloud] API error (HTTP 403): ${json}`)?.reason,
    ).toBe('suspended');
    expect(accountStandingFromFailureText(json)?.reason).toBe('suspended');
    expect(accountStandingFromFailureText('Your account has been suspended.')).toBeUndefined();
  });

  it('reads the reason a device refusal names, and none when it names none', () => {
    expect(
      accountStandingFromDeviceRefusal(
        ' Suspended. ',
        'https://agiworkforce.com/appeal',
        'suspended',
      ),
    ).toEqual({
      reason: 'suspended',
      message: 'Suspended.',
      recovery: { kind: 'url', url: 'https://agiworkforce.com/appeal' },
    });
    expect(accountStandingFromDeviceRefusal('Held.', undefined).reason).toBeNull();
  });
});

describe('the standing store', () => {
  it('announces a change once and a clear once, and replays nothing for a repeat', () => {
    const seen = vi.fn();
    const subscription = onDidChangeAccountStanding(seen);
    const standing = accountStandingFromBody(suspendedBody)!;

    reportAccountStanding(standing);
    reportAccountStanding({ ...standing });
    clearAccountStanding();
    clearAccountStanding();
    subscription.dispose();
    reportAccountStanding(standing);

    expect(seen.mock.calls).toEqual([[standing], [undefined]]);
  });
});

describe('every client that reads a refusal reports it', () => {
  it('reports an account refusal read from a fetch response, and leaves a plan refusal alone', async () => {
    const answer = (body: unknown): Response => new Response(JSON.stringify(body), { status: 403 });

    await expect(readAccountRefusal(answer(suspendedBody))).resolves.toMatchObject({
      message: 'Your account has been suspended.',
    });
    expect(currentAccountStanding()?.reason).toBe('suspended');

    clearAccountStanding();
    await readAccountRefusal(
      answer({ error: { code: 'DEVELOPER_SURFACE_PLAN_REQUIRED', message: 'Upgrade.' } }),
    );
    expect(currentAccountStanding()).toBeUndefined();
  });
});

describe('the notice', () => {
  it.each([
    ['suspended', 'This account is suspended', 'Appeal this suspension', '/appeal'],
    ['locked', 'This account is locked', 'Reset your password', '/auth/reset-password'],
    ['recovery', 'Finish recovering this account', 'Continue recovery', '/auth/reset-password'],
  ] as const)('says %s in the shared words and opens its page', (reason, title, action, path) => {
    const standing = {
      reason,
      message: 'Server sentence.',
      recovery: { kind: 'path', path },
    } as const;

    expect(accountNoticePayload(standing)).toEqual({
      title,
      message: 'Server sentence.',
      actionLabel: action,
      action: 'open-recovery',
    });
    expect(accountNoticeRecoveryUrl(standing, ORIGIN)).toBe(`${ORIGIN}${path}`);
  });

  it('is never a sign-in for a suspension', () => {
    const payload = accountNoticePayload(accountStandingFromBody(suspendedBody)!);
    expect(JSON.stringify(payload)).not.toMatch(/sign in/iu);
  });

  it('makes a deleted account a sign-out, which has no page', () => {
    const standing = { reason: 'deleted', message: 'Deleted.', recovery: null } as const;
    expect(accountNoticePayload(standing)).toMatchObject({
      title: 'This account has been deleted',
      actionLabel: 'Back to sign-in',
      action: 'sign-out',
    });
    expect(accountNoticeRecoveryUrl(standing, ORIGIN)).toBeUndefined();
  });

  it('titles a device refusal by the reason the route sent', () => {
    const suspended = accountStandingFromDeviceRefusal(
      'Suspended.',
      `${ORIGIN}/appeal`,
      'suspended',
    );
    expect(accountNoticePayload(suspended)).toMatchObject({
      title: 'This account is suspended',
      actionLabel: 'Appeal this suspension',
    });
    expect(accountNoticeRecoveryUrl(suspended, ORIGIN)).toBe(`${ORIGIN}/appeal`);
  });

  it('sends a reason it cannot place to the page the device route named, or else to help', () => {
    const named = accountStandingFromDeviceRefusal('Held.', `${ORIGIN}/appeal`);
    expect(accountNoticePayload(named)).toMatchObject({
      title: 'This account can’t be used right now',
      actionLabel: 'Get help',
    });
    expect(accountNoticeRecoveryUrl(named, ORIGIN)).toBe(`${ORIGIN}/appeal`);
    expect(
      accountNoticeRecoveryUrl(accountStandingFromDeviceRefusal('Held.', undefined), ORIGIN),
    ).toBe(`${ORIGIN}/help`);
  });

  it('refuses a recovery address on another origin and falls back to help', () => {
    const foreign = accountStandingFromDeviceRefusal('Held.', 'https://evil.example/appeal');
    expect(accountNoticeRecoveryUrl(foreign, ORIGIN)).toBe(`${ORIGIN}/help`);
  });

  it('bounds the server sentence to one short line', () => {
    const payload = accountNoticePayload({
      reason: 'suspended',
      message: `Suspended.\n${'x'.repeat(5_000)}`,
      recovery: null,
    });
    expect(payload.message).not.toContain('\n');
    expect(Array.from(payload.message).length).toBeLessThanOrEqual(240);
  });
});
