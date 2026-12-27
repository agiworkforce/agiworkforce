import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { act, render, renderHook } from '@testing-library/react';

const signInState = vi.hoisted(() => ({
  status: 'needs_first_factor' as string,
  identifier: 'person@example.com' as string | null,
  supportedFirstFactors: [] as { strategy: string; safeIdentifier?: string }[],
  supportedSecondFactors: [] as { strategy: string; safeIdentifier?: string }[],
  create: vi.fn(),
  password: vi.fn(),
  emailCode: { sendCode: vi.fn(), verifyCode: vi.fn() },
  resetPasswordEmailCode: { sendCode: vi.fn(), verifyCode: vi.fn(), submitPassword: vi.fn() },
  mfa: {
    sendPhoneCode: vi.fn(),
    sendEmailCode: vi.fn(),
    verifyTOTP: vi.fn(),
    verifyPhoneCode: vi.fn(),
    verifyEmailCode: vi.fn(),
    verifyBackupCode: vi.fn(),
  },
  sso: vi.fn(),
  passkey: vi.fn(),
  finalize: vi.fn(),
  reset: vi.fn(),
  firstFactorVerification: {
    status: null as string | null,
    strategy: null as string | null,
    error: null as unknown,
  },
}));

const signUpState = vi.hoisted(() => ({
  status: 'missing_requirements' as string,
  emailAddress: 'person@example.com' as string | null,
  missingFields: [] as string[],
  unverifiedFields: ['email_address'] as string[],
  createdSessionId: null as string | null,
  create: vi.fn(),
  password: vi.fn(),
  verifications: {
    emailAddress: { status: null as string | null },
    externalAccount: {
      status: null as string | null,
      strategy: null as string | null,
      error: null as unknown,
    },
    sendEmailCode: vi.fn(),
    verifyEmailCode: vi.fn(),
  },
  sso: vi.fn(),
  finalize: vi.fn(),
  reset: vi.fn(),
}));

const clerkState = vi.hoisted(() => ({
  loaded: true,
  listeners: new Set<() => void>(),
  on: vi.fn(),
  off: vi.fn(),
  session: null as { id: string } | null,
  redirectWithAuth: vi.fn(),
  addListener: () => () => undefined,
  client: {
    sessions: [] as { id: string; remove: () => Promise<unknown> }[],
    get signedInSessions() {
      return this.sessions;
    },
    removeSessions: vi.fn(),
    reload: vi.fn(async () => undefined),
  },
}));

const redirectCallback = vi.hoisted(() => vi.fn());

vi.mock('@clerk/nextjs', () => ({
  AuthenticateWithRedirectCallback: (props: Record<string, unknown>) => {
    redirectCallback(props);
    return null;
  },
  useClerk: () => clerkState,
  useSignIn: () => ({ signIn: signInState, errors: null, fetchStatus: 'idle' }),
  useSignUp: () => ({ signUp: signUpState, errors: null, fetchStatus: 'idle' }),
}));

const browserSignIn = vi.hoisted(() => ({ begin: vi.fn(), cancel: vi.fn() }));
type BrowserSignInModule = typeof import('@/features/desktop-host/lib/browser-sign-in');
vi.mock('@/features/desktop-host/lib/browser-sign-in', async (importOriginal) => ({
  ...(await importOriginal<BrowserSignInModule>()),
  beginBrowserSignIn: browserSignIn.begin,
  cancelBrowserSignIn: browserSignIn.cancel,
}));

import { IdentitySsoCallback, useIdentityAuthClient } from '../IdentityAuthAdapter';
import { PASSWORD_RESET_PATH } from '@agiworkforce/cloud-contracts';
import { AUTH_ERROR_SOURCE_COPY, SECOND_FACTOR_REFUSED_COPY } from '@/lib/auth/error-taxonomy.copy';
import { clearCsrfToken } from '@/lib/client/csrf';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const REDIRECTS = {
  signInCompleteUrl: '/login/complete?redirectTo=%2Fchat',
  signUpCompleteUrl: '/signup/complete?redirectTo=%2Fchat',
  ssoCallbackUrl: '/auth/sso-callback?redirectTo=%2Fchat',
};

const NO_ACCOUNT = {
  error: {
    code: 'api_response_error',
    errors: [{ code: 'form_identifier_not_found', meta: { paramName: 'identifier' } }],
  },
};

function noAccountUsesTheAddress(): void {
  signInState.create.mockResolvedValueOnce(NO_ACCOUNT);
}

const EMAIL = 'person@example.com';
const NAVIGABLE_HASH = '#complete';

function client() {
  return renderHook(() => useIdentityAuthClient(REDIRECTS)).result;
}

const ok = { error: null };

beforeEach(() => {
  delete window.agiHost;
  browserSignIn.begin.mockReset().mockResolvedValue(true);
  browserSignIn.cancel.mockReset().mockResolvedValue(true);
  clerkState.loaded = true;
  clerkState.listeners.clear();
  clerkState.client.sessions = [];
  clerkState.client.removeSessions.mockReset().mockImplementation(async () => {
    clerkState.client.sessions = [];
  });
  clerkState.on.mockReset().mockImplementation((_event, listener) => {
    clerkState.listeners.add(listener);
  });
  clerkState.off.mockReset().mockImplementation((_event, listener) => {
    clerkState.listeners.delete(listener);
  });
  signInState.status = 'needs_first_factor';
  signInState.identifier = EMAIL;
  signInState.supportedFirstFactors = [];
  signInState.supportedSecondFactors = [];
  signUpState.status = 'missing_requirements';
  signUpState.emailAddress = EMAIL;
  signUpState.missingFields = [];
  signUpState.unverifiedFields = ['email_address'];
  signUpState.createdSessionId = null;
  signUpState.verifications.emailAddress.status = null;
  signInState.firstFactorVerification = { status: null, strategy: null, error: null };
  signUpState.verifications.externalAccount = { status: null, strategy: null, error: null };
  for (const fn of [
    signInState.create,
    signInState.password,
    signInState.emailCode.sendCode,
    signInState.emailCode.verifyCode,
    signInState.resetPasswordEmailCode.sendCode,
    signInState.resetPasswordEmailCode.verifyCode,
    signInState.resetPasswordEmailCode.submitPassword,
    signInState.mfa.sendPhoneCode,
    signInState.mfa.sendEmailCode,
    signInState.mfa.verifyTOTP,
    signInState.mfa.verifyPhoneCode,
    signInState.mfa.verifyEmailCode,
    signInState.mfa.verifyBackupCode,
    signInState.sso,
    signInState.passkey,
    signInState.finalize,
    signInState.reset,
    signUpState.create,
    signUpState.password,
    signUpState.verifications.sendEmailCode,
    signUpState.verifications.verifyEmailCode,
    signUpState.sso,
    signUpState.finalize,
    signUpState.reset,
  ]) {
    fn.mockReset();
    fn.mockResolvedValue(ok);
  }
});

describe('identity auth adapter contract', () => {
  it('observes readiness changes without a provider context rerender', () => {
    clerkState.loaded = false;
    const { result, unmount } = renderHook(() => useIdentityAuthClient(REDIRECTS));
    expect(result.current.isReady).toBe(false);
    act(() => {
      clerkState.loaded = true;
      clerkState.listeners.forEach((listener) => listener());
    });
    expect(result.current.isReady).toBe(true);
    act(() => {
      clerkState.loaded = false;
      clerkState.listeners.forEach((listener) => listener());
    });
    expect(result.current.isReady).toBe(false);
    unmount();
    expect(clerkState.listeners.size).toBe(0);
    expect(clerkState.off).toHaveBeenCalledWith('status', expect.any(Function));
  });

  it('recovers readiness when loading completes between render and subscription', () => {
    clerkState.loaded = false;
    clerkState.on.mockImplementation((_event, listener) => {
      clerkState.loaded = true;
      clerkState.listeners.add(listener);
    });
    const result = client();
    expect(result.current.isReady).toBe(true);
  });

  it('sends an account with a password to the password step', async () => {
    signInState.supportedFirstFactors = [{ strategy: 'password' }, { strategy: 'email_code' }];

    const result = await client().current.startWithEmail(EMAIL);

    expect(signInState.create).toHaveBeenCalledWith({ identifier: EMAIL });
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'password', email: EMAIL, methods: ['password', 'email_code'] },
    });
  });

  it('emails a code when the account has no password', async () => {
    signInState.supportedFirstFactors = [{ strategy: 'email_code' }];

    const result = await client().current.startWithEmail(EMAIL);

    expect(signInState.emailCode.sendCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'sign_in', methods: ['email_code'] },
    });
  });

  it('finalises a completed sign-in to the redirect the page chose', async () => {
    signInState.supportedFirstFactors = [{ strategy: 'password' }];
    signInState.status = 'complete';

    const result = await client().current.submitPassword('secret');

    expect(signInState.finalize).toHaveBeenCalled();
    expect(result).toEqual({ status: 'complete' });

    const navigate = signInState.finalize.mock.calls[0]?.[0]?.navigate as (params: {
      decorateUrl: (url: string) => string;
    }) => void;
    const decorated: string[] = [];
    navigate({
      decorateUrl: (url) => {
        decorated.push(url);
        return NAVIGABLE_HASH;
      },
    });
    expect(decorated).toEqual([REDIRECTS.signInCompleteUrl]);
  });

  it('signs in with a discoverable passkey and finalises the session', async () => {
    signInState.passkey.mockImplementation(async () => {
      signInState.status = 'complete';
      return ok;
    });

    const result = await client().current.signInWithPasskey();

    expect(signInState.passkey).toHaveBeenCalledWith({ flow: 'discoverable' });
    expect(signInState.finalize).toHaveBeenCalled();
    expect(result).toEqual({ status: 'complete' });
  });

  it('says nothing when the person dismisses the passkey prompt', async () => {
    signInState.passkey.mockResolvedValue({
      error: { code: 'passkey_retrieval_cancelled', message: 'cancelled' },
    });

    const result = await client().current.signInWithPasskey();

    expect(result).toEqual({
      status: 'failed',
      kind: 'passkey_dismissed',
      message: AUTH_ERROR_SOURCE_COPY.passkey_dismissed.message,
    });
    expect(signInState.finalize).not.toHaveBeenCalled();
  });

  it('routes a second factor to the authenticator step', async () => {
    signInState.supportedFirstFactors = [{ strategy: 'password' }];
    signInState.status = 'needs_second_factor';
    signInState.supportedSecondFactors = [{ strategy: 'totp' }];

    const result = await client().current.submitPassword('secret');

    expect(result).toEqual({
      status: 'next',
      step: {
        kind: 'second_factor',
        factor: { kind: 'authenticator', label: 'Authenticator code', hint: null },
        alternatives: [],
      },
    });
  });

  it('sends a text-message factor before asking for its code', async () => {
    signInState.supportedFirstFactors = [{ strategy: 'password' }];
    signInState.status = 'needs_second_factor';
    signInState.supportedSecondFactors = [{ strategy: 'phone_code', safeIdentifier: '+1 555' }];

    await client().current.submitPassword('secret');

    expect(signInState.mfa.sendPhoneCode).toHaveBeenCalled();
  });

  it('turns a forgotten password into a reset code step', async () => {
    const result = await client().current.startPasswordReset();

    expect(signInState.resetPasswordEmailCode.sendCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'reset', methods: [] },
    });
  });

  it('verifies a reset code and then asks for a new password', async () => {
    const result = await client().current.submitCode('123456', 'reset');

    expect(signInState.resetPasswordEmailCode.verifyCode).toHaveBeenCalledWith({ code: '123456' });
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'new_password', email: EMAIL, purpose: 'reset' },
    });
  });

  it('verifies a sign-up code through the sign-up resource', async () => {
    signUpState.verifications.verifyEmailCode.mockImplementation(async () => {
      signUpState.verifications.emailAddress.status = 'verified';
      signUpState.status = 'complete';
      return ok;
    });

    const result = await client().current.submitCode('123456', 'sign_up');

    expect(signUpState.verifications.verifyEmailCode).toHaveBeenCalledWith({ code: '123456' });
    expect(signUpState.finalize).toHaveBeenCalled();
    expect(result).toEqual({ status: 'complete' });
  });

  it('answers a wrong password with our own copy rather than the vendor sentence', async () => {
    signInState.password.mockResolvedValue({
      error: {
        code: 'api_response_error',
        errors: [
          {
            code: 'form_password_incorrect',
            longMessage: 'Password is incorrect. Try again, or use another method.',
            meta: { paramName: 'password' },
          },
        ],
      },
    });

    const result = await client().current.submitPassword('wrong');

    expect(result).toEqual({
      status: 'failed',
      kind: 'credentials_invalid',
      message: AUTH_ERROR_SOURCE_COPY.credentials_invalid.message,
      field: 'password',
    });
  });

  it('keeps an unmodelled form-validation sentence, which is about the input given', async () => {
    signInState.resetPasswordEmailCode.submitPassword.mockResolvedValue({
      error: {
        code: 'api_response_error',
        errors: [
          {
            code: 'form_password_pwned',
            longMessage: 'This password has been found in a breach.',
            meta: { paramName: 'password' },
          },
        ],
      },
    });

    const result = await client().current.submitNewPassword('hunter2', 'reset');

    expect(result).toEqual({
      status: 'failed',
      kind: 'unexpected',
      message: 'This password has been found in a breach.',
      field: 'password',
    });
  });

  it('turns a rate limit into its own screen rather than an inline message', async () => {
    signInState.create.mockResolvedValue({
      error: { status: 429, code: 'too_many_requests', retryAfter: 42 },
    });

    const result = await client().current.startWithEmail(EMAIL);

    expect(result).toEqual({
      status: 'next',
      step: { kind: 'notice', notice: 'rate_limited', retryAfterSeconds: 42 },
    });
  });

  it('keeps a resend rate limit inline, where the resend control lives', async () => {
    signInState.emailCode.sendCode.mockResolvedValue({
      error: { status: 429, code: 'too_many_requests', retryAfter: 20 },
    });

    const result = await client().current.resendCode('sign_in');

    expect(result).toEqual({
      status: 'failed',
      kind: 'rate_limited',
      message: AUTH_ERROR_SOURCE_COPY.rate_limited.message,
      retryAfterSeconds: 20,
    });
  });

  it('hides an emailed second factor unless the deployment policy allows it', async () => {
    signInState.supportedFirstFactors = [{ strategy: 'password' }];
    signInState.status = 'needs_second_factor';
    signInState.supportedSecondFactors = [{ strategy: 'email_code' }, { strategy: 'totp' }];

    const guarded = await client().current.submitPassword('secret');
    expect(guarded).toEqual({
      status: 'next',
      step: {
        kind: 'second_factor',
        factor: { kind: 'authenticator', label: 'Authenticator code', hint: null },
        alternatives: [],
      },
    });

    const permitted = renderHook(() =>
      useIdentityAuthClient(REDIRECTS, { mfaEmailFallback: true }),
    ).result;
    const opened = await permitted.current.submitPassword('secret');
    expect(opened).toEqual({
      status: 'next',
      step: {
        kind: 'second_factor',
        factor: { kind: 'authenticator', label: 'Authenticator code', hint: null },
        alternatives: [{ kind: 'email', label: 'Emailed code', hint: null }],
      },
    });
  });

  it('sends a fresh code when the person switches to another second factor', async () => {
    const factor = { kind: 'email', label: 'Emailed code', hint: null } as const;
    signInState.supportedSecondFactors = [{ strategy: 'email_code' }];

    const permitted = renderHook(() =>
      useIdentityAuthClient(REDIRECTS, { mfaEmailFallback: true }),
    ).result;
    const result = await permitted.current.switchSecondFactor(factor);

    expect(signInState.mfa.sendEmailCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'second_factor', factor, alternatives: [] },
    });
  });
});

describe('one address field for logging in and signing up', () => {
  function sessionExists() {
    return {
      error: {
        status: 400,
        errors: [{ code: 'session_exists', message: 'Session already exists' }],
      },
    };
  }

  function navigatedTo(finalize: typeof signInState.finalize): string[] {
    const navigate = finalize.mock.calls[0]?.[0]?.navigate as (params: {
      decorateUrl: (url: string) => string;
    }) => void;
    const decorated: string[] = [];
    navigate({
      decorateUrl: (url) => {
        decorated.push(url);
        return NAVIGABLE_HASH;
      },
    });
    return decorated;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tries sign-in first and starts no sign-up for an address an account uses', async () => {
    signInState.supportedFirstFactors = [{ strategy: 'password' }, { strategy: 'email_code' }];

    const result = await client().current.startWithEmail(EMAIL);

    expect(signInState.create).toHaveBeenCalledWith({ identifier: EMAIL });
    expect(signUpState.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: 'next',
      step: { kind: 'password' },
    });
  });

  it('starts a sign-up with the same address, and says nothing, when no account uses it', async () => {
    noAccountUsesTheAddress();

    const result = await client().current.startWithEmail(EMAIL);

    expect(signInState.create.mock.invocationCallOrder[0]).toBeLessThan(
      signUpState.create.mock.invocationCallOrder[0]!,
    );
    expect(signUpState.create).toHaveBeenCalledWith({
      emailAddress: EMAIL,
      legalAccepted: true,
    });
    expect(signUpState.verifications.sendEmailCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'sign_up', methods: [] },
    });
  });

  it('asks the new account for a password once its code proves the address', async () => {
    noAccountUsesTheAddress();
    signUpState.missingFields = ['password'];
    const auth = client();
    await auth.current.startWithEmail(EMAIL);
    signUpState.verifications.verifyEmailCode.mockImplementation(async () => {
      signUpState.verifications.emailAddress.status = 'verified';
      return ok;
    });

    const result = await auth.current.submitCode('424242', 'sign_up');

    expect(result).toEqual({
      status: 'next',
      step: { kind: 'new_password', email: EMAIL, purpose: 'sign_up' },
    });
  });

  it('opens a new account on the sign-up completion page and an existing one on the sign-in page', async () => {
    noAccountUsesTheAddress();
    const signingUp = client();
    await signingUp.current.startWithEmail(EMAIL);
    signUpState.verifications.verifyEmailCode.mockImplementation(async () => {
      signUpState.verifications.emailAddress.status = 'verified';
      signUpState.status = 'complete';
      return ok;
    });
    await signingUp.current.submitCode('424242', 'sign_up');

    expect(navigatedTo(signUpState.finalize)).toEqual([REDIRECTS.signUpCompleteUrl]);

    signInState.supportedFirstFactors = [{ strategy: 'password' }];
    const signingIn = client();
    await signingIn.current.startWithEmail(EMAIL);
    signInState.status = 'complete';
    await signingIn.current.submitPassword('secret');

    expect(navigatedTo(signInState.finalize)).toEqual([REDIRECTS.signInCompleteUrl]);
  });

  it('signs in once more, and goes on from there, when the sign-up finds an account already there', async () => {
    noAccountUsesTheAddress();
    signInState.supportedFirstFactors = [{ strategy: 'password' }];
    signUpState.create.mockResolvedValue({
      error: {
        code: 'api_response_error',
        errors: [{ code: 'form_identifier_exists', meta: { paramName: 'emailAddress' } }],
      },
    });

    const result = await client().current.startWithEmail(EMAIL);

    expect(signInState.create).toHaveBeenCalledTimes(2);
    expect(signUpState.create).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'password', email: EMAIL, methods: ['password'] },
    });
  });

  it('retries that sign-in only once, and shows its refusal rather than looping', async () => {
    signInState.create
      .mockResolvedValueOnce(NO_ACCOUNT)
      .mockResolvedValueOnce(NO_ACCOUNT)
      .mockResolvedValue(NO_ACCOUNT);
    signUpState.create.mockResolvedValue({
      error: {
        errors: [{ code: 'form_identifier_exists', meta: { paramName: 'emailAddress' } }],
      },
    });

    const result = await client().current.startWithEmail(EMAIL);

    expect(signInState.create).toHaveBeenCalledTimes(2);
    expect(signUpState.create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: 'failed',
      kind: 'identifier_not_found',
    });
  });

  it.each([
    [
      'a missing identifier',
      { errors: [{ code: 'form_param_nil', meta: { paramName: 'identifier' } }] },
    ],
    ['an unrelated refusal', { errors: [{ code: 'form_param_format_invalid' }] }],
  ])('starts no sign-up for %s', async (_case, error) => {
    signInState.create.mockResolvedValue({ error });

    const result = await client().current.startWithEmail(EMAIL);

    expect(signUpState.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'failed' });
  });

  it('starts no sign-up for an empty address, whatever sign-in answers', async () => {
    signInState.create.mockResolvedValue(NO_ACCOUNT);

    const result = await client().current.startWithEmail('  ');

    expect(signUpState.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'failed' });
  });

  it('reports a started sign-up as soon as the account is created, before any code or password', async () => {
    noAccountUsesTheAddress();
    const onSignUpStarted = vi.fn();
    signUpState.verifications.sendEmailCode.mockImplementation(async () => {
      expect(onSignUpStarted).toHaveBeenCalledTimes(1);
      return ok;
    });

    await renderHook(() =>
      useIdentityAuthClient(REDIRECTS, { onSignUpStarted }),
    ).result.current.startWithEmail(EMAIL);

    expect(onSignUpStarted).toHaveBeenCalledTimes(1);
  });

  it('reports no started sign-up when the account is not created, or when the address signs in', async () => {
    const onSignUpStarted = vi.fn();
    const auth = renderHook(() => useIdentityAuthClient(REDIRECTS, { onSignUpStarted })).result;
    noAccountUsesTheAddress();
    signUpState.create.mockResolvedValueOnce({
      error: { errors: [{ code: 'form_param_format_invalid' }] },
    });
    await auth.current.startWithEmail(EMAIL);
    signInState.supportedFirstFactors = [{ strategy: 'password' }];
    await auth.current.startWithEmail(EMAIL);

    expect(onSignUpStarted).not.toHaveBeenCalled();
  });
  it('hands a browser that is already signed in to the sign-in completion page instead of failing', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    signInState.create.mockResolvedValue(sessionExists());

    const result = await client().current.startWithEmail(EMAIL);

    expect(result).toEqual({ status: 'redirecting' });
    expect(assign).toHaveBeenCalledWith(REDIRECTS.signInCompleteUrl);
    expect(signUpState.create).not.toHaveBeenCalled();
  });

  it('hands a browser that is already signed in during a sign-up to the sign-up completion page', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    noAccountUsesTheAddress();
    signUpState.create.mockResolvedValue(sessionExists());

    const result = await client().current.startWithEmail(EMAIL);

    expect(result).toEqual({ status: 'redirecting' });
    expect(assign).toHaveBeenCalledWith(REDIRECTS.signUpCompleteUrl);
  });

  it('starts every provider as a sign-in, which finishes on the sign-in completion page', async () => {
    const result = await client().current.startProvider('github');

    expect(signInState.sso).toHaveBeenCalledWith({
      strategy: 'oauth_github',
      redirectUrl: REDIRECTS.signInCompleteUrl,
      redirectCallbackUrl: REDIRECTS.ssoCallbackUrl,
    });
    expect(signUpState.sso).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'redirecting' });
  });
  it('leaves the callback to hand an existing account to sign-in, finishing each on its own page', async () => {
    render(
      <IdentitySsoCallback
        loginUrl="/login"
        signupUrl="/signup"
        loginCompleteUrl={REDIRECTS.signInCompleteUrl}
        signUpCompleteUrl={REDIRECTS.signUpCompleteUrl}
      />,
    );

    expect(redirectCallback.mock.calls[0]?.[0]).toMatchObject({
      signInForceRedirectUrl: REDIRECTS.signInCompleteUrl,
      signUpForceRedirectUrl: REDIRECTS.signUpCompleteUrl,
    });
  });

  it('forgets both attempts on Edit email, so the next address starts from sign-in again', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    noAccountUsesTheAddress();
    const auth = client();
    await auth.current.startWithEmail(EMAIL);

    await auth.current.restart();
    signInState.create.mockResolvedValue(sessionExists());
    await auth.current.startWithEmail(EMAIL);

    expect(signInState.reset).toHaveBeenCalledOnce();
    expect(signUpState.reset).toHaveBeenCalledOnce();
    expect(assign).toHaveBeenCalledWith(REDIRECTS.signInCompleteUrl);
  });
  it('finishes a passkey sign-in on the sign-in page after a sign-up attempt that failed', async () => {
    noAccountUsesTheAddress();
    signUpState.create.mockResolvedValue({
      error: { errors: [{ code: 'form_param_format_invalid' }] },
    });
    signInState.passkey.mockImplementation(async () => {
      signInState.status = 'complete';
      return ok;
    });
    const auth = client();
    await auth.current.startWithEmail(EMAIL);

    await auth.current.signInWithPasskey();

    expect(navigatedTo(signInState.finalize)).toEqual([REDIRECTS.signInCompleteUrl]);
  });

  it('says why a provider return failed, from the sign-in or the sign-up it came back to', () => {
    const refused = {
      errors: [
        {
          code: 'external_account_not_found',
          message: 'No account for that provider',
        },
      ],
    };
    signInState.firstFactorVerification = {
      status: 'failed',
      strategy: 'oauth_google',
      error: refused,
    };
    expect(client().current.readProviderReturn()).toMatchObject({
      status: 'failed',
    });

    signInState.firstFactorVerification = {
      status: null,
      strategy: null,
      error: null,
    };
    signUpState.verifications.externalAccount = {
      status: 'failed',
      strategy: 'oauth_github',
      error: refused,
    };
    expect(client().current.readProviderReturn()).toMatchObject({
      status: 'failed',
    });
  });

  it('says nothing for a provider return the callback is still transferring, or for no provider at all', () => {
    signInState.firstFactorVerification = {
      status: 'transferable',
      strategy: 'oauth_google',
      error: { errors: [{ code: 'external_account_not_found' }] },
    };
    expect(client().current.readProviderReturn()).toBeNull();

    signInState.firstFactorVerification = {
      status: 'failed',
      strategy: 'email_code',
      error: { errors: [{ code: 'form_code_incorrect' }] },
    };
    expect(client().current.readProviderReturn()).toBeNull();
  });

  it('asks for a new password when the provider requires one after the right password', async () => {
    signInState.password.mockImplementation(async () => {
      signInState.status = 'needs_new_password';
      return ok;
    });

    const result = await client().current.submitPassword('the old password');

    expect(result).toEqual({
      status: 'next',
      step: { kind: 'new_password', email: EMAIL, purpose: 'reset' },
    });
    expect(signInState.finalize).not.toHaveBeenCalled();
  });
});
describe('sign-up when the identity provider requires a password', () => {
  const PASSWORD = 'a long passphrase';

  beforeEach(() => {
    noAccountUsesTheAddress();
    signUpState.missingFields = ['password'];
  });

  it('emails the code before it asks for a password', async () => {
    const result = await client().current.startWithEmail(EMAIL);

    expect(signUpState.verifications.sendEmailCode).toHaveBeenCalled();
    expect(signUpState.password).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'sign_up', methods: [] },
    });
  });

  it('asks for the password once the code proves the address', async () => {
    signUpState.verifications.verifyEmailCode.mockImplementation(async () => {
      signUpState.unverifiedFields = [];
      signUpState.verifications.emailAddress.status = 'verified';
      return ok;
    });

    const result = await client().current.submitCode('424242', 'sign_up');

    expect(signUpState.verifications.verifyEmailCode).toHaveBeenCalledWith({ code: '424242' });
    expect(signUpState.password).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'new_password', email: EMAIL, purpose: 'sign_up' },
    });
  });

  it('opens the session once the password completes the account', async () => {
    signUpState.unverifiedFields = [];
    signUpState.verifications.emailAddress.status = 'verified';
    signUpState.password.mockImplementation(async () => {
      signUpState.missingFields = [];
      signUpState.status = 'complete';
      return ok;
    });

    const result = await client().current.submitNewPassword(PASSWORD, 'sign_up');

    expect(signUpState.password).toHaveBeenCalledWith({ password: PASSWORD });
    expect(signInState.resetPasswordEmailCode.submitPassword).not.toHaveBeenCalled();
    expect(signUpState.finalize).toHaveBeenCalled();
    expect(result).toEqual({ status: 'complete' });
  });

  it('will not set a password on a sign-up whose address is still unproven', async () => {
    const result = await client().current.submitNewPassword(PASSWORD, 'sign_up');

    expect(signUpState.password).not.toHaveBeenCalled();
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signUpState.verifications.sendEmailCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'sign_up', methods: [] },
    });
  });

  it('keeps a password the provider refuses on the field, with the rule it broke', async () => {
    signUpState.verifications.emailAddress.status = 'verified';
    signUpState.password.mockResolvedValue({
      error: {
        code: 'api_response_error',
        errors: [
          {
            code: 'form_password_length_too_short',
            longMessage: 'Passwords must be 8 characters or more.',
            meta: { paramName: 'password' },
          },
        ],
      },
    });

    const result = await client().current.submitNewPassword('short', 'sign_up');

    expect(result).toEqual({
      status: 'failed',
      kind: 'unexpected',
      message: 'Passwords must be 8 characters or more.',
      field: 'password',
    });
    expect(signUpState.verifications.sendEmailCode).not.toHaveBeenCalled();
  });

  it('tells the person how to make a password the provider calls too weak stronger', async () => {
    signUpState.verifications.emailAddress.status = 'verified';
    signUpState.password.mockResolvedValue({
      error: {
        code: 'api_response_error',
        errors: [
          {
            code: 'form_password_not_strong_enough',
            longMessage: 'Given password is not strong enough.',
            meta: {
              paramName: 'password',
              zxcvbn: {
                suggestions: [
                  { code: 'useWords', message: 'Use multiple words, but avoid common phrases.' },
                  { code: 'sequences', message: 'Avoid common character sequences.' },
                ],
              },
            },
          },
        ],
      },
    });

    const result = await client().current.submitNewPassword('password1', 'sign_up');

    expect(result).toEqual({
      status: 'failed',
      kind: 'unexpected',
      message:
        'Given password is not strong enough. Use multiple words, but avoid common phrases. Avoid common character sequences.',
      field: 'password',
    });
    expect(signUpState.finalize).not.toHaveBeenCalled();
  });
});

describe('sign-up on an identity instance that does not require a verified email', () => {
  const PASSWORD = 'a long passphrase';

  beforeEach(() => {
    noAccountUsesTheAddress();
    signUpState.missingFields = ['password'];
    signUpState.unverifiedFields = [];
    signUpState.password.mockImplementation(async () => {
      signUpState.missingFields = [];
      signUpState.status = 'complete';
      return ok;
    });
    signUpState.verifications.verifyEmailCode.mockImplementation(async () => {
      signUpState.verifications.emailAddress.status = 'verified';
      return ok;
    });
  });

  it('proves the address with the emailed code before the password can complete the account', async () => {
    const started = await client().current.startWithEmail(EMAIL);
    expect(started).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'sign_up', methods: [] },
    });

    const proven = await client().current.submitCode('424242', 'sign_up');
    expect(proven).toEqual({
      status: 'next',
      step: { kind: 'new_password', email: EMAIL, purpose: 'sign_up' },
    });

    const finished = await client().current.submitNewPassword(PASSWORD, 'sign_up');
    expect(finished).toEqual({ status: 'complete' });

    const verified = signUpState.verifications.verifyEmailCode.mock.invocationCallOrder[0];
    expect(verified).toBeLessThan(signUpState.password.mock.invocationCallOrder[0]!);
    expect(verified).toBeLessThan(signUpState.finalize.mock.invocationCallOrder[0]!);
  });
});

describe('sign-up when the identity provider needs no password', () => {
  beforeEach(() => {
    noAccountUsesTheAddress();
  });

  it('emails the code after the address and opens the session after the code', async () => {
    const started = await client().current.startWithEmail(EMAIL);
    expect(started).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'sign_up', methods: [] },
    });

    signUpState.verifications.verifyEmailCode.mockImplementation(async () => {
      signUpState.unverifiedFields = [];
      signUpState.verifications.emailAddress.status = 'verified';
      signUpState.status = 'complete';
      return ok;
    });
    const finished = await client().current.submitCode('424242', 'sign_up');

    expect(finished).toEqual({ status: 'complete' });
    expect(signUpState.finalize).toHaveBeenCalled();
    expect(signUpState.password).not.toHaveBeenCalled();
  });

  it('names a requirement this page cannot collect instead of a generic failure', async () => {
    signUpState.missingFields = ['first_name'];

    const result = await client().current.startWithEmail(EMAIL);

    expect(result).toMatchObject({ status: 'failed', kind: 'unexpected' });
    expect(result.status === 'failed' ? result.message : '').toContain('first name');
    expect(result.status === 'failed' ? result.message : '').not.toBe(
      AUTH_ERROR_SOURCE_COPY.unexpected.message,
    );
    expect(signUpState.verifications.sendEmailCode).not.toHaveBeenCalled();
  });
});

describe('sign-up when the identity provider needs no password and does not verify the address', () => {
  const UNPROVEN_SESSION = 'sess_unproven';
  const UNCONFIRMED = `Your account for ${EMAIL} was created, but we could not confirm the address, so we did not sign you in. Contact support to finish setting it up.`;
  const removeSession = vi.fn();

  beforeEach(() => {
    noAccountUsesTheAddress();
    removeSession.mockReset().mockResolvedValue({});
    clerkState.client.sessions = [{ id: UNPROVEN_SESSION, remove: removeSession }];
    signUpState.create.mockImplementation(async () => {
      signUpState.status = 'complete';
      signUpState.createdSessionId = UNPROVEN_SESSION;
      return ok;
    });
    signInState.create.mockImplementation(async () => {
      signInState.supportedFirstFactors = [{ strategy: 'email_code' }];
      return ok;
    });
  });

  it('withholds the session the sign-up opened and emails a code to the address instead', async () => {
    const result = await client().current.startWithEmail(EMAIL);

    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.finalize).not.toHaveBeenCalled();
    expect(removeSession).toHaveBeenCalledTimes(1);
    expect(signInState.create).toHaveBeenCalledWith({ identifier: EMAIL });
    expect(removeSession.mock.invocationCallOrder[0]).toBeLessThan(
      signInState.create.mock.invocationCallOrder[1]!,
    );
    expect(signInState.emailCode.sendCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'sign_in', methods: ['email_code'] },
    });
  });

  it('opens a session only after the emailed code proves the address', async () => {
    const started = await client().current.startWithEmail(EMAIL);
    expect(started).toMatchObject({ status: 'next', step: { kind: 'code', purpose: 'sign_in' } });

    signInState.emailCode.verifyCode.mockImplementation(async () => {
      signInState.status = 'complete';
      return ok;
    });
    const finished = await client().current.submitCode('424242', 'sign_in');

    expect(finished).toEqual({ status: 'complete' });
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.emailCode.verifyCode).toHaveBeenCalledWith({ code: '424242' });
    expect(signInState.emailCode.verifyCode.mock.invocationCallOrder[0]).toBeLessThan(
      signInState.finalize.mock.invocationCallOrder[0]!,
    );
  });

  it('names the address it could not confirm rather than opening the account', async () => {
    signInState.create.mockResolvedValue({
      error: {
        code: 'api_response_error',
        errors: [{ code: 'form_identifier_not_found', meta: { paramName: 'identifier' } }],
      },
    });

    const result = await client().current.startWithEmail(EMAIL);

    expect(result).toMatchObject({ status: 'failed' });
    const message = result.status === 'failed' ? result.message : '';
    expect(message).toContain(EMAIL);
    expect(message).not.toBe(AUTH_ERROR_SOURCE_COPY.identifier_not_found.message);
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.finalize).not.toHaveBeenCalled();
  });

  it('says the account was created but not signed in when the confirming sign-in cannot start', async () => {
    signInState.create.mockResolvedValueOnce({
      error: { code: 'api_response_error', errors: [{ code: 'unexpected_error' }] },
    });

    const result = await client().current.startWithEmail(EMAIL);

    expect(result).toMatchObject({ status: 'failed', message: UNCONFIRMED });
    expect(removeSession).toHaveBeenCalledTimes(1);
    expect(signInState.emailCode.sendCode).not.toHaveBeenCalled();
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.finalize).not.toHaveBeenCalled();
  });

  it('signs the client out on this page when the session the sign-up opened cannot be removed', async () => {
    removeSession.mockRejectedValueOnce(new Error('session removal failed'));

    const result = await client().current.startWithEmail(EMAIL);

    expect(clerkState.client.removeSessions).toHaveBeenCalledTimes(1);
    expect(clerkState.redirectWithAuth).not.toHaveBeenCalled();
    expect(clerkState.client.sessions).toEqual([]);
    expect(result).toMatchObject({ status: 'failed', message: UNCONFIRMED });
    expect(signInState.create).toHaveBeenCalledTimes(1);
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.finalize).not.toHaveBeenCalled();
  });

  it('still names the address when the connection drops while that session is removed', async () => {
    vi.useFakeTimers();
    removeSession.mockRejectedValue(new Error('Failed to fetch'));
    clerkState.client.removeSessions.mockRejectedValue(new Error('Failed to fetch'));

    const started = client().current.startWithEmail(EMAIL);
    await vi.advanceTimersByTimeAsync(30_000);
    vi.useRealTimers();

    expect(await started).toMatchObject({ status: 'failed', message: UNCONFIRMED });
    expect(signInState.create).toHaveBeenCalledTimes(1);
    expect(signInState.finalize).not.toHaveBeenCalled();
  });

  it('signs the client out on this page when the session the sign-up opened is not one it lists', async () => {
    const removeOther = vi.fn().mockResolvedValue({});
    clerkState.client.sessions = [{ id: 'sess_someone_else', remove: removeOther }];

    const result = await client().current.startWithEmail(EMAIL);

    expect(removeOther).not.toHaveBeenCalled();
    expect(clerkState.client.removeSessions).toHaveBeenCalledTimes(1);
    expect(clerkState.redirectWithAuth).not.toHaveBeenCalled();
    expect(clerkState.client.sessions).toEqual([]);
    expect(clerkState.client.removeSessions.mock.invocationCallOrder[0]).toBeLessThan(
      signInState.create.mock.invocationCallOrder[1]!,
    );
    expect(result).toMatchObject({ status: 'next', step: { kind: 'code', purpose: 'sign_in' } });
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.finalize).not.toHaveBeenCalled();
  });

  it('starts no confirming sign-in when that sign-out fails', async () => {
    clerkState.client.sessions = [{ id: 'sess_someone_else', remove: vi.fn() }];
    clerkState.client.removeSessions.mockRejectedValueOnce(new Error('sign-out failed'));

    const result = await client().current.startWithEmail(EMAIL);

    expect(clerkState.client.removeSessions).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: 'failed', message: UNCONFIRMED });
    expect(signInState.create).toHaveBeenCalledTimes(1);
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.finalize).not.toHaveBeenCalled();
  });

  it('says the confirming code was not sent when sending it fails', async () => {
    signInState.emailCode.sendCode.mockResolvedValueOnce({
      error: { code: 'api_response_error', errors: [{ code: 'unexpected_error' }] },
    });

    const result = await client().current.startWithEmail(EMAIL);

    expect(signInState.emailCode.sendCode).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: 'failed',
      message: `Your account for ${EMAIL} was created, but we could not send the code that confirms the address, so we did not sign you in. Contact support to finish setting it up.`,
    });
    expect(clerkState.client.removeSessions).not.toHaveBeenCalled();
    expect(signUpState.finalize).not.toHaveBeenCalled();
    expect(signInState.finalize).not.toHaveBeenCalled();
  });
});

describe('password sign-in from a device the account has not used', () => {
  beforeEach(() => {
    signInState.supportedFirstFactors = [{ strategy: 'password' }, { strategy: 'email_code' }];
  });

  it('verifies the device with an emailed code when that is the only second factor offered', async () => {
    signInState.status = 'needs_second_factor';
    signInState.supportedSecondFactors = [{ strategy: 'email_code' }];

    const result = await client().current.submitPassword('secret');

    expect(signInState.mfa.sendEmailCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'device', methods: [] },
    });
  });

  it('names the address the device code went to rather than the one typed', async () => {
    signInState.identifier = 'second@example.com';
    signInState.status = 'needs_client_trust';
    signInState.supportedSecondFactors = [
      { strategy: 'email_code', safeIdentifier: 'p*****@example.com' },
    ];

    const result = await client().current.submitPassword('secret');

    expect(signInState.mfa.sendEmailCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: 'p*****@example.com', purpose: 'device', methods: [] },
    });
  });

  it('verifies the device when the provider asks for client trust', async () => {
    signInState.status = 'needs_client_trust';
    signInState.supportedSecondFactors = [{ strategy: 'email_code' }];

    const result = await client().current.submitPassword('secret');

    expect(signInState.mfa.sendEmailCode).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: { kind: 'code', email: EMAIL, purpose: 'device', methods: [] },
    });
  });

  it('keeps an authenticator ahead of an emailed code the account also offers', async () => {
    signInState.status = 'needs_second_factor';
    signInState.supportedSecondFactors = [{ strategy: 'email_code' }, { strategy: 'totp' }];

    const result = await client().current.submitPassword('secret');

    expect(signInState.mfa.sendEmailCode).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: {
        kind: 'second_factor',
        factor: { kind: 'authenticator', label: 'Authenticator code', hint: null },
        alternatives: [],
      },
    });
  });

  it('keeps an authenticator ahead of an emailed code when the provider asks for client trust', async () => {
    signInState.status = 'needs_client_trust';
    signInState.supportedSecondFactors = [{ strategy: 'email_code' }, { strategy: 'totp' }];

    const result = await client().current.submitPassword('secret');

    expect(signInState.mfa.sendEmailCode).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'next',
      step: {
        kind: 'second_factor',
        factor: { kind: 'authenticator', label: 'Authenticator code', hint: null },
        alternatives: [],
      },
    });
  });

  it('checks the device code and opens the session', async () => {
    signInState.mfa.verifyEmailCode.mockImplementation(async () => {
      signInState.status = 'complete';
      return ok;
    });

    const result = await client().current.submitCode('424242', 'device');

    expect(signInState.mfa.verifyEmailCode).toHaveBeenCalledWith({ code: '424242' });
    expect(signInState.emailCode.verifyCode).not.toHaveBeenCalled();
    expect(signInState.finalize).toHaveBeenCalled();
    expect(result).toEqual({ status: 'complete' });
  });

  it('sends a fresh device code through the second factor', async () => {
    const result = await client().current.resendCode('device');

    expect(signInState.mfa.sendEmailCode).toHaveBeenCalled();
    expect(signInState.emailCode.sendCode).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'sent' });
  });

  it.each(['sign_in', 'sign_up', 'reset', 'device'] as const)(
    'answers a %s resend as sent, never as a finished sign-in',
    async (purpose) => {
      const result = await client().current.resendCode(purpose);

      expect(result).toEqual({ status: 'sent' });
      expect(signInState.finalize).not.toHaveBeenCalled();
      expect(signUpState.finalize).not.toHaveBeenCalled();
    },
  );
});

describe('a retry after the code was accepted but the session did not open', () => {
  const OFFLINE = { error: new TypeError('Failed to fetch') };
  const SPENT = {
    error: { code: 'api_response_error', errors: [{ code: 'verification_already_verified' }] },
  };
  const INCORRECT = {
    error: {
      code: 'api_response_error',
      errors: [{ code: 'form_code_incorrect', meta: { paramName: 'code' } }],
    },
  };

  it('opens the sign-up session without sending the accepted code again', async () => {
    signUpState.verifications.verifyEmailCode
      .mockImplementationOnce(async () => {
        signUpState.verifications.emailAddress.status = 'verified';
        signUpState.status = 'complete';
        return ok;
      })
      .mockResolvedValue(SPENT);
    signUpState.finalize.mockResolvedValueOnce(OFFLINE);

    const first = await client().current.submitCode('424242', 'sign_up');
    expect(first).toMatchObject({ status: 'failed', kind: 'network_unreachable' });

    const retried = await client().current.submitCode('424242', 'sign_up');

    expect(retried).toEqual({ status: 'complete' });
    expect(signUpState.verifications.verifyEmailCode).toHaveBeenCalledTimes(1);
    expect(signUpState.finalize).toHaveBeenCalledTimes(2);
  });

  it('opens the sign-in session without sending the accepted code again', async () => {
    signInState.emailCode.verifyCode
      .mockImplementationOnce(async () => {
        signInState.status = 'complete';
        return ok;
      })
      .mockResolvedValue(SPENT);
    signInState.finalize.mockResolvedValueOnce(OFFLINE);

    const first = await client().current.submitCode('424242', 'sign_in');
    expect(first).toMatchObject({ status: 'failed', kind: 'network_unreachable' });

    const retried = await client().current.submitCode('424242', 'sign_in');

    expect(retried).toEqual({ status: 'complete' });
    expect(signInState.emailCode.verifyCode).toHaveBeenCalledTimes(1);
    expect(signInState.finalize).toHaveBeenCalledTimes(2);
  });

  it('opens the session after a device code without sending it again', async () => {
    signInState.status = 'needs_client_trust';
    signInState.mfa.verifyEmailCode
      .mockImplementationOnce(async () => {
        signInState.status = 'complete';
        return ok;
      })
      .mockResolvedValue(SPENT);
    signInState.finalize.mockResolvedValueOnce(OFFLINE);

    const first = await client().current.submitCode('424242', 'device');
    expect(first).toMatchObject({ status: 'failed', kind: 'network_unreachable' });

    const retried = await client().current.submitCode('424242', 'device');

    expect(retried).toEqual({ status: 'complete' });
    expect(signInState.mfa.verifyEmailCode).toHaveBeenCalledTimes(1);
    expect(signInState.finalize).toHaveBeenCalledTimes(2);
  });

  it('asks for the second factor when the accepted code was only the first one', async () => {
    signInState.emailCode.verifyCode
      .mockImplementationOnce(async () => {
        signInState.status = 'needs_second_factor';
        signInState.supportedSecondFactors = [{ strategy: 'totp' }];
        return ok;
      })
      .mockResolvedValue(SPENT);

    const first = await client().current.submitCode('424242', 'sign_in');
    const again = await client().current.submitCode('424242', 'sign_in');

    expect(first).toEqual(again);
    expect(again).toEqual({
      status: 'next',
      step: {
        kind: 'second_factor',
        factor: { kind: 'authenticator', label: 'Authenticator code', hint: null },
        alternatives: [],
      },
    });
    expect(signInState.emailCode.verifyCode).toHaveBeenCalledTimes(1);
  });

  it('still checks a code the provider refused, since nothing was accepted yet', async () => {
    signInState.emailCode.verifyCode
      .mockResolvedValueOnce(INCORRECT)
      .mockImplementationOnce(async () => {
        signInState.status = 'complete';
        return ok;
      });

    const refused = await client().current.submitCode('111111', 'sign_in');
    const accepted = await client().current.submitCode('424242', 'sign_in');

    expect(refused).toMatchObject({ status: 'failed', kind: 'code_incorrect', field: 'code' });
    expect(accepted).toEqual({ status: 'complete' });
    expect(signInState.emailCode.verifyCode).toHaveBeenCalledTimes(2);
  });
});

afterEach(() => {
  delete window.agiHost;
});

describe('desktop identity handoff', () => {
  it.each(['google', 'github', 'microsoft', 'apple'] as const)(
    'opens %s sign-in through the native browser broker',
    async (provider) => {
      window.agiHost = hostBridgeStub();
      expect(await client().current.startProvider(provider)).toEqual({
        status: 'redirecting',
        phase: 'browser',
      });
      expect(browserSignIn.begin).toHaveBeenCalledOnce();
      expect(signInState.sso).not.toHaveBeenCalled();
      expect(signUpState.sso).not.toHaveBeenCalled();
    },
  );

  it('keeps desktop sign-up in the same first-party browser handoff', async () => {
    window.agiHost = hostBridgeStub();
    expect(await client().current.startProvider('google')).toEqual({
      status: 'redirecting',
      phase: 'browser',
    });
    expect(signUpState.sso).not.toHaveBeenCalled();
  });

  it('does not navigate inside the window after a failed browser launch', async () => {
    window.agiHost = hostBridgeStub();
    browserSignIn.begin.mockResolvedValue(false);
    expect(await client().current.startProvider('google')).toMatchObject({
      status: 'failed',
    });
    expect(signInState.sso).not.toHaveBeenCalled();
  });

  it('invalidates pending native sign-in before resetting the local form', async () => {
    window.agiHost = hostBridgeStub();
    await client().current.restart();
    expect(browserSignIn.cancel).toHaveBeenCalledOnce();
    expect(signInState.reset).toHaveBeenCalledOnce();
    expect(browserSignIn.cancel.mock.invocationCallOrder[0]).toBeLessThan(
      signInState.reset.mock.invocationCallOrder[0]!,
    );
  });

  it('does not reset the form while cancellation is unconfirmed', async () => {
    window.agiHost = hostBridgeStub();
    browserSignIn.cancel.mockResolvedValue(false);
    await client().current.restart();
    expect(signInState.reset).not.toHaveBeenCalled();
  });
});

it('offers an update instead of starting uncancellable browser sign-in on an older Desktop', async () => {
  window.agiHost = hostBridgeStub({ browserSignIn: undefined });
  expect(await client().current.startProvider('google')).toMatchObject({
    status: 'failed',
    message: expect.stringContaining(`Update ${PRODUCT_NAMES.desktop}`),
  });
  expect(browserSignIn.begin).not.toHaveBeenCalled();
  expect(signInState.sso).not.toHaveBeenCalled();
  await client().current.restart();
  expect(browserSignIn.cancel).not.toHaveBeenCalled();
  expect(signInState.reset).toHaveBeenCalledOnce();
});

describe('a refused second factor', () => {
  const WRONG_CODE = {
    error: { errors: [{ code: 'form_code_incorrect', meta: { paramName: 'code' } }] },
  };

  it.each([
    ['authenticator', () => signInState.mfa.verifyTOTP, 'authenticator app'],
    ['text_message', () => signInState.mfa.verifyPhoneCode, 'text message'],
    ['email', () => signInState.mfa.verifyEmailCode, 'emailed you'],
    ['backup_code', () => signInState.mfa.verifyBackupCode, 'backup code'],
  ] as const)('names where the %s code comes from', async (kind, verify, named) => {
    verify().mockResolvedValueOnce(WRONG_CODE);

    const result = await client().current.submitSecondFactor('000000', {
      kind,
      label: 'Code',
      hint: null,
    });

    expect(result).toMatchObject({
      status: 'failed',
      kind: 'code_incorrect',
      field: 'code',
      message: SECOND_FACTOR_REFUSED_COPY.en[kind],
    });
    expect(SECOND_FACTOR_REFUSED_COPY.en[kind]).toContain(named);
  });

  it('keeps the words of a failure that is not a wrong code', async () => {
    signInState.mfa.verifyTOTP.mockResolvedValueOnce({ error: { code: 'network_error' } });

    const result = await client().current.submitSecondFactor('000000', {
      kind: 'authenticator',
      label: 'Code',
      hint: null,
    });

    expect(result).toMatchObject({
      kind: 'network_unreachable',
      message: AUTH_ERROR_SOURCE_COPY.network_unreachable.message,
    });
  });
});

describe('a request that never reached the identity service', () => {
  const UNREACHED = { error: { code: 'network_error', message: 'Failed to fetch' } };

  it.each([
    ['password', () => signInState.password, () => client().current.submitPassword('secret')],
    [
      'email code request',
      () => signInState.emailCode.sendCode,
      () => client().current.startMethod('email_code'),
    ],
    ['resend', () => signInState.emailCode.sendCode, () => client().current.resendCode('sign_in')],
    [
      'code',
      () => signInState.emailCode.verifyCode,
      () => client().current.submitCode('123456', 'sign_in'),
    ],
  ] as const)('says so for the %s', async (_name, call, attempt) => {
    call().mockResolvedValueOnce(UNREACHED);

    await expect(attempt()).resolves.toMatchObject({
      status: 'failed',
      kind: 'network_unreachable',
      message: AUTH_ERROR_SOURCE_COPY.network_unreachable.message,
    });
  });
});

describe('a password reset ends the sign-ins the provider does not know about', () => {
  const RESET_PATH = PASSWORD_RESET_PATH;
  const events: string[] = [];
  const answers: number[] = [];

  beforeEach(() => {
    clearCsrfToken();
    events.length = 0;
    answers.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === '/api/csrf') {
          return Response.json({ token: 'csrf-1', expiresIn: 3_600_000 });
        }
        events.push(String(input));
        return new Response(null, { status: answers.shift() ?? 200 });
      }),
    );
    signInState.finalize.mockImplementation(
      async ({
        navigate,
      }: {
        navigate: (params: { decorateUrl: (url: string) => string }) => unknown;
      }) => {
        await navigate({
          decorateUrl: (url) => {
            events.push(`navigate ${url}`);
            return NAVIGABLE_HASH;
          },
        });
        return ok;
      },
    );
    signInState.resetPasswordEmailCode.submitPassword.mockImplementation(async () => {
      signInState.status = 'complete';
      return ok;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfToken();
  });

  it('ends them once the new session is active and before the page moves on', async () => {
    const result = await client().current.submitNewPassword('a new password', 'reset');

    expect(result).toEqual({ status: 'complete' });
    expect(events).toEqual([RESET_PATH, `navigate ${REDIRECTS.signInCompleteUrl}`]);
  });

  it('still ends them when the reset finishes behind a second factor', async () => {
    signInState.resetPasswordEmailCode.submitPassword.mockImplementation(async () => {
      signInState.status = 'needs_second_factor';
      signInState.supportedSecondFactors = [{ strategy: 'totp' }];
      return ok;
    });
    signInState.mfa.verifyTOTP.mockImplementation(async () => {
      signInState.status = 'complete';
      return ok;
    });
    const flow = client();

    await flow.current.submitNewPassword('a new password', 'reset');
    expect(events).toEqual([]);
    await flow.current.submitSecondFactor('123456', {
      kind: 'authenticator',
      label: 'Authenticator code',
      hint: null,
    });

    expect(events).toEqual([RESET_PATH, `navigate ${REDIRECTS.signInCompleteUrl}`]);
  });

  it('stays on the page with a message when they could not be ended, and finishes on the next try', async () => {
    answers.push(503);
    const flow = client();

    const failed = await flow.current.submitNewPassword('a new password', 'reset');

    expect(failed).toMatchObject({
      status: 'failed',
      message: expect.stringContaining('Your password was changed'),
    });
    expect(events).toEqual([RESET_PATH]);

    await expect(flow.current.submitNewPassword('a new password', 'reset')).resolves.toEqual({
      status: 'complete',
    });
    expect(signInState.resetPasswordEmailCode.submitPassword).toHaveBeenCalledOnce();
    expect(signInState.finalize).toHaveBeenCalledOnce();
    expect(events).toEqual([RESET_PATH, RESET_PATH, `navigate ${REDIRECTS.signInCompleteUrl}`]);
  });

  it('leaves an ordinary sign-in alone', async () => {
    signInState.password.mockImplementation(async () => {
      signInState.status = 'complete';
      return ok;
    });

    await client().current.submitPassword('secret');

    expect(events).toEqual([`navigate ${REDIRECTS.signInCompleteUrl}`]);
  });
});
