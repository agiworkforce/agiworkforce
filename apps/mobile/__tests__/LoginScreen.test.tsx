/* eslint-disable @typescript-eslint/no-require-imports */
import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, Platform, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockReplace = jest.fn();
const mockClerkSetActive = jest.fn(async () => undefined);
let mockSessionId: string | null = null;
const mockUseAuth = jest.fn(() => ({
  isLoaded: true,
  isSignedIn: mockIsSignedIn,
  userId: mockUserId,
  sessionId: mockSessionId,
}));
const mockSignUpCreate = jest.fn(
  async (): Promise<{ error: { message: string; code?: string } | null }> => ({
    error: null,
  }),
);
const mockSendEmailCode = jest.fn(async (): Promise<{ error: { message: string } | null }> => ({
  error: null,
}));
const mockVerifyEmailCode = jest.fn(async () => ({ error: null }));
const mockFinalizeSignUp = jest.fn(async () => ({ error: null }));
const mockResetSignUp = jest.fn(async () => ({ error: null }));
const mockSignUpPassword = jest.fn(
  async (_params: {
    password: string;
  }): Promise<{ error: { code: string; message: string } | null }> => ({
    error: null,
  }),
);
const mockSignInCreate = jest.fn(
  async (): Promise<{ error: { message: string; code?: string } | null }> => ({ error: null }),
);
const mockSignInPassword = jest.fn(async () => ({ error: null }));
const mockSignInSendCode = jest.fn(async () => ({ error: null }));
const mockSignInVerifyCode = jest.fn(async () => ({ error: null }));
const mockFinalizeSignIn = jest.fn(async () => ({ error: null }));
const mockResetSignIn = jest.fn(async () => ({ error: null }));
const mockSignInMfaSendEmailCode = jest.fn(async () => ({ error: null }));
const mockSignInMfaVerifyEmailCode = jest.fn(
  async (): Promise<{ error: { message: string; code?: string } | null }> => ({ error: null }),
);
const mockSignIn = {
  status: 'needs_identifier',
  supportedFirstFactors: [] as { strategy: string }[],
  supportedSecondFactors: [] as { strategy: string; safeIdentifier?: string }[],
  create: mockSignInCreate,
  password: mockSignInPassword,
  emailCode: { sendCode: mockSignInSendCode, verifyCode: mockSignInVerifyCode },
  mfa: { sendEmailCode: mockSignInMfaSendEmailCode, verifyEmailCode: mockSignInMfaVerifyEmailCode },
  finalize: mockFinalizeSignIn,
  reset: mockResetSignIn,
};
let mockConfigPlugins: unknown[] = ['expo-apple-authentication'];
let mockSSOResult: {
  createdSessionId: string | null;
  authSessionResult: { type: string } | null;
  signIn?: { existingSession?: { sessionId: string } | null };
  signUp?: { existingSession?: { sessionId: string } | null };
} = { createdSessionId: null, authSessionResult: null };
const mockStartSSOFlow = jest.fn(async () => mockSSOResult);
const mockStartAppleAuthenticationFlow = jest.fn(
  async (): Promise<{
    createdSessionId: string | null;
    setActive: jest.Mock | undefined;
    signIn?: { id?: string | null; status?: string | null };
    signUp?: { id?: string | null; status?: string | null };
  }> => ({
    createdSessionId: null,
    setActive: undefined,
  }),
);
const mockAppleAvailable = jest.fn(async () => true);
const mockSignUp = {
  status: 'missing_requirements',
  missingFields: [] as string[],
  create: mockSignUpCreate,
  password: mockSignUpPassword,
  verifications: { sendEmailCode: mockSendEmailCode, verifyEmailCode: mockVerifyEmailCode },
  finalize: mockFinalizeSignUp,
  reset: mockResetSignUp,
};
let mockSearchParams: { postAuthIntent?: string | string[] } = {};

let lastAuthViewProps: { mode?: string; isDismissible?: boolean; onDismiss?: () => void } = {};
let mockIsSignedIn = false;
let mockUserId: string | null = null;
let mockClerkInstance: unknown = null;

function clerkSignedInAs(userId: string, email: string) {
  const session = {
    id: `session-${userId}`,
    status: 'active',
    user: { id: userId, primaryEmailAddress: { emailAddress: email } },
  };
  return { session, client: { signedInSessions: [session] } };
}
let mockAgeGateConfirmed = true;

jest.mock('@/src/features/auth/services/ageGate', () => ({
  ...jest.requireActual('@/src/features/auth/services/ageGate'),
  isAgeGateConfirmed: () => mockAgeGateConfirmed,
}));

jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
    Redirect: ({ href }: { href: string }) => <Text>Redirect:{href}</Text>,
    useLocalSearchParams: () => mockSearchParams,
    useRouter: () => ({ replace: mockReplace }),
  };
});

jest.mock('@/lib/v1FeatureFlags', () => ({
  FEATURES: { auth: true },
}));

jest.mock('expo-linking', () => ({
  createURL: (path: string, options?: { queryParams?: Record<string, string> }) => {
    const base = `agiworkforce:///${path.replace(/^\//, '')}`;
    const query = new URLSearchParams(options?.queryParams).toString();
    return query ? `${base}?${query}` : base;
  },
}));

jest.mock('@clerk/expo', () => ({
  useAuth: (options?: { treatPendingAsSignedOut?: boolean }) => mockUseAuth(options),
  useClerk: () => ({ setActive: mockClerkSetActive }),
  getClerkInstance: () => mockClerkInstance,
  useSignUp: () => ({ signUp: mockSignUp, fetchStatus: 'idle' }),
  useSignIn: () => ({ signIn: mockSignIn, fetchStatus: 'idle' }),
}));

jest.mock('@clerk/expo/experimental', () => ({
  useSSO: () => ({ startSSOFlow: mockStartSSOFlow }),
}));

jest.mock('expo-constants', () => {
  const actual = jest.requireActual('expo-constants');
  const constants = Object.create(actual.default);
  Object.defineProperty(constants, 'expoConfig', {
    get: () => ({ ...actual.default.expoConfig, plugins: mockConfigPlugins }),
  });
  return { __esModule: true, ...actual, default: constants };
});

jest.mock('@clerk/expo/apple', () => ({
  useSignInWithApple: () => ({ startAppleAuthenticationFlow: mockStartAppleAuthenticationFlow }),
}));

jest.mock('expo-apple-authentication', () => {
  const { Text } = require('react-native');
  return {
    isAvailableAsync: () => mockAppleAvailable(),
    AppleAuthenticationButtonType: { CONTINUE: 1 },
    AppleAuthenticationButtonStyle: { WHITE: 0, BLACK: 2 },
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <Text testID="mock-apple-button" onPress={onPress}>
        Continue with Apple
      </Text>
    ),
  };
});

jest.mock('@clerk/expo/native-components', () => {
  const { Text } = require('react-native');
  return {
    AuthView: (props: { mode?: string; isDismissible?: boolean; onDismiss?: () => void }) => {
      lastAuthViewProps = props;
      return <Text>AuthView:{props.mode}</Text>;
    },
  };
});

jest.mock('@/src/ui/theme', () => {
  const tokens = jest.requireActual('../src/ui/theme/tokens');
  return {
    useThemeColors: () => tokens.colors,
    useTheme: () => ({ colors: tokens.colors, isDark: false }),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

import '../src/i18n';
import LoginScreen from '../app/(auth)/login';
import {
  clearEndedSessionNotice,
  oweSignInForEndedSession,
} from '../src/features/auth/services/endedSession';
import { markClerkSessionsLoggedOut } from '../src/features/auth/services/clerkSessionRecord';
import { useAuthStore } from '../src/features/auth/store';
import { useTermsAcceptanceStore } from '../src/features/auth/store/termsAcceptanceStore';
import { useAdultEligibilityStore } from '../src/features/auth/store/adultEligibilityStore';
import { FORM_COLUMN_MAX_WIDTH, contentColumn } from '../src/shared/layout/contentColumn';
import { ACCOUNT_AGE_REQUIREMENT_NOTICE } from '@agiworkforce/types';
import { useTierStore } from '../src/features/billing/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import {
  DEFAULT_LOCAL_MODEL_ID,
  getDefaultCloudModelIdForTier,
} from '../src/features/model-picker/service';
import { useModelStore } from '../src/features/model-picker/store';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { resetPostAuthDestinationToLocal } from '../src/features/auth/actions/postAuthIntent';
import {
  beginCloudPostAuthIntent,
  clearPostAuthIntent,
  CLOUD_CHAT_POST_AUTH_INTENT,
  peekPostAuthIntent,
  POST_AUTH_INTENT_PARAM,
} from '../src/features/auth/services/postAuthIntent';

function AlreadyLoadedAuthGuardHarness() {
  const [showAuthRoute, setShowAuthRoute] = useState(true);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);

  useEffect(() => {
    if (isClerkSignedIn) setShowAuthRoute(false);
  }, [isClerkSignedIn]);

  return showAuthRoute ? <LoginScreen /> : <Text testID="app-route">App</Text>;
}

describe('LoginScreen', () => {
  const originalProviderConfig = process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeGateConfirmed = true;
    mockIsSignedIn = false;
    mockUserId = null;
    mockSessionId = null;
    mockClerkInstance = null;
    clearEndedSessionNotice();
    mockSearchParams = {};
    clearPostAuthIntent();
    useWaitlistStore.getState().setCloudAccess(false);
    useTierStore.getState().setTier('free');
    useAuthStore.setState({
      isClerkLoaded: false,
      isClerkSignedIn: false,
      clerkUserId: null,
    });
    useTermsAcceptanceStore.getState().reset();
    useAdultEligibilityStore.getState().reset();
    resetPostAuthDestinationToLocal();
    lastAuthViewProps = {};
    mockSignUp.status = 'missing_requirements';
    mockSignUp.missingFields = [];
    mockSignIn.status = 'needs_identifier';
    mockSignIn.supportedFirstFactors = [];
    mockSignIn.supportedSecondFactors = [];
    mockConfigPlugins = ['expo-apple-authentication'];
    mockSSOResult = { createdSessionId: null, authSessionResult: null };
  });

  afterEach(() => {
    mockAppleAvailable.mockResolvedValue(true);
    if (originalProviderConfig === undefined) {
      delete process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS;
    } else {
      process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = originalProviderConfig;
    }
  });

  it('offers a provider-first mobile account creation form matching the website', async () => {
    const { findByTestId, getByText, getByTestId, queryByTestId, queryByText } = render(
      <LoginScreen />,
    );

    expect(getByTestId('mobile-custom-sign-in')).toBeTruthy();
    expect(getByText('Log in or sign up')).toBeTruthy();
    expect(getByText('Terms of Use')).toBeTruthy();
    expect(getByText('Privacy Policy')).toBeTruthy();
    fireEvent.press(getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(getByTestId('cloud-auth-signUp'));
    expect(getByText('Already have an account?')).toBeTruthy();
    expect(queryByTestId('cloud-sign-up-data-use')).toBeNull();
    expect(queryByText(/train AI models/)).toBeNull();
    expect(getByTestId('mobile-custom-sign-up')).toBeTruthy();
    expect(getByText('Create an account')).toBeTruthy();
    expect(await findByTestId('mobile-sign-up-google')).toBeTruthy();
    expect(getByTestId('mobile-sign-up-github')).toBeTruthy();
    expect(getByTestId('mobile-sign-up-apple')).toBeTruthy();
    expect(getByTestId('mobile-sign-up-email')).toBeTruthy();
    expect(getByTestId('mobile-sign-up-continue')).toBeTruthy();
    fireEvent.press(getByText('Log in'));
    expect(getByTestId('mobile-custom-sign-in')).toBeTruthy();
    expect(getByTestId('cloud-sign-in-header')).toBeTruthy();
    expect(mockUseAuth).toHaveBeenCalledWith({ treatPendingAsSignedOut: false });
  });

  it('rejects malformed email addresses before starting either Clerk flow', async () => {
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'not-an-email');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    await waitFor(() => expect(screen.getByText('Enter a valid email address.')).toBeTruthy());
    expect(mockSignInCreate).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));

    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'not-an-email');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(mockSignUpCreate).not.toHaveBeenCalled();
  });

  it('says that the sign-up email is missing when Continue is tapped', () => {
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));
    expect(screen.getByText('Enter your email address.')).toBeTruthy();
    expect(mockSignUpCreate).not.toHaveBeenCalled();
  });

  it('offers the website recovery path when the signup email already has an account', async () => {
    mockSignUpCreate.mockResolvedValueOnce({
      error: { code: 'form_identifier_exists', message: 'Identifier is already taken' },
    });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));

    await waitFor(() =>
      expect(screen.getByText('This email already has an account.')).toBeTruthy(),
    );
    expect(mockSendEmailCode).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('mobile-sign-up-account-exists-sign-in'));
    expect(screen.getByTestId('mobile-custom-sign-in')).toBeTruthy();
  });

  it('offers account creation when sign-in finds no account for the email', async () => {
    mockSignInCreate.mockResolvedValueOnce({
      error: { code: 'form_identifier_not_found', message: 'Identifier not found' },
    });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'new@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));

    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-code')).toBeTruthy());
    expect(mockSignUpCreate).toHaveBeenCalledWith({
      emailAddress: 'new@example.com',
      legalAccepted: true,
    });
    expect(mockSendEmailCode).toHaveBeenCalledTimes(1);
  });

  const pressReturn = (field: ReturnType<ReturnType<typeof render>['getByTestId']>, text: string) =>
    fireEvent(field, 'submitEditing', { nativeEvent: { text } });

  async function reachSignUpCode(screen: ReturnType<typeof render>) {
    mockSignInCreate.mockResolvedValueOnce({
      error: { code: 'form_identifier_not_found', message: 'Identifier not found' },
    });
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'new@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-code')).toBeTruthy());
  }

  it('verifies the code on a hardware-keyboard Return, as the Verify button does', async () => {
    const screen = render(<LoginScreen />);
    await reachSignUpCode(screen);
    pressReturn(screen.getByTestId('mobile-sign-up-code'), '');
    expect(mockVerifyEmailCode).not.toHaveBeenCalled();
    expect(screen.getByText('Enter the code from your email.')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('mobile-sign-up-code'), '12345');
    pressReturn(screen.getByTestId('mobile-sign-up-code'), '12345');
    await waitFor(() => expect(mockVerifyEmailCode).toHaveBeenCalledWith({ code: '12345' }));
  });

  it('asks for a password after the code when the account service requires one, then finishes', async () => {
    mockVerifyEmailCode.mockImplementationOnce(async () => {
      mockSignUp.missingFields = ['password'];
      return { error: null };
    });
    mockSignUpPassword.mockImplementationOnce(async () => {
      mockSignUp.status = 'complete';
      mockSignUp.missingFields = [];
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    await reachSignUpCode(screen);
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-code'), '123456');

    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-password')).toBeTruthy());
    expect(screen.getByText('Create a password')).toBeTruthy();
    expect(screen.getByText('You will use it with new@example.com to log in.')).toBeTruthy();
    expect(screen.queryByText(/AuthView/)).toBeNull();

    fireEvent.changeText(screen.getByTestId('mobile-sign-up-password'), 'short');
    fireEvent.press(screen.getByTestId('mobile-sign-up-create-password'));
    expect(mockSignUpPassword).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a password of at least 8 characters.')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('mobile-sign-up-password'), 'long enough secret');
    fireEvent.press(screen.getByTestId('mobile-sign-up-create-password'));

    await waitFor(() =>
      expect(mockSignUpPassword).toHaveBeenCalledWith({ password: 'long enough secret' }),
    );
    await waitFor(() => expect(mockFinalizeSignUp).toHaveBeenCalledTimes(1));
  });

  it('starts no second sign-up by itself after Back from the form of the sign-in service', async () => {
    mockVerifyEmailCode.mockImplementationOnce(async () => {
      mockSignUp.missingFields = ['password', 'username'];
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    await reachSignUpCode(screen);
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-code'), '123456');
    await waitFor(() => expect(screen.getByTestId('cloud-native-auth-back')).toBeTruthy());
    fireEvent.press(screen.getByTestId('cloud-native-auth-back'));

    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-email')).toBeTruthy());
    await act(async () => {});
    expect(mockSignUpCreate).toHaveBeenCalledTimes(1);
    expect(mockSendEmailCode).toHaveBeenCalledTimes(1);
  });

  it('keeps the password step and says why when the password is refused', async () => {
    mockVerifyEmailCode.mockImplementationOnce(async () => {
      mockSignUp.missingFields = ['password'];
      return { error: null };
    });
    mockSignUpPassword.mockResolvedValueOnce({
      error: { code: 'form_password_pwned', message: 'This password was found in a data breach.' },
    });
    const screen = render(<LoginScreen />);
    await reachSignUpCode(screen);
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-code'), '123456');
    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-password')).toBeTruthy());

    fireEvent.changeText(screen.getByTestId('mobile-sign-up-password'), 'password123');
    fireEvent.press(screen.getByTestId('mobile-sign-up-create-password'));

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByTestId('mobile-sign-up-password')).toBeTruthy();
    expect(mockFinalizeSignUp).not.toHaveBeenCalled();
  });

  it('hands a sign-up missing something other than a password to the native flow', async () => {
    mockVerifyEmailCode.mockImplementationOnce(async () => {
      mockSignUp.missingFields = ['password', 'username'];
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    await reachSignUpCode(screen);
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-code'), '123456');

    await waitFor(() => expect(screen.getByText(/AuthView/)).toBeTruthy());
    expect(screen.queryByTestId('mobile-sign-up-password')).toBeNull();
  });

  it('continues an email sign-in with a password and finalizes the session', async () => {
    mockSignInCreate.mockImplementationOnce(async () => {
      mockSignIn.status = 'needs_first_factor';
      mockSignIn.supportedFirstFactors = [{ strategy: 'password' }];
      return { error: null };
    });
    mockSignInPassword.mockImplementationOnce(async () => {
      mockSignIn.status = 'complete';
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));

    await waitFor(() =>
      expect(mockSignInCreate).toHaveBeenCalledWith({ identifier: 'person@example.com' }),
    );
    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-password')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-password'), 'correct-horse');
    fireEvent.press(screen.getByTestId('mobile-sign-in-submit-password'));

    await waitFor(() =>
      expect(mockSignInPassword).toHaveBeenCalledWith({ password: 'correct-horse' }),
    );
    await waitFor(() => expect(mockFinalizeSignIn).toHaveBeenCalledTimes(1));
  });

  it('signs in with what the field holds when Return overtakes the last letter', async () => {
    const screen = render(<LoginScreen />);
    const email = screen.getByTestId('mobile-sign-in-email');
    fireEvent.changeText(email, 'person@example.co');
    pressReturn(email, 'person@example.com');
    await waitFor(() =>
      expect(mockSignInCreate).toHaveBeenCalledWith(
        expect.objectContaining({ identifier: 'person@example.com' }),
      ),
    );
  });

  it('sends and verifies an email sign-in code', async () => {
    mockSignInCreate.mockImplementationOnce(async () => {
      mockSignIn.status = 'needs_first_factor';
      mockSignIn.supportedFirstFactors = [{ strategy: 'email_code' }];
      return { error: null };
    });
    mockSignInVerifyCode.mockImplementationOnce(async () => {
      mockSignIn.status = 'complete';
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));

    await waitFor(() => expect(mockSignInSendCode).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-code')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-code'), '123456');
    fireEvent.press(screen.getByTestId('mobile-sign-in-submit-code'));

    await waitFor(() => expect(mockSignInVerifyCode).toHaveBeenCalledWith({ code: '123456' }));
    await waitFor(() => expect(mockFinalizeSignIn).toHaveBeenCalledTimes(1));
  });

  it('lets an account with password and email code choose the code on the custom screen', async () => {
    mockSignInCreate.mockImplementationOnce(async () => {
      mockSignIn.status = 'needs_first_factor';
      mockSignIn.supportedFirstFactors = [{ strategy: 'password' }, { strategy: 'email_code' }];
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));

    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-password')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mobile-sign-in-use-email-code'));

    await waitFor(() => expect(mockSignInSendCode).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-code')).toBeTruthy());
    expect(mockSignInCreate).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('AuthView:signIn')).toBeNull();
  });

  it('retries a failed sign-in code delivery without restarting sign-in', async () => {
    mockSignInCreate.mockImplementationOnce(async () => {
      mockSignIn.status = 'needs_first_factor';
      mockSignIn.supportedFirstFactors = [{ strategy: 'email_code' }];
      return { error: null };
    });
    mockSignInSendCode.mockResolvedValueOnce({ error: { message: 'Email could not be sent' } });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));

    await waitFor(() =>
      expect(screen.getByText("We couldn't send a code. Try again.")).toBeTruthy(),
    );
    expect(screen.queryByTestId('mobile-sign-in-code')).toBeNull();
    fireEvent.press(screen.getByText('Send a new code'));

    await waitFor(() => expect(mockSignInSendCode).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-code')).toBeTruthy());
    expect(mockSignInCreate).toHaveBeenCalledTimes(1);
  });

  it('hands an MFA sign-in to the native flow', async () => {
    mockSignInCreate.mockImplementationOnce(async () => {
      mockSignIn.status = 'needs_second_factor';
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));

    await waitFor(() => expect(screen.getByText('AuthView:signIn')).toBeTruthy());
  });

  async function submitPasswordReaching(
    status: string,
    secondFactors: typeof mockSignIn.supportedSecondFactors,
  ) {
    mockSignInCreate.mockImplementationOnce(async () => {
      mockSignIn.status = 'needs_first_factor';
      mockSignIn.supportedFirstFactors = [{ strategy: 'password' }];
      return { error: null };
    });
    mockSignInPassword.mockImplementationOnce(async () => {
      mockSignIn.status = status;
      mockSignIn.supportedSecondFactors = secondFactors;
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    fireEvent.changeText(await screen.findByTestId('mobile-sign-in-password'), 'correct-horse');
    fireEvent.press(screen.getByTestId('mobile-sign-in-submit-password'));
    return screen;
  }

  it.each(['needs_client_trust', 'needs_second_factor'])(
    'finishes a password sign-in that returns %s with an email code in the same form',
    async (status) => {
      const screen = await submitPasswordReaching(status, [
        { strategy: 'totp' },
        { strategy: 'email_code', safeIdentifier: 'p*****@example.com' },
      ]);

      await waitFor(() => expect(mockSignInMfaSendEmailCode).toHaveBeenCalledTimes(1));
      expect(await screen.findByTestId('mobile-sign-in-code')).toBeTruthy();
      expect(screen.getByText('Enter the code sent to p*****@example.com.')).toBeTruthy();
      expect(mockSignInSendCode).not.toHaveBeenCalled();

      fireEvent.press(screen.getByText('Send a new code'));
      await waitFor(() => expect(mockSignInMfaSendEmailCode).toHaveBeenCalledTimes(2));

      mockSignInMfaVerifyEmailCode.mockImplementationOnce(async () => {
        mockSignIn.status = 'complete';
        return { error: null };
      });
      fireEvent.changeText(screen.getByTestId('mobile-sign-in-code'), '654321');
      fireEvent.press(screen.getByTestId('mobile-sign-in-submit-code'));

      await waitFor(() =>
        expect(mockSignInMfaVerifyEmailCode).toHaveBeenCalledWith({ code: '654321' }),
      );
      await waitFor(() => expect(mockFinalizeSignIn).toHaveBeenCalledTimes(1));
      expect(mockSignInVerifyCode).not.toHaveBeenCalled();
      expect(screen.queryByText('AuthView:signIn')).toBeNull();
    },
  );

  it('shows the error when the second-step email code is wrong and stays on the code step', async () => {
    const screen = await submitPasswordReaching('needs_client_trust', [
      { strategy: 'email_code', safeIdentifier: 'p*****@example.com' },
    ]);
    await screen.findByTestId('mobile-sign-in-code');
    mockSignInMfaVerifyEmailCode.mockResolvedValueOnce({
      error: { code: 'form_code_incorrect', message: 'Incorrect code' },
    });
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-code'), '000000');
    fireEvent.press(screen.getByTestId('mobile-sign-in-submit-code'));

    await waitFor(() =>
      expect(
        screen.getByText('That code is incorrect. Check the latest email and try again.'),
      ).toBeTruthy(),
    );
    expect(screen.getByTestId('mobile-sign-in-code')).toBeTruthy();
    expect(mockFinalizeSignIn).not.toHaveBeenCalled();
  });

  it('hands a password second step without an email code to the native flow', async () => {
    const screen = await submitPasswordReaching('needs_second_factor', [{ strategy: 'totp' }]);

    await waitFor(() => expect(screen.getByText('AuthView:signIn')).toBeTruthy());
    expect(mockSignInMfaSendEmailCode).not.toHaveBeenCalled();
  });

  it('hands a password sign-in that needs a new password to the native flow', async () => {
    const screen = await submitPasswordReaching('needs_new_password', [
      { strategy: 'email_code', safeIdentifier: 'p*****@example.com' },
    ]);

    await waitFor(() => expect(screen.getByText('AuthView:signIn')).toBeTruthy());
    expect(mockSignInMfaSendEmailCode).not.toHaveBeenCalled();
  });

  it('holds the native recovery view to the form column, which never narrows a phone', async () => {
    const screen = await submitPasswordReaching('needs_new_password', [
      { strategy: 'email_code', safeIdentifier: 'p*****@example.com' },
    ]);

    await waitFor(() => expect(screen.getByText('AuthView:signIn')).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByTestId('cloud-native-auth-column').props.style),
    ).toMatchObject({ height: 560, ...contentColumn('form') });
    expect(FORM_COLUMN_MAX_WIDTH).toBeGreaterThanOrEqual(440);
  });

  it('keeps the entered email and shows a safe sign-in error', async () => {
    mockSignInCreate.mockResolvedValueOnce({
      error: { code: 'unexpected_error', message: 'Account not found at /private/auth' },
    });
    const screen = render(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(mockSignUpCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId('mobile-sign-in-email').props.value).toBe('person@example.com');
  });

  it('starts social sign-in and keeps the custom form after cancellation', async () => {
    mockSSOResult = {
      createdSessionId: null,
      authSessionResult: { type: 'cancel' },
      signIn: {},
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(await screen.findByTestId('mobile-sign-in-google'));

    await waitFor(() =>
      expect(mockStartSSOFlow).toHaveBeenCalledWith({
        strategy: 'oauth_google',
        redirectUrl: expect.any(String),
      }),
    );
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(screen.getByTestId('mobile-custom-sign-in')).toBeTruthy();
    expect(screen.queryByText('Sign-in is still loading. Please try again.')).toBeNull();
  });

  it('carries the requested Cloud destination through the social sign-in callback', async () => {
    mockSearchParams = { postAuthIntent: 'cloud-schedules' };
    mockSSOResult = { createdSessionId: null, authSessionResult: { type: 'cancel' } };
    const screen = render(<LoginScreen />);
    fireEvent.press(await screen.findByTestId('mobile-sign-in-google'));

    await waitFor(() =>
      expect(mockStartSSOFlow).toHaveBeenCalledWith({
        strategy: 'oauth_google',
        redirectUrl: 'agiworkforce:///login',
      }),
    );
    expect(peekPostAuthIntent()).toBe('cloud-schedules');
  });

  it('leaves completed social sign-in activation to the experimental SSO hook', async () => {
    mockSSOResult = {
      createdSessionId: 'social-session',
      authSessionResult: { type: 'success' },
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(await screen.findByTestId('mobile-sign-in-google'));

    await waitFor(() => expect(mockStartSSOFlow).toHaveBeenCalledTimes(1));
    await act(async () => {
      await mockStartSSOFlow.mock.results[0]?.value;
    });
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(mockClerkSetActive).not.toHaveBeenCalled();
    expect(screen.queryByText('AuthView:signIn')).toBeNull();
  });

  it('leaves existing social session activation to the experimental SSO hook', async () => {
    mockSSOResult = {
      createdSessionId: null,
      authSessionResult: { type: 'success' },
      signIn: { existingSession: { sessionId: 'existing-session' } },
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(await screen.findByTestId('mobile-sign-in-google'));

    await waitFor(() => expect(mockStartSSOFlow).toHaveBeenCalledTimes(1));
    await act(async () => {
      await mockStartSSOFlow.mock.results[0]?.value;
    });
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(mockClerkSetActive).not.toHaveBeenCalled();
    expect(screen.queryByText('AuthView:signIn')).toBeNull();
  });

  it('hands incomplete social sign-in to native authentication', async () => {
    mockSSOResult = {
      createdSessionId: null,
      authSessionResult: { type: 'success' },
      signIn: {},
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(await screen.findByTestId('mobile-sign-in-google'));

    await waitFor(() => expect(screen.getByText('AuthView:signIn')).toBeTruthy());
  });

  it('activates a native Apple sign-in session when Apple is configured', async () => {
    process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = 'google,github,apple';
    const setActive = jest.fn(async () => undefined);
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: 'apple-session',
      setActive,
    });
    const screen = render(<LoginScreen />);

    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-apple')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mock-apple-button'));
    await waitFor(() =>
      expect(setActive).toHaveBeenCalledWith({
        session: 'apple-session',
        navigate: expect.any(Function),
      }),
    );
  });

  it('keeps the sign-in form quiet when Apple authentication is cancelled', async () => {
    process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = 'google,github,apple';
    mockStartAppleAuthenticationFlow.mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });
    const screen = render(<LoginScreen />);

    await waitFor(() => expect(screen.getByTestId('mobile-sign-in-apple')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mock-apple-button'));
    await waitFor(() => expect(mockStartAppleAuthenticationFlow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(screen.queryByText('Could not complete sign-in. Try again.')).toBeNull();
  });

  it('keeps email sign-in available if Apple availability fails', async () => {
    process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = 'apple';
    mockAppleAvailable.mockRejectedValueOnce(new Error('Native availability failed'));
    const screen = render(<LoginScreen />);

    await waitFor(() => expect(mockAppleAvailable).toHaveBeenCalled());
    expect(screen.queryByTestId('mobile-sign-in-apple')).toBeNull();
    expect(screen.getByTestId('mobile-sign-in-email')).toBeTruthy();
  });

  it('does not check or start native Apple authentication on Android even when configured', () => {
    process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = 'google,github,apple';
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const screen = render(<LoginScreen />);
      expect(screen.queryByTestId('mobile-sign-in-apple')).toBeNull();
      fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
      fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
      expect(screen.queryByTestId('mobile-sign-up-apple')).toBeNull();
      expect(mockAppleAvailable).not.toHaveBeenCalled();
      expect(mockStartAppleAuthenticationFlow).not.toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });

  it('offers Apple beside Google and GitHub on iOS when the provider list leaves Apple out', async () => {
    delete process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS;
    const screen = render(<LoginScreen />);

    expect(await screen.findByTestId('mobile-sign-in-apple')).toBeTruthy();
    expect(screen.getByTestId('mobile-sign-in-google')).toBeTruthy();
    expect(screen.getByTestId('mobile-sign-in-github')).toBeTruthy();
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    expect(await screen.findByTestId('mobile-sign-up-apple')).toBeTruthy();
    expect(screen.getByTestId('mobile-sign-up-google')).toBeTruthy();
    expect(screen.getByTestId('mobile-sign-up-github')).toBeTruthy();
  });

  it.each([undefined, 'google,github', 'google,github,apple'])(
    'shows no third-party sign-in on an iOS build without Sign in with Apple (%s)',
    async (configured) => {
      if (configured === undefined) delete process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS;
      else process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = configured;
      mockConfigPlugins = ['expo-router'];
      const screen = render(<LoginScreen />);
      await act(async () => undefined);

      for (const id of ['google', 'github', 'apple']) {
        expect(screen.queryByTestId(`mobile-sign-in-${id}`)).toBeNull();
      }
      expect(screen.queryByText('OR')).toBeNull();
      expect(screen.getByTestId('mobile-sign-in-email')).toBeTruthy();
      fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
      fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
      await act(async () => undefined);
      for (const id of ['google', 'github', 'apple']) {
        expect(screen.queryByTestId(`mobile-sign-up-${id}`)).toBeNull();
      }
      expect(screen.getByTestId('mobile-sign-up-email')).toBeTruthy();
      expect(mockAppleAvailable).not.toHaveBeenCalled();
    },
  );

  it('shows no third-party sign-in on iOS while the device cannot offer Apple', async () => {
    mockAppleAvailable.mockResolvedValue(false);
    const screen = render(<LoginScreen />);

    await waitFor(() => expect(mockAppleAvailable).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByTestId('mobile-sign-in-google')).toBeNull();
    expect(screen.queryByTestId('mobile-sign-in-apple')).toBeNull();
    expect(screen.getByTestId('mobile-sign-in-email')).toBeTruthy();
  });

  it.each([
    [undefined, ['expo-apple-authentication']],
    [undefined, ['expo-router']],
    ['google,github,apple', ['expo-router']],
  ])('keeps Google and GitHub without native Apple on Android (%s, %j)', (configured, plugins) => {
    if (configured === undefined) delete process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS;
    else process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = configured;
    mockConfigPlugins = plugins;
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const screen = render(<LoginScreen />);
      expect(screen.getByTestId('mobile-sign-in-google')).toBeTruthy();
      expect(screen.getByTestId('mobile-sign-in-github')).toBeTruthy();
      expect(screen.queryByTestId('mobile-sign-in-apple')).toBeNull();
      fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
      fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
      expect(screen.getByTestId('mobile-sign-up-google')).toBeTruthy();
      expect(screen.getByTestId('mobile-sign-up-github')).toBeTruthy();
      expect(screen.queryByTestId('mobile-sign-up-apple')).toBeNull();
      expect(mockAppleAvailable).not.toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });

  it('keeps the sign-in form quiet when Clerk reports the Apple sheet was dismissed', async () => {
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: null,
      setActive: jest.fn(),
    });
    const screen = render(<LoginScreen />);

    fireEvent.press(await screen.findByTestId('mock-apple-button'));
    await waitFor(() => expect(mockStartAppleAuthenticationFlow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('AuthView:signIn')).toBeNull();
  });

  it('says so when Apple sign-in starts before Clerk has loaded', async () => {
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: null,
      setActive: undefined,
    });
    const screen = render(<LoginScreen />);

    fireEvent.press(await screen.findByTestId('mock-apple-button'));
    expect(await screen.findByText('Sign-in is still loading. Please try again.')).toBeTruthy();
    expect(screen.getByTestId('mobile-custom-sign-in')).toBeTruthy();
  });

  it('shows the sign-in error when Apple sign-in fails', async () => {
    mockStartAppleAuthenticationFlow.mockRejectedValueOnce(new Error('Apple token rejected'));
    const screen = render(<LoginScreen />);

    fireEvent.press(await screen.findByTestId('mock-apple-button'));
    expect(await screen.findByText('Could not complete sign-in. Try again.')).toBeTruthy();
  });

  it.each([
    [
      'a sign-up missing requirements',
      { signUp: { id: 'sua_apple', status: 'missing_requirements' } },
    ],
    [
      'a sign-in that needs another step',
      { signIn: { id: 'sia_apple', status: 'needs_second_factor' } },
    ],
  ])('continues %s from Apple in the native flow', async (_label, attempt) => {
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: null,
      setActive: jest.fn(),
      ...attempt,
    });
    const screen = render(<LoginScreen />);

    fireEvent.press(await screen.findByTestId('mock-apple-button'));
    expect(await screen.findByText('AuthView:signIn')).toBeTruthy();
  });

  it('creates a legally accepted email sign-up and verifies its code', async () => {
    mockVerifyEmailCode.mockImplementationOnce(async () => {
      mockSignUp.status = 'complete';
      return { error: null };
    });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));

    await waitFor(() =>
      expect(mockSignUpCreate).toHaveBeenCalledWith({
        emailAddress: 'person@example.com',
        legalAccepted: true,
      }),
    );
    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-code')).toBeTruthy());
    expect(mockSendEmailCode).toHaveBeenCalledTimes(1);
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-code'), '123456');
    fireEvent.press(screen.getByTestId('mobile-sign-up-verify'));
    await waitFor(() => expect(mockVerifyEmailCode).toHaveBeenCalledWith({ code: '123456' }));
    await waitFor(() => expect(mockFinalizeSignUp).toHaveBeenCalledTimes(1));
  });

  it('starts the configured social provider through the future SSO flow', async () => {
    mockSSOResult = {
      createdSessionId: 'session-test',
      authSessionResult: { type: 'success' },
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(await screen.findByTestId('mobile-sign-up-google'));

    await waitFor(() =>
      expect(mockStartSSOFlow).toHaveBeenCalledWith({
        strategy: 'oauth_google',
        redirectUrl: expect.any(String),
      }),
    );
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(mockClerkSetActive).not.toHaveBeenCalled();
    expect(screen.queryByText('AuthView:signUp')).toBeNull();
  });

  it('carries the requested Cloud destination through the social sign-up callback', async () => {
    mockSearchParams = { postAuthIntent: 'cloud-models' };
    mockSSOResult = { createdSessionId: null, authSessionResult: { type: 'cancel' } };
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(await screen.findByTestId('mobile-sign-up-google'));

    await waitFor(() =>
      expect(mockStartSSOFlow).toHaveBeenCalledWith({
        strategy: 'oauth_google',
        redirectUrl: 'agiworkforce:///login',
      }),
    );
    expect(peekPostAuthIntent()).toBe('cloud-models');
  });

  it('does not reactivate an existing social session from the create-account screen', async () => {
    mockSSOResult = {
      createdSessionId: null,
      authSessionResult: { type: 'success' },
      signUp: { existingSession: { sessionId: 'signup-existing-session' } },
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(await screen.findByTestId('mobile-sign-up-google'));

    await waitFor(() => expect(mockStartSSOFlow).toHaveBeenCalledTimes(1));
    await act(async () => {
      await mockStartSSOFlow.mock.results[0]?.value;
    });
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(mockClerkSetActive).not.toHaveBeenCalled();
    expect(screen.queryByText('AuthView:signUp')).toBeNull();
  });

  it('starts only one sign-up flow when provider buttons are tapped together', async () => {
    let finishSSO: ((result: typeof mockSSOResult) => void) | undefined;
    mockStartSSOFlow.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSSO = resolve;
        }),
    );
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    const google = await screen.findByTestId('mobile-sign-up-google');
    const github = screen.getByTestId('mobile-sign-up-github');
    act(() => {
      fireEvent.press(google);
      fireEvent.press(github);
    });

    expect(mockStartSSOFlow).toHaveBeenCalledTimes(1);
    expect(mockStartSSOFlow).toHaveBeenCalledWith({
      strategy: 'oauth_google',
      redirectUrl: expect.any(String),
    });
    await act(async () =>
      finishSSO?.({ createdSessionId: null, authSessionResult: { type: 'cancel' } }),
    );
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));
    await waitFor(() => expect(mockSignUpCreate).toHaveBeenCalledTimes(1));
  });

  it('offers native Apple sign-up only when configured and available on iOS', async () => {
    process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = 'google,github,apple';
    const setActive = jest.fn(async () => undefined);
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: 'apple-session',
      setActive,
    });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));

    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-apple')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mock-apple-button'));
    await waitFor(() => expect(mockStartAppleAuthenticationFlow).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(setActive).toHaveBeenCalledWith({
        session: 'apple-session',
        navigate: expect.any(Function),
      }),
    );
  });

  it('keeps the create-account form quiet when Apple authentication is cancelled', async () => {
    process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = 'google,github,apple';
    mockStartAppleAuthenticationFlow.mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));

    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-apple')).toBeTruthy());
    fireEvent.press(screen.getByTestId('mock-apple-button'));
    await waitFor(() => expect(mockStartAppleAuthenticationFlow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(screen.queryByText('Could not complete sign-up. Try again.')).toBeNull();
  });

  it('keeps the create-account form quiet when Clerk reports the Apple sheet was dismissed', async () => {
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: null,
      setActive: jest.fn(),
    });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));

    fireEvent.press(await screen.findByTestId('mock-apple-button'));
    await waitFor(() => expect(mockStartAppleAuthenticationFlow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('AuthView:signUp')).toBeNull();
  });

  it('says so when Apple sign-up starts before Clerk has loaded', async () => {
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: null,
      setActive: undefined,
    });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));

    fireEvent.press(await screen.findByTestId('mock-apple-button'));
    expect(await screen.findByText('Sign-in is still loading. Please try again.')).toBeTruthy();
    expect(screen.getByTestId('mobile-custom-sign-up')).toBeTruthy();
  });

  it('continues an incomplete Apple sign-up in the native flow', async () => {
    mockStartAppleAuthenticationFlow.mockResolvedValueOnce({
      createdSessionId: null,
      setActive: jest.fn(),
      signUp: { id: 'sua_apple', status: 'missing_requirements' },
    });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));

    fireEvent.press(await screen.findByTestId('mock-apple-button'));
    expect(await screen.findByText('AuthView:signUp')).toBeTruthy();
  });

  it('keeps email signup usable when configured Apple authentication is unavailable', async () => {
    process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS = 'apple';
    mockAppleAvailable.mockResolvedValue(false);
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));

    await waitFor(() => expect(mockAppleAvailable).toHaveBeenCalled());
    expect(screen.queryByTestId('mobile-sign-up-apple')).toBeNull();
    expect(screen.queryByText('OR')).toBeNull();
    expect(screen.getByTestId('mobile-sign-up-email')).toBeTruthy();
  });

  it('keeps the signup form after a cancelled social sign-in', async () => {
    mockSSOResult = {
      createdSessionId: null,
      authSessionResult: { type: 'cancel' },
      signIn: {},
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(await screen.findByTestId('mobile-sign-up-google'));

    await waitFor(() => expect(mockStartSSOFlow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Opening…')).toBeNull());
    expect(screen.getByTestId('mobile-custom-sign-up')).toBeTruthy();
    expect(screen.queryByText('AuthView:signUp')).toBeNull();
    expect(screen.queryByText('Sign-in is still loading. Please try again.')).toBeNull();
  });

  it('explains when Clerk has not loaded before a social attempt', async () => {
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(await screen.findByTestId('mobile-sign-up-google'));

    await waitFor(() =>
      expect(screen.getByText('Sign-in is still loading. Please try again.')).toBeTruthy(),
    );
    expect(screen.getByTestId('mobile-custom-sign-up')).toBeTruthy();
  });

  it('offers native recovery after a social provider or legal error', async () => {
    mockStartSSOFlow.mockRejectedValueOnce(new Error('Legal acceptance required'));
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(await screen.findByTestId('mobile-sign-up-google'));

    await waitFor(() =>
      expect(screen.getByText('Could not complete sign-up. Try again.')).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId('mobile-sign-up-native-recovery'));
    expect(screen.getByText('AuthView:signUp')).toBeTruthy();
  });

  it('continues incomplete social authentication in the native flow', async () => {
    mockSSOResult = {
      createdSessionId: null,
      authSessionResult: { type: 'success' },
      signIn: {},
    };
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.press(await screen.findByTestId('mobile-sign-up-google'));

    await waitFor(() => expect(screen.getByText('AuthView:signUp')).toBeTruthy());
  });

  it('keeps the form available after a Clerk sign-up error', async () => {
    mockSignUpCreate.mockResolvedValueOnce({
      error: { code: 'form_identifier_exists', message: 'Email already registered' },
    });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));

    await waitFor(() =>
      expect(screen.getByText('This email already has an account.')).toBeTruthy(),
    );
    expect(screen.getByTestId('mobile-sign-up-email').props.value).toBe('person@example.com');
    expect(mockSendEmailCode).not.toHaveBeenCalled();
  });

  it('offers a resend path when the first verification email fails', async () => {
    mockSendEmailCode.mockResolvedValueOnce({ error: { message: 'Email could not be sent' } });
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));

    await waitFor(() =>
      expect(screen.getByText("We couldn't send a code. Try again.")).toBeTruthy(),
    );
    expect(screen.getByText(/Couldn't send a code to person@example.com/)).toBeTruthy();
    expect(screen.queryByTestId('mobile-sign-up-code')).toBeNull();
    fireEvent.press(screen.getByText('Send a new code'));
    await waitFor(() => expect(mockSendEmailCode).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-code')).toBeTruthy());
    expect(mockSignUpCreate).toHaveBeenCalledTimes(1);
  });

  it('submits the sign-up email only once while Clerk is processing it', async () => {
    let finishCreate: ((value: { error: null }) => void) | undefined;
    mockSignUpCreate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishCreate = resolve;
        }),
    );
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));

    expect(mockSignUpCreate).toHaveBeenCalledTimes(1);
    await act(async () => finishCreate?.({ error: null }));
    await waitFor(() => expect(mockSendEmailCode).toHaveBeenCalledTimes(1));
  });

  it('hands incomplete email verification to the native auth flow', async () => {
    const screen = render(<LoginScreen />);
    fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
    fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));
    await waitFor(() => expect(screen.getByTestId('mobile-sign-up-code')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('mobile-sign-up-code'), '123456');
    fireEvent.press(screen.getByTestId('mobile-sign-up-verify'));

    await waitFor(() => expect(screen.getByText('AuthView:signUp')).toBeTruthy());
  });

  it('uses a non-overlapping app header to return reliably to Local Mode', () => {
    const { getByTestId } = render(<LoginScreen />);

    expect(getByTestId('cloud-sign-in-header')).toBeTruthy();
    fireEvent.press(getByTestId('mobile-sign-in-native-options'));
    expect(lastAuthViewProps.isDismissible).toBe(false);
    expect(lastAuthViewProps.onDismiss).toBeUndefined();
    fireEvent.press(getByTestId('cloud-sign-in-dismiss'));

    expect(mockReplace).toHaveBeenCalledWith('/(app)');
    expect(peekPostAuthIntent()).toBeNull();
    expect(useChatAppModeStore.getState().appMode).toBe('local');
    expect(useModelStore.getState().selectedModel).toBe(DEFAULT_LOCAL_MODEL_ID);
  });

  describe('the hardware back button', () => {
    const listeners: (() => boolean | null | undefined)[] = [];
    let add: jest.SpyInstance;

    beforeEach(() => {
      listeners.length = 0;
      add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
        listeners.push(listener);
        return { remove: () => void listeners.splice(listeners.indexOf(listener), 1) };
      });
    });
    afterEach(() => add.mockRestore());

    const pressBack = () => act(async () => void listeners.at(-1)?.());

    it('leaves the first page for Local Mode, like its close button', async () => {
      render(<LoginScreen />);
      await pressBack();

      expect(mockReplace).toHaveBeenCalledWith('/(app)');
      expect(peekPostAuthIntent()).toBeNull();
    });

    it('returns from the other sign-in options to the form', async () => {
      const screen = render(<LoginScreen />);
      fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
      expect(screen.getByText('AuthView:signIn')).toBeTruthy();
      await pressBack();

      expect(screen.getByTestId('mobile-sign-in-email')).toBeTruthy();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('returns from the code to the email instead of leaving sign-in', async () => {
      mockSignInCreate.mockImplementationOnce(async () => {
        mockSignIn.status = 'needs_first_factor';
        mockSignIn.supportedFirstFactors = [{ strategy: 'email_code' }];
        return { error: null };
      });
      const screen = render(<LoginScreen />);
      fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'person@example.com');
      fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
      await waitFor(() => expect(screen.getByTestId('mobile-sign-in-code')).toBeTruthy());
      await pressBack();

      await waitFor(() => expect(screen.getByTestId('mobile-sign-in-email')).toBeTruthy());
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('leaves the questions after signing in for Local Mode, whatever page came before', async () => {
      const screen = render(<LoginScreen />);
      fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
      mockIsSignedIn = true;
      mockUserId = 'fixture-checked-owner';
      screen.rerender(<LoginScreen />);
      await pressBack();

      expect(mockReplace).toHaveBeenCalledWith('/(app)');
      expect(useChatAppModeStore.getState().appMode).toBe('local');
    });

    it('offers the same step back on the page, for a phone without a back button', () => {
      const screen = render(<LoginScreen />);
      expect(screen.queryByTestId('cloud-native-auth-back')).toBeNull();
      fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
      fireEvent.press(screen.getByRole('button', { name: 'Back' }));

      expect(screen.getByTestId('mobile-sign-in-email')).toBeTruthy();
      expect(screen.queryByTestId('cloud-native-auth-back')).toBeNull();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('returns from the code of a new account to the email, then to signing in', async () => {
      const screen = render(<LoginScreen />);
      fireEvent.press(screen.getByTestId('mobile-sign-in-native-options'));
      fireEvent.press(screen.getByTestId('cloud-auth-signUp'));
      fireEvent.changeText(screen.getByTestId('mobile-sign-up-email'), 'person@example.com');
      fireEvent.press(screen.getByTestId('mobile-sign-up-continue'));
      await waitFor(() => expect(screen.getByTestId('mobile-sign-up-code')).toBeTruthy());
      await pressBack();

      await waitFor(() => expect(screen.getByTestId('mobile-sign-up-email')).toBeTruthy());
      await pressBack();

      expect(screen.getByTestId('mobile-sign-in-email')).toBeTruthy();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  it('stages the validated route intent for the root Clerk bridge', () => {
    const href = beginCloudPostAuthIntent();
    mockSearchParams = href.params;

    render(<LoginScreen />);

    expect(peekPostAuthIntent()).toBe(CLOUD_CHAT_POST_AUTH_INTENT);
    expect(useChatAppModeStore.getState().appMode).toBe('local');
  });

  it('clears the intent and returns Local when native navigation cancels sign-in', () => {
    const href = beginCloudPostAuthIntent();
    mockSearchParams = href.params;
    const screen = render(<LoginScreen />);

    screen.unmount();

    expect(peekPostAuthIntent()).toBeNull();
    expect(useChatAppModeStore.getState().appMode).toBe('local');
  });

  it('keeps the Cloud destination while the age check interrupts sign-in', () => {
    mockAgeGateConfirmed = false;
    const href = beginCloudPostAuthIntent('cloud-schedules');
    mockSearchParams = href.params;
    const screen = render(<LoginScreen />);

    screen.unmount();

    expect(peekPostAuthIntent()).toBe('cloud-schedules');
  });

  it('clears stale intent and resets Local for a default login', () => {
    beginCloudPostAuthIntent();

    render(<LoginScreen />);

    expect(peekPostAuthIntent()).toBeNull();
    expect(useChatAppModeStore.getState().appMode).toBe('local');
  });

  it('atomically applies an already-loaded Clerk intent before the auth guard unmounts login', async () => {
    const ownerId = 'fixture-already-loaded-owner';
    mockIsSignedIn = true;
    mockUserId = ownerId;
    mockSearchParams = {
      [POST_AUTH_INTENT_PARAM]: CLOUD_CHAT_POST_AUTH_INTENT,
    };
    useWaitlistStore.getState().setCloudAccess(true);
    useAuthStore.setState({
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: ownerId,
    });
    useTermsAcceptanceStore.setState({ userId: ownerId, status: 'accepted' });
    useAdultEligibilityStore.setState({ userId: ownerId, status: 'confirmed' });
    const expectedModelId = getDefaultCloudModelIdForTier(useTierStore.getState().tier);
    expect(expectedModelId).toBeDefined();

    const screen = render(<AlreadyLoadedAuthGuardHarness />);

    await waitFor(() => expect(screen.getByTestId('app-route')).toBeTruthy());
    expect(peekPostAuthIntent()).toBeNull();
    expect(useChatAppModeStore.getState().appMode).toBe('cloud');
    expect(useModelStore.getState().selectedModel).toBe(expectedModelId);
  });

  it('asks for a new sign-in when Clerk still holds the session the person logged out of', async () => {
    mockIsSignedIn = true;
    mockUserId = 'fixture-logged-out-owner';
    mockSessionId = 'sess_logged_out';
    await markClerkSessionsLoggedOut(['sess_logged_out']);
    useTermsAcceptanceStore.setState({
      userId: mockUserId,
      status: 'required',
      currentVersion: 'current-policy',
    });
    useAdultEligibilityStore.setState({ userId: mockUserId, status: 'confirmed' });

    const screen = render(<LoginScreen />);

    expect(screen.getByTestId('mobile-custom-sign-in')).toBeTruthy();
    expect(screen.queryByTestId('mobile-terms-review')).toBeNull();
  });

  it('keeps a pending Cloud destination in Local Mode until Terms are accepted', () => {
    const ownerId = 'fixture-terms-pending-owner';
    mockIsSignedIn = true;
    mockUserId = ownerId;
    mockSearchParams = { [POST_AUTH_INTENT_PARAM]: CLOUD_CHAT_POST_AUTH_INTENT };
    useWaitlistStore.getState().setCloudAccess(true);
    useTermsAcceptanceStore.setState({
      userId: ownerId,
      status: 'required',
      currentVersion: 'current-policy',
    });
    useAdultEligibilityStore.setState({ userId: ownerId, status: 'confirmed' });

    const screen = render(<LoginScreen />);

    expect(screen.getByTestId('mobile-terms-review')).toBeTruthy();
    expect(peekPostAuthIntent()).toBe(CLOUD_CHAT_POST_AUTH_INTENT);
    expect(useChatAppModeStore.getState().appMode).toBe('local');

    act(() => {
      useTermsAcceptanceStore.setState({ status: 'accepted' });
    });

    expect(peekPostAuthIntent()).toBeNull();
    expect(useChatAppModeStore.getState().appMode).toBe('cloud');
  });

  describe('the account’s age for AGI Cloud', () => {
    const ownerId = 'fixture-age-owner';

    beforeEach(() => {
      mockIsSignedIn = true;
      mockUserId = ownerId;
      mockSearchParams = { [POST_AUTH_INTENT_PARAM]: CLOUD_CHAT_POST_AUTH_INTENT };
      useWaitlistStore.getState().setCloudAccess(true);
      useTermsAcceptanceStore.setState({ userId: ownerId, status: 'accepted' });
    });

    it('keeps a pending Cloud destination in Local Mode until the age is confirmed', () => {
      useAdultEligibilityStore.setState({ userId: ownerId, status: 'checking' });

      render(<LoginScreen />);

      expect(peekPostAuthIntent()).toBe(CLOUD_CHAT_POST_AUTH_INTENT);
      expect(useChatAppModeStore.getState().appMode).toBe('local');

      act(() => {
        useAdultEligibilityStore.setState({ status: 'confirmed' });
      });

      expect(peekPostAuthIntent()).toBeNull();
      expect(useChatAppModeStore.getState().appMode).toBe('cloud');
    });

    it('asks for the typed age before the Terms and sends it when the server needs it', async () => {
      const submitAge = jest.fn(async () => {
        useAdultEligibilityStore.setState({ status: 'submitting' });
      });
      const originalSubmit = useAdultEligibilityStore.getState().submitAge;
      useTermsAcceptanceStore.setState({
        userId: ownerId,
        status: 'required',
        currentVersion: 'current-policy',
      });
      useAdultEligibilityStore.setState({ userId: ownerId, status: 'age_required', submitAge });

      try {
        const screen = render(<LoginScreen />);

        expect(screen.getByTestId('mobile-age-check')).toBeTruthy();
        expect(screen.queryByTestId('mobile-terms-review')).toBeNull();
        expect(screen.getByText(ACCOUNT_AGE_REQUIREMENT_NOTICE)).toBeTruthy();

        fireEvent.changeText(screen.getByTestId('mobile-age-check-input'), 'abc');
        fireEvent.changeText(screen.getByTestId('mobile-age-check-input'), '0');
        fireEvent.press(screen.getByTestId('mobile-age-check-continue'));
        expect(screen.getByTestId('mobile-age-check-error')).toBeTruthy();
        expect(submitAge).not.toHaveBeenCalled();

        fireEvent.changeText(screen.getByTestId('mobile-age-check-input'), '34');
        fireEvent.press(screen.getByTestId('mobile-age-check-continue'));

        expect(submitAge).toHaveBeenCalledWith(ownerId, 34);
        expect(screen.getByTestId('cloud-sign-in-completing')).toBeTruthy();
        expect(screen.queryByTestId('mobile-terms-review')).toBeNull();
        expect(screen.queryByTestId('mobile-age-check-input')).toBeNull();
        expect(useChatAppModeStore.getState().appMode).toBe('local');
      } finally {
        useAdultEligibilityStore.setState({ submitAge: originalSubmit });
      }
    });

    it('shows the refused screen for an ineligible account and keeps Cloud closed', () => {
      useAdultEligibilityStore.setState({ userId: ownerId, status: 'ineligible' });

      const screen = render(<LoginScreen />);

      expect(screen.getByTestId('age-gate-refusal')).toHaveTextContent(
        ACCOUNT_AGE_REQUIREMENT_NOTICE,
      );
      expect(screen.getByTestId('age-gate-refused-account-data')).toBeTruthy();
      expect(screen.queryByTestId('age-gate-refused-erase')).toBeNull();
      expect(peekPostAuthIntent()).toBe(CLOUD_CHAT_POST_AUTH_INTENT);
      expect(useChatAppModeStore.getState().appMode).toBe('local');

      fireEvent.press(screen.getByTestId('age-gate-refused-continue-local'));
      expect(mockReplace).toHaveBeenCalledWith('/(app)');
      expect(peekPostAuthIntent()).toBeNull();
    });

    it('offers a retry after a failed check and never opens Cloud', () => {
      const verify = jest.fn(async () => undefined);
      const originalVerify = useAdultEligibilityStore.getState().verify;
      useAdultEligibilityStore.setState({
        userId: ownerId,
        status: 'error',
        error: "Couldn't confirm your age. Try again.",
        verify,
      });

      try {
        const screen = render(<LoginScreen />);

        expect(screen.getByText('AGI Cloud sign-in could not finish')).toBeTruthy();
        expect(screen.queryByTestId('mobile-age-check-input')).toBeNull();
        fireEvent.press(screen.getByTestId('mobile-age-check-retry'));
        expect(verify).toHaveBeenCalledWith(ownerId);
        expect(useChatAppModeStore.getState().appMode).toBe('local');
      } finally {
        useAdultEligibilityStore.setState({ verify: originalVerify });
      }
    });
  });

  it('requires an explicit click before recording the current Terms for a signed-in account', () => {
    mockIsSignedIn = true;
    mockUserId = 'person-a';
    useAdultEligibilityStore.setState({ userId: 'person-a', status: 'confirmed' });
    const accept = jest.fn();
    const originalAccept = useTermsAcceptanceStore.getState().accept;
    useTermsAcceptanceStore.setState({
      userId: 'person-a',
      status: 'required',
      currentVersion: 'current-policy',
      accept,
    });

    try {
      const screen = render(<LoginScreen />);
      expect(
        StyleSheet.flatten(screen.getByTestId('mobile-terms-review').props.contentContainerStyle),
      ).toMatchObject({ flexGrow: 1 });
      expect(
        screen.getByText('Version dated current-policy. We record your agreement.'),
      ).toBeTruthy();
      fireEvent.press(screen.getByTestId('mobile-terms-accept'));
      expect(accept).not.toHaveBeenCalled();
      fireEvent.press(screen.getByTestId('mobile-terms-checkbox'));
      fireEvent.press(screen.getByTestId('mobile-terms-accept'));
      expect(accept).toHaveBeenCalledWith('person-a');
    } finally {
      useTermsAcceptanceStore.setState({ accept: originalAccept });
    }
  });

  it('lets an account whose Cloud check failed log out from the failure screen', async () => {
    mockIsSignedIn = true;
    mockUserId = 'person-a';
    useAdultEligibilityStore.setState({ userId: 'person-a', status: 'confirmed' });
    const signOut = jest.fn(async () => undefined);
    const originalSignOut = useAuthStore.getState().signOut;
    useAuthStore.setState({ signOut });
    useTermsAcceptanceStore.setState({
      userId: 'person-a',
      status: 'error',
      error: "Couldn't verify this session. Try again, or use Local Mode.",
    });

    try {
      const screen = render(<LoginScreen />);
      expect(screen.getByText('AGI Cloud sign-in could not finish')).toBeTruthy();
      expect(
        StyleSheet.flatten(screen.getByTestId('mobile-terms-retry').props.style).minHeight,
      ).toBeGreaterThanOrEqual(44);
      fireEvent.press(screen.getByTestId('mobile-terms-sign-out'));
      expect(signOut).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(app)'));
    } finally {
      useAuthStore.setState({ signOut: originalSignOut });
    }
  });

  it('says so when logging out from the failure screen does not finish', async () => {
    mockIsSignedIn = true;
    mockUserId = 'person-a';
    useAdultEligibilityStore.setState({ userId: 'person-a', status: 'confirmed' });
    const signOut = jest.fn(async () => {
      throw new Error('session removal failed');
    });
    const originalSignOut = useAuthStore.getState().signOut;
    useAuthStore.setState({ signOut });
    useTermsAcceptanceStore.setState({
      userId: 'person-a',
      status: 'error',
      error: "Couldn't verify this session. Try again, or use Local Mode.",
    });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    try {
      const screen = render(<LoginScreen />);
      fireEvent.press(screen.getByTestId('mobile-terms-sign-out'));
      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          'Log out failed',
          expect.stringMatching(/try again/i),
          expect.any(Array),
        ),
      );
      expect(signOut).toHaveBeenCalledTimes(1);
      expect(mockReplace).not.toHaveBeenCalled();
    } finally {
      alertSpy.mockRestore();
      useAuthStore.setState({ signOut: originalSignOut });
    }
  });

  it('lets a signed-in account leave an unresolved Cloud check for Local Mode', () => {
    mockIsSignedIn = true;
    mockUserId = 'person-a';

    const screen = render(<LoginScreen />);

    expect(screen.getByTestId('cloud-sign-in-completing')).toBeTruthy();
    expect(screen.getByText('Checking your AGI Cloud access…')).toBeTruthy();
    expect(
      StyleSheet.flatten(screen.getByTestId('cloud-sign-in-completing-local').props.style)
        .minHeight,
    ).toBe(44);
    fireEvent.press(screen.getByText('Continue in Local Mode'));

    expect(mockReplace).toHaveBeenCalledWith('/(app)');
    expect(useChatAppModeStore.getState().appMode).toBe('local');
  });

  it('requires a fresh confirmation when the account or Terms version changes', () => {
    mockIsSignedIn = true;
    mockUserId = 'person-a';
    useAdultEligibilityStore.setState({ userId: 'person-a', status: 'confirmed' });
    const accept = jest.fn();
    const originalAccept = useTermsAcceptanceStore.getState().accept;
    useTermsAcceptanceStore.setState({
      userId: 'person-a',
      status: 'required',
      currentVersion: 'first-policy',
      accept,
    });

    try {
      const screen = render(<LoginScreen />);
      fireEvent.press(screen.getByTestId('mobile-terms-accept'));
      expect(screen.getByText('Tick the box above to agree.')).toBeTruthy();
      expect(accept).not.toHaveBeenCalled();

      fireEvent.press(screen.getByTestId('mobile-terms-checkbox'));
      expect(screen.queryByText('Tick the box above to agree.')).toBeNull();

      mockUserId = 'person-b';
      act(() => {
        useAdultEligibilityStore.setState({ userId: 'person-b', status: 'confirmed' });
        useTermsAcceptanceStore.setState({ userId: 'person-b', currentVersion: 'first-policy' });
        screen.rerender(<LoginScreen />);
      });
      expect(screen.getByTestId('mobile-terms-checkbox').props.accessibilityState.checked).toBe(
        false,
      );
      fireEvent.press(screen.getByTestId('mobile-terms-accept'));
      expect(accept).not.toHaveBeenCalled();

      fireEvent.press(screen.getByTestId('mobile-terms-checkbox'));
      act(() => {
        useTermsAcceptanceStore.setState({ currentVersion: 'second-policy' });
      });
      expect(screen.getByTestId('mobile-terms-checkbox').props.accessibilityState.checked).toBe(
        false,
      );
      fireEvent.press(screen.getByTestId('mobile-terms-accept'));
      expect(accept).not.toHaveBeenCalled();
    } finally {
      useTermsAcceptanceStore.setState({ accept: originalAccept });
    }
  });

  it('says why the person is signing in again after their session ended elsewhere', () => {
    const quiet = render(<LoginScreen />);
    expect(quiet.queryByTestId('cloud-session-ended-notice')).toBeNull();
    quiet.unmount();

    oweSignInForEndedSession();
    const screen = render(<LoginScreen />);
    expect(
      screen.getByText(
        /Unsent text stays on this device for 7 days, or until another account signs in here\./,
      ),
    ).toBeTruthy();
    screen.unmount();

    expect(render(<LoginScreen />).queryByTestId('cloud-session-ended-notice')).toBeNull();
  });

  it('leads to sign-in with the email when the session is lost on the Terms after signing up', async () => {
    const screen = render(<LoginScreen />);
    mockSignInCreate.mockResolvedValueOnce({
      error: { code: 'form_identifier_not_found', message: 'Identifier not found' },
    });
    fireEvent.changeText(screen.getByTestId('mobile-sign-in-email'), 'new@example.com');
    fireEvent.press(screen.getByTestId('mobile-sign-in-continue'));
    await waitFor(() => expect(mockSignUpCreate).toHaveBeenCalledTimes(1));

    mockIsSignedIn = true;
    mockUserId = 'new-person';
    mockClerkInstance = clerkSignedInAs('new-person', 'new@example.com');
    act(() => {
      useAdultEligibilityStore.setState({ userId: 'new-person', status: 'confirmed' });
      useTermsAcceptanceStore.setState({
        userId: 'new-person',
        status: 'required',
        currentVersion: 'current-policy',
      });
    });
    expect(screen.getByTestId('mobile-terms-review')).toBeTruthy();

    mockIsSignedIn = false;
    mockUserId = null;
    mockClerkInstance = null;
    act(() => useTermsAcceptanceStore.getState().reset());

    expect(screen.getByTestId('mobile-custom-sign-in')).toBeTruthy();
    expect(screen.getByTestId('mobile-sign-in-email').props.value).toBe('new@example.com');
    expect(screen.getByText('Your session ended. Sign in again to continue.')).toBeTruthy();
    expect(mockSignUpCreate).toHaveBeenCalledTimes(1);
  });

  it('says the Terms changed while it asks for the new version', () => {
    mockIsSignedIn = true;
    mockUserId = 'person-a';
    useAdultEligibilityStore.setState({ userId: 'person-a', status: 'confirmed' });
    useTermsAcceptanceStore.setState({
      userId: 'person-a',
      status: 'required',
      currentVersion: 'next-policy',
      error: 'The Terms changed. Review the current version before continuing.',
    });

    const screen = render(<LoginScreen />);

    expect(screen.getByTestId('mobile-terms-changed').props.children).toBe(
      'The Terms changed. Review the current version before continuing.',
    );
    expect(screen.getByTestId('mobile-terms-checkbox')).toBeTruthy();
  });
});
