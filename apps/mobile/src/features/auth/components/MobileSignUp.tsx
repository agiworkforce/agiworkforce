import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useClerk, useSignUp } from '@clerk/expo';
import { useSignInWithApple } from '@clerk/expo/apple';
import { useSSO } from '@clerk/expo/experimental';
import * as AppleAuthentication from 'expo-apple-authentication';
import { withMobileSsoCallback } from '../services/mobileSsoCallback';
import * as WebBrowser from 'expo-web-browser';
import {
  classifyAuthError,
  resolveAuthProviders,
  type AuthProviderId,
} from '@agiworkforce/client-runtime';
import { validateEmail } from '@agiworkforce/utils';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import {
  EMAIL_CODE_LENGTH,
  isCompleteEmailCode,
  normalizeEmailCode,
} from '@/src/features/auth/services/emailCode';
import { Text } from '@/components/ui/Text';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { useTheme } from '@/src/ui/theme';
import { radii, typeScale } from '@/src/ui/theme/tokens';
import { authErrorMessage, isNativeAppleCancellation } from './authErrorMessage';
import {
  appleFlowWithoutSession,
  buildIncludesSignInWithApple,
  loginProvidersToRender,
} from '@/src/features/auth/services/loginProviders';
import { keyboardAvoidingBehavior } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { useAuthEmailFieldReveal } from './useAuthEmailFieldReveal';
import { SignUpPasswordStep } from './SignUpPasswordStep';

const PASSWORD_FIELD = 'password';

WebBrowser.maybeCompleteAuthSession();

export function MobileSignUp({
  onNativeFallback,
  onSignIn,
  initialEmail,
}: {
  onNativeFallback: () => void;
  onSignIn: () => void;
  initialEmail?: string;
}) {
  const { colors, isDark } = useTheme();
  const clerk = useClerk();
  const { signUp, fetchStatus } = useSignUp();
  const signUpRef = useRef(signUp);
  signUpRef.current = signUp;
  const { startSSOFlow } = useSSO();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const appleSignInBuilt = Platform.OS === 'ios' && buildIncludesSignInWithApple();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const providers = loginProvidersToRender(
    resolveAuthProviders(process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS),
    Platform.OS,
    appleSignInBuilt && appleAvailable,
  );
  const [email, setEmail] = useState(initialEmail ?? '');
  const pendingEmail = useRef(initialEmail);
  const [openingVerification, setOpeningVerification] = useState(Boolean(initialEmail));
  const [code, setCode] = useState('');
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [creatingPassword, setCreatingPassword] = useState(false);
  const [codeDeliveryFailed, setCodeDeliveryFailed] = useState(false);
  const [working, setWorking] = useState(false);
  const requestInFlight = useRef(false);
  const [pendingProvider, setPendingProvider] = useState<AuthProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accountExists, setAccountExists] = useState(false);
  const [socialRecoveryAvailable, setSocialRecoveryAvailable] = useState(false);
  const busy = fetchStatus === 'fetching' || pendingProvider !== null || working;
  const verifying = verificationEmail !== null;
  const hasVisibleProvider = providers.length > 0;

  useEffect(() => {
    if (!appleSignInBuilt) return;
    let active = true;
    void AppleAuthentication.isAvailableAsync()
      .then((available) => {
        if (active) setAppleAvailable(available);
      })
      .catch(() => {
        if (active) setAppleAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [appleSignInBuilt]);

  const runRequest = useCallback(
    async (request: () => Promise<void>) => {
      if (requestInFlight.current || busy) return;
      requestInFlight.current = true;
      setWorking(true);
      try {
        await request();
      } finally {
        requestInFlight.current = false;
        setWorking(false);
      }
    },
    [busy],
  );

  const startEmail = useCallback(async () => {
    const emailAddress = email.trim();
    if (!emailAddress) return;
    if (!validateEmail(emailAddress)) {
      setError('Enter a valid email address.');
      return;
    }
    await runRequest(async () => {
      setError(null);
      setAccountExists(false);
      setCodeDeliveryFailed(false);
      setSocialRecoveryAvailable(false);
      try {
        const created = await signUpRef.current.create({ emailAddress, legalAccepted: true });
        if (created.error) {
          const exists = classifyAuthError(created.error).kind === 'identifier_exists';
          setAccountExists(exists);
          setError(authErrorMessage(created.error, 'sign-up'));
          return;
        }
        setVerificationEmail(emailAddress);
        const sent = await signUpRef.current.verifications.sendEmailCode();
        if (sent.error) {
          setCodeDeliveryFailed(true);
          setError(authErrorMessage(sent.error, 'send-code'));
        }
      } catch (cause) {
        const exists = classifyAuthError(cause).kind === 'identifier_exists';
        setAccountExists(exists);
        setCodeDeliveryFailed(!exists);
        setError(authErrorMessage(cause, 'sign-up'));
      }
    });
  }, [email, runRequest]);

  useEffect(() => {
    if (!pendingEmail.current || busy) return;
    pendingEmail.current = undefined;
    void startEmail().finally(() => setOpeningVerification(false));
  }, [busy, startEmail]);

  const resendEmail = async () => {
    await runRequest(async () => {
      setError(null);
      try {
        const sent = await signUpRef.current.verifications.sendEmailCode();
        if (sent.error) {
          setCodeDeliveryFailed(true);
          setError(authErrorMessage(sent.error, 'send-code'));
        } else {
          setCodeDeliveryFailed(false);
        }
      } catch (cause) {
        setCodeDeliveryFailed(true);
        setError(authErrorMessage(cause, 'send-code'));
      }
    });
  };

  // An instance that requires a password asks for it after the address is proven, as
  // the website does; any other missing field goes to the native flow.
  const finishSignUp = async () => {
    const current = signUpRef.current;
    if (current.status !== 'complete') {
      const missing = current.missingFields ?? [];
      if (missing.length === 1 && missing[0] === PASSWORD_FIELD) {
        setCreatingPassword(true);
        return;
      }
      onNativeFallback();
      return;
    }
    const finalized = await current.finalize({
      navigate: ({ session }) => {
        if (session?.currentTask) onNativeFallback();
      },
    });
    if (finalized.error) setError(authErrorMessage(finalized.error, 'sign-up'));
  };

  const submitPassword = async (password: string) => {
    await runRequest(async () => {
      setError(null);
      try {
        const saved = await signUpRef.current.password({ password });
        if (saved.error) {
          setError(authErrorMessage(saved.error, 'sign-up'));
          return;
        }
        await finishSignUp();
      } catch (cause) {
        setError(authErrorMessage(cause, 'sign-up'));
      }
    });
  };

  const canVerifyCode = !busy && code.trim().length > 0;

  const verifyEmail = async (entered: string = code) => {
    if (!entered.trim() || codeDeliveryFailed) return;
    await runRequest(async () => {
      setError(null);
      try {
        const verified = await signUpRef.current.verifications.verifyEmailCode({
          code: entered.trim(),
        });
        if (verified.error) {
          setError(authErrorMessage(verified.error, 'sign-up'));
          return;
        }
        await finishSignUp();
      } catch (cause) {
        setError(authErrorMessage(cause, 'sign-up'));
      }
    });
  };

  const startProvider = async (provider: AuthProviderId) => {
    await runRequest(async () => {
      setPendingProvider(provider);
      setError(null);
      setSocialRecoveryAvailable(false);
      try {
        const result = await withMobileSsoCallback((redirectUrl) =>
          startSSOFlow({ strategy: `oauth_${provider}`, redirectUrl }),
        );
        if (
          result.authSessionResult?.type === 'cancel' ||
          result.authSessionResult?.type === 'dismiss'
        )
          return;
        if (!result.authSessionResult && !result.createdSessionId) {
          setError('Sign-in is still loading. Please try again.');
          return;
        }
        if (
          result.authSessionResult?.type === 'success' &&
          !result.createdSessionId &&
          !result.signIn?.existingSession &&
          !result.signUp?.existingSession
        ) {
          onNativeFallback();
        }
      } catch (cause) {
        setError(authErrorMessage(cause, 'sign-up'));
        setSocialRecoveryAvailable(true);
      } finally {
        setPendingProvider(null);
      }
    });
  };

  const startApple = async () => {
    if (!appleAvailable) return;
    await runRequest(async () => {
      setPendingProvider('apple');
      setError(null);
      setSocialRecoveryAvailable(false);
      try {
        const before = { signIn: clerk.client?.signIn?.id, signUp: clerk.client?.signUp?.id };
        const result = await startAppleAuthenticationFlow();
        if (result.createdSessionId && result.setActive) {
          await result.setActive({
            session: result.createdSessionId,
            navigate: ({ session }) => {
              if (session?.currentTask) onNativeFallback();
            },
          });
          return;
        }
        const outcome = appleFlowWithoutSession(result, before);
        if (outcome === 'not_loaded') setError('Sign-in is still loading. Please try again.');
        else if (outcome === 'incomplete') onNativeFallback();
      } catch (cause) {
        if (isNativeAppleCancellation(cause)) return;
        setError(authErrorMessage(cause, 'sign-up'));
        setSocialRecoveryAvailable(true);
      } finally {
        setPendingProvider(null);
      }
    });
  };

  const returnToEmail = async () => {
    await runRequest(async () => {
      try {
        const reset = await signUpRef.current.reset();
        if (reset.error) {
          setError(authErrorMessage(reset.error, 'sign-up'));
          return;
        }
        if (initialEmail) {
          onSignIn();
          return;
        }
        setVerificationEmail(null);
        setCreatingPassword(false);
        setCodeDeliveryFailed(false);
        setCode('');
        setError(null);
      } catch (cause) {
        setError(authErrorMessage(cause, 'sign-up'));
      }
    });
  };

  const emailReveal = useAuthEmailFieldReveal();

  if (openingVerification) return <LoadingIndicator />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={keyboardAvoidingBehavior('screen')}
      testID="mobile-custom-sign-up"
    >
      <ScrollView
        ref={emailReveal.scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'flex-start',
          paddingHorizontal: 24,
          paddingTop: 28,
          paddingBottom: 32,
        }}
        {...emailReveal.scrollProps}
      >
        <View style={{ width: '100%', maxWidth: 392, alignSelf: 'center' }}>
          <Text
            accessibilityRole="header"
            style={{
              color: colors.textPrimary,
              fontSize: typeScale.largeTitle,
              fontWeight: '700',
              textAlign: 'left',
              marginBottom: 24,
            }}
          >
            {creatingPassword
              ? 'Create a password'
              : verifying
                ? 'Verify your email'
                : 'Create an account'}
          </Text>
          {creatingPassword && verificationEmail ? (
            <SignUpPasswordStep
              email={verificationEmail}
              busy={busy}
              onSubmit={(password) => void submitPassword(password)}
              onUseDifferentEmail={() => void returnToEmail()}
            />
          ) : verifying ? (
            <>
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: typeScale.body,
                  textAlign: 'center',
                  marginBottom: 24,
                }}
              >
                {codeDeliveryFailed
                  ? `We couldn't send a code to ${verificationEmail}. Try sending a new code.`
                  : `Enter the code sent to ${verificationEmail}.`}
              </Text>
              {!codeDeliveryFailed ? (
                <>
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontSize: typeScale.subhead,
                      fontWeight: '600',
                      textAlign: 'center',
                      marginBottom: 10,
                    }}
                  >
                    Verification code
                  </Text>
                  <TextInput
                    testID="mobile-sign-up-code"
                    accessibilityLabel="Verification code"
                    autoFocus
                    placeholder={`${EMAIL_CODE_LENGTH}-digit code`}
                    placeholderTextColor={colors.textMuted}
                    value={code}
                    onChangeText={(value) => {
                      const digits = normalizeEmailCode(value);
                      setCode(digits);
                      if (isCompleteEmailCode(digits) && !busy) void verifyEmail(digits);
                    }}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="one-time-code"
                    autoCapitalize="none"
                    returnKeyType="go"
                    onSubmitEditing={() => {
                      if (canVerifyCode) void verifyEmail();
                    }}
                    style={{
                      minHeight: 52,
                      borderRadius: radii.xl,
                      borderWidth: 1,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                      backgroundColor: colors.surfaceElevated,
                      fontSize: typeScale.callout,
                      textAlign: 'center',
                      paddingHorizontal: 20,
                    }}
                  />
                  <Pressable
                    testID="mobile-sign-up-verify"
                    accessibilityRole="button"
                    disabled={!canVerifyCode}
                    onPress={() => void verifyEmail()}
                    style={{
                      minHeight: 52,
                      borderRadius: radii.xl,
                      backgroundColor: colors.textPrimary,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginTop: 28,
                      opacity: busy || !code.trim() ? 0.5 : 1,
                    }}
                  >
                    {busy ? (
                      <LoadingIndicator />
                    ) : (
                      <Text
                        style={{
                          color: colors.surfaceBase,
                          fontSize: typeScale.callout,
                          fontWeight: '600',
                        }}
                      >
                        Verify and continue
                      </Text>
                    )}
                  </Pressable>
                </>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void resendEmail()}
                style={{
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 8,
                }}
              >
                <Text style={{ color: colors.teal }}>Send a new code</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void returnToEmail()}
                style={{
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 12,
                }}
              >
                <Text style={{ color: colors.textSecondary }}>Use a different email</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={{ gap: 12 }}>
                {providers.map((provider) =>
                  provider.id === 'apple' ? (
                    <View
                      key={provider.id}
                      testID="mobile-sign-up-apple"
                      pointerEvents={busy ? 'none' : 'auto'}
                      style={{ opacity: busy ? 0.5 : 1 }}
                    >
                      <AppleAuthentication.AppleAuthenticationButton
                        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                        buttonStyle={
                          isDark
                            ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                            : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                        }
                        cornerRadius={radii.xl}
                        style={{ height: 52, width: '100%' }}
                        onPress={() => void startApple()}
                      />
                    </View>
                  ) : (
                    <Pressable
                      key={provider.id}
                      testID={`mobile-sign-up-${provider.id}`}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => void startProvider(provider.id)}
                      style={{
                        minHeight: 52,
                        borderRadius: radii.xl,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceElevated,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: busy ? 0.5 : 1,
                      }}
                    >
                      <Text
                        style={{
                          color: colors.textPrimary,
                          fontSize: typeScale.callout,
                          fontWeight: '500',
                        }}
                      >
                        {pendingProvider === provider.id
                          ? 'Opening…'
                          : `Continue with ${provider.label}`}
                      </Text>
                    </Pressable>
                  ),
                )}
              </View>
              {hasVisibleProvider ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    marginVertical: 24,
                  }}
                >
                  <View style={{ height: 1, flex: 1, backgroundColor: colors.border }} />
                  <Text
                    style={{
                      color: colors.textMuted,
                      fontSize: typeScale.footnote,
                      fontWeight: '600',
                    }}
                  >
                    OR
                  </Text>
                  <View style={{ height: 1, flex: 1, backgroundColor: colors.border }} />
                </View>
              ) : null}
              <View {...emailReveal.blockProps}>
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontSize: typeScale.subhead,
                    fontWeight: '600',
                    textAlign: 'left',
                    marginBottom: 8,
                  }}
                >
                  Email address
                </Text>
                <TextInput
                  {...emailReveal.inputProps}
                  testID="mobile-sign-up-email"
                  accessibilityLabel="Email address"
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value);
                    setAccountExists(false);
                    setError(null);
                  }}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={() => void startEmail()}
                  style={{
                    minHeight: 52,
                    borderRadius: radii.xl,
                    borderWidth: 1,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                    backgroundColor: colors.surfaceElevated,
                    fontSize: typeScale.callout,
                    textAlign: 'left',
                    paddingHorizontal: 16,
                  }}
                />
                <Pressable
                  testID="mobile-sign-up-continue"
                  accessibilityRole="button"
                  disabled={busy || !email.trim()}
                  onPress={() => void startEmail()}
                  style={{
                    minHeight: 52,
                    borderRadius: radii.xl,
                    backgroundColor: colors.textPrimary,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginTop: 28,
                    opacity: busy || !email.trim() ? 0.5 : 1,
                  }}
                >
                  {busy ? (
                    <LoadingIndicator />
                  ) : (
                    <Text
                      style={{
                        color: colors.surfaceBase,
                        fontSize: typeScale.callout,
                        fontWeight: '600',
                      }}
                    >
                      Continue
                    </Text>
                  )}
                </Pressable>
              </View>
            </>
          )}
          {error ? (
            <Text
              accessibilityRole="alert"
              style={{
                color: colors.agentError,
                textAlign: 'center',
                fontSize: typeScale.subhead,
                marginTop: 14,
              }}
            >
              {error}
            </Text>
          ) : null}
          {accountExists && !verifying ? (
            <Pressable
              testID="mobile-sign-up-account-exists-sign-in"
              accessibilityRole="button"
              disabled={busy}
              onPress={onSignIn}
              style={{
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 8,
              }}
            >
              <Text style={{ color: colors.teal, fontSize: typeScale.subhead, fontWeight: '600' }}>
                Log in instead
              </Text>
            </Pressable>
          ) : null}
          {socialRecoveryAvailable ? (
            <Pressable
              testID="mobile-sign-up-native-recovery"
              accessibilityRole="button"
              onPress={onNativeFallback}
              style={{
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 8,
              }}
            >
              <Text style={{ color: colors.teal, fontSize: typeScale.subhead, fontWeight: '600' }}>
                Continue with another sign-up method
              </Text>
            </Pressable>
          ) : null}
          {!verifying ? (
            <>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 28,
                }}
              >
                <Text style={{ color: colors.textSecondary, fontSize: typeScale.subhead }}>
                  Already have an account?
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={onSignIn}
                  style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}
                >
                  <Text
                    style={{ color: colors.teal, fontSize: typeScale.subhead, fontWeight: '600' }}
                  >
                    Log in
                  </Text>
                </Pressable>
              </View>
              <Text
                style={{
                  color: colors.textSecondary,
                  textAlign: 'center',
                  fontSize: typeScale.footnote,
                  lineHeight: 20,
                  marginTop: 16,
                }}
              >
                By signing up, you agree to the{' '}
                <Text
                  accessibilityRole="link"
                  onPress={() => void openWebContentPage('/terms')}
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.footnote,
                    lineHeight: 20,
                    textDecorationLine: 'underline',
                  }}
                >
                  Terms of Use
                </Text>{' '}
                and acknowledge the{' '}
                <Text
                  accessibilityRole="link"
                  onPress={() => void openWebContentPage('/privacy')}
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.footnote,
                    lineHeight: 20,
                    textDecorationLine: 'underline',
                  }}
                >
                  Privacy Policy
                </Text>
                .
              </Text>
            </>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
