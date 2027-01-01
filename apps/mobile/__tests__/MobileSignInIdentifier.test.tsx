import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

type Factor = { strategy: string };
interface MockAttempt {
  status: string;
  supportedFirstFactors: Factor[];
  create: jest.Mock;
  password: jest.Mock;
  reset: jest.Mock;
  finalize: jest.Mock;
  emailCode: { sendCode: jest.Mock; verifyCode: jest.Mock };
}

let mockAttempt: MockAttempt;

function makeAttempt(factors: Factor[]): MockAttempt {
  return {
    status: 'needs_first_factor',
    supportedFirstFactors: factors,
    create: jest.fn(),
    password: jest.fn().mockResolvedValue({ error: null }),
    reset: jest.fn().mockResolvedValue({ error: null }),
    finalize: jest.fn().mockResolvedValue({ error: null }),
    emailCode: {
      sendCode: jest.fn().mockResolvedValue({ error: null }),
      verifyCode: jest.fn().mockResolvedValue({ error: null }),
    },
  };
}

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@clerk/expo', () => ({
  useClerk: () => ({}),
  useSignIn: () => ({ signIn: mockAttempt, fetchStatus: 'idle' }),
}));
jest.mock('@clerk/expo/apple', () => ({
  useSignInWithApple: () => ({ startAppleAuthenticationFlow: jest.fn() }),
}));
jest.mock('@clerk/expo/experimental', () => ({
  useSSO: () => ({ startSSOFlow: jest.fn() }),
}));
jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  AppleAuthenticationButton: () => null,
  AppleAuthenticationButtonType: { CONTINUE: 0 },
  AppleAuthenticationButtonStyle: { WHITE: 0, BLACK: 1 },
}));
jest.mock('expo-linking', () => ({ createURL: jest.fn(() => 'agiworkforce://login') }));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock('@/lib/safeOpenURL', () => ({ openUntrustedUrlInAppBrowser: jest.fn() }));

import { MobileSignIn } from '../src/features/auth/components/MobileSignIn';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

function renderSignIn() {
  return render(<MobileSignIn onNativeFallback={jest.fn()} onSignUp={jest.fn()} />);
}

describe('sign-in names the account the admitted attempt belongs to', () => {
  it('keeps the password step on the account whose attempt was created', async () => {
    mockAttempt = makeAttempt([{ strategy: 'password' }]);
    const pending = deferred<{ error: null }>();
    mockAttempt.create.mockReturnValue(pending.promise);
    renderSignIn();

    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'a@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'b@example.com');
    await act(async () => {
      pending.resolve({ error: null });
      await pending.promise;
    });

    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-password')).toBeTruthy());
    expect(mockAttempt.create).toHaveBeenCalledWith({ identifier: 'a@example.com' });
    expect(screen.getByText('a@example.com')).toBeTruthy();
    expect(screen.queryByText('b@example.com')).toBeNull();
  });

  it('keeps the code instructions on the account whose attempt was created', async () => {
    mockAttempt = makeAttempt([{ strategy: 'email_code' }]);
    const pending = deferred<{ error: null }>();
    mockAttempt.create.mockReturnValue(pending.promise);
    renderSignIn();

    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'a@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'b@example.com');
    await act(async () => {
      pending.resolve({ error: null });
      await pending.promise;
    });

    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-code')).toBeTruthy());
    expect(screen.getByText('Enter the code sent to a@example.com.')).toBeTruthy();
    expect(screen.queryByText(/b@example\.com/)).toBeNull();
  });
});

describe('the code and password fields', () => {
  async function reachStep(factors: Factor[], testID: string) {
    mockAttempt = makeAttempt(factors);
    mockAttempt.create.mockResolvedValue({ error: null });
    renderSignIn();
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'a@example.com');
    await act(async () => {
      fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    });
    await waitFor(() => expect(screen.getByTestId(testID)).toBeTruthy());
  }

  it('labels and focuses the code field and sends a pasted code once it is whole', async () => {
    await reachStep([{ strategy: 'email_code' }], 'mobile-sign-in-code');
    expect(screen.getByText('Verification code')).toBeTruthy();
    expect(screen.getByTestId('mobile-sign-in-code').props.autoFocus).toBe(true);

    await act(async () => {
      fireEvent.changeText(screen.getByTestId('mobile-sign-in-code'), 'Your code: 424 242');
    });

    expect(screen.getByTestId('mobile-sign-in-code').props.value).toBe('424242');
    await waitFor(() =>
      expect(mockAttempt.emailCode.verifyCode).toHaveBeenCalledWith({ code: '424242' }),
    );
  });

  it.each([
    [
      'password',
      'mobile-sign-in-password',
      'mobile-sign-in-submit-password',
      'Enter your password.',
    ],
    [
      'email_code',
      'mobile-sign-in-code',
      'mobile-sign-in-submit-code',
      'Enter the code from your email.',
    ],
  ])('says that the %s is missing when Continue is tapped', async (strategy, field, next, says) => {
    await reachStep([{ strategy }], field);
    fireEvent.press(screen.getByTestId(next));
    await waitFor(() => expect(screen.getByText(says)).toBeTruthy());
    expect(mockAttempt.password).not.toHaveBeenCalled();
    expect(mockAttempt.emailCode.verifyCode).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByTestId(field), '1');
    expect(screen.queryByText(says)).toBeNull();
  });

  it('says that the email is missing when Continue is tapped', async () => {
    mockAttempt = makeAttempt([]);
    renderSignIn();
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    await waitFor(() => expect(screen.getByText('Enter your email address.')).toBeTruthy());
    expect(mockAttempt.create).not.toHaveBeenCalled();
  });

  it('does not send a partial code', async () => {
    await reachStep([{ strategy: 'email_code' }], 'mobile-sign-in-code');
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-code'), '4242');
    expect(mockAttempt.emailCode.verifyCode).not.toHaveBeenCalled();
  });

  it('labels the password field and lets the person show what they typed', async () => {
    await reachStep([{ strategy: 'password' }], 'mobile-sign-in-password');
    expect(screen.getByText('Password')).toBeTruthy();
    expect(screen.getByTestId('mobile-sign-in-password').props.secureTextEntry).toBe(true);

    fireEvent.press(screen.getByLabelText('Show password'));
    expect(screen.getByTestId('mobile-sign-in-password').props.secureTextEntry).toBe(false);
    expect(screen.getByLabelText('Hide password')).toBeTruthy();
  });
});
