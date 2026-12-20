import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_DENIAL_REASONS,
  accountDenialNotice,
  parseAccountUnavailableRefusal,
} from '../account-standing';

const APPEAL = 'Your account has been suspended. You can appeal.';

describe('account unavailable refusal', () => {
  it('reads the API route refusal with its reason and appeal path', () => {
    expect(
      parseAccountUnavailableRefusal({
        error: {
          code: 'ACCOUNT_UNAVAILABLE',
          message: APPEAL,
          details: { reason: 'suspended', recoveryPath: '/appeal' },
        },
      }),
    ).toEqual({ reason: 'suspended', message: APPEAL, recoveryPath: '/appeal' });
  });

  it('reads the chat gateway refusal, which sends the code in lower case', () => {
    expect(
      parseAccountUnavailableRefusal({
        error: {
          code: 'account_unavailable',
          type: 'invalid_request_error',
          message: 'Your account is locked.',
          details: { reason: 'locked', recoveryPath: '/auth/reset-password' },
        },
      }),
    ).toEqual({
      reason: 'locked',
      message: 'Your account is locked.',
      recoveryPath: '/auth/reset-password',
    });
  });

  it('keeps the message when the reason is one this client does not know', () => {
    expect(
      parseAccountUnavailableRefusal({
        error: { code: 'ACCOUNT_UNAVAILABLE', message: APPEAL, details: { reason: 'frozen' } },
      }),
    ).toEqual({ reason: null, message: APPEAL, recoveryPath: null });
  });

  it.each([
    '//evil.example/appeal',
    '/\\evil.example',
    '/\t/evil.example',
    '/\r/evil.example',
    '/\n/evil.example',
    '/.//evil.example',
    ' /appeal',
    'https://evil.example/appeal',
    'appeal',
    7,
  ])('refuses a recovery path off our origin: %j', (recoveryPath) => {
    expect(
      parseAccountUnavailableRefusal({
        error: { code: 'ACCOUNT_UNAVAILABLE', message: APPEAL, details: { recoveryPath } },
      })?.recoveryPath,
    ).toBeNull();
  });

  it.each([
    null,
    'ACCOUNT_UNAVAILABLE',
    { error: 'account_unavailable' },
    { error: { code: 'FORBIDDEN', message: APPEAL } },
    { error: { code: 'ACCOUNT_UNAVAILABLE' } },
    { error: { code: 'ACCOUNT_UNAVAILABLE', message: '   ' } },
  ])('is not a refusal: %j', (body) => {
    expect(parseAccountUnavailableRefusal(body)).toBeNull();
  });
});

describe('account denial notice words', () => {
  it.each(ACCOUNT_DENIAL_REASONS)('gives %s a heading and an action', (reason) => {
    const notice = accountDenialNotice(reason);
    expect(notice.title.length).toBeGreaterThan(0);
    expect(notice.action.length).toBeGreaterThan(0);
  });

  it('tells a suspended account it can appeal', () => {
    expect(accountDenialNotice('suspended')).toEqual({
      title: 'This account is suspended',
      action: 'Appeal this suspension',
    });
  });

  it('still explains a reason this build does not know', () => {
    expect(accountDenialNotice(null).action).toBe('Get help');
  });
});
