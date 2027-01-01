import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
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
import {
  EMAIL_CODE_LENGTH,
  isCompleteEmailCode,
  normalizeEmailCode,
} from '@/src/features/auth/services/emailCode';
import {
  EntryAgreement,
  EntryBody,
  EntryButton,
  EntryCard,
  EntryError,
  EntryField,
  EntryHeading,
  EntryLinkButton,
  EntryRule,
} from '@/src/ui/entry';
import { authErrorMessage, isNativeAppleCancellation } from './authErrorMessage';
import {
  appleFlowWithoutSession,
  buildIncludesSignInWithApple,
  loginProvidersToRender,
} from '@/src/features/auth/services/loginProviders';
import { useHardwareBack } from '@/src/shared/hooks/useHardwareBackDismiss';
import { numberKeyboard } from '@/src/shared/utils/numberKeyboard';
import { AuthProviderList } from './AuthProviderList';
import { useAuthEmailFieldReveal } from './useAuthEmailFieldReveal';
import { SignUpPasswordStep } from './SignUpPasswordStep';

const PASSWORD_FIELD = 'password';

WebBrowser.maybeCompleteAuthSession();

export function MobileSignUp({
  onNativeFallback,
  onSignIn,
  initialEmail,
  notice,
}: {
  onNativeFallback: () => void;
  onSignIn: () => void;
  initialEmail?: string;
  notice?: ReactNode;
}) {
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

  const startEmail = useCallback(
    async (typed: string = email) => {
      const emailAddress = typed.trim();
      if (!emailAddress) {
        setError('Enter your email address.');
        return;
      }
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
    },
    [email, runRequest],
  );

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

  const verifyEmail = async (entered: string = code) => {
    if (codeDeliveryFailed) return;
    if (!entered.trim()) {
      setError('Enter the code from your email.');
      return;
    }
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
  useHardwareBack(verifying, () => void returnToEmail());

  const emailReveal = useAuthEmailFieldReveal();

  if (openingVerification) return <LoadingIndicator />;

  return (
    <EntryCard
      testID="mobile-custom-sign-up"
      scrollRef={emailReveal.scrollRef}
      scrollProps={emailReveal.scrollProps}
      notice={notice}
    >
      <EntryHeading>
        {creatingPassword
          ? 'Create a password'
          : verifying
            ? 'Check your email'
            : 'Create an account'}
      </EntryHeading>
      {creatingPassword && verificationEmail ? (
        <SignUpPasswordStep
          email={verificationEmail}
          busy={busy}
          error={error}
          onSubmit={(password) => void submitPassword(password)}
          onUseDifferentEmail={() => void returnToEmail()}
        />
      ) : verifying ? (
        <>
          <EntryBody style={styles.lead}>
            {codeDeliveryFailed
              ? `Couldn't send a code to ${verificationEmail}. Try again.`
              : `Enter the code sent to ${verificationEmail}.`}
          </EntryBody>
          {codeDeliveryFailed ? null : (
            <View style={styles.field}>
              <EntryField
                testID="mobile-sign-up-code"
                label="Verification code"
                autoFocus
                placeholder={`${EMAIL_CODE_LENGTH}-digit code`}
                value={code}
                onChangeText={(value) => {
                  const digits = normalizeEmailCode(value);
                  setCode(digits);
                  setError(null);
                  if (isCompleteEmailCode(digits) && !busy) void verifyEmail(digits);
                }}
                keyboardType={numberKeyboard('number-pad')}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                autoCapitalize="none"
                returnKeyType="go"
                onSubmitText={(text) => void verifyEmail(normalizeEmailCode(text))}
              />
            </View>
          )}
          {error ? <EntryError>{error}</EntryError> : null}
          {codeDeliveryFailed ? null : (
            <EntryButton
              testID="mobile-sign-up-verify"
              label="Continue"
              busy={busy}
              unready={!code.trim()}
              onPress={() => void verifyEmail()}
              style={styles.action}
            />
          )}
          <View style={styles.asides}>
            <EntryLinkButton
              label="Send a new code"
              disabled={busy}
              onPress={() => void resendEmail()}
            />
            <EntryLinkButton
              label="Use a different email"
              disabled={busy}
              onPress={() => void returnToEmail()}
            />
          </View>
        </>
      ) : (
        <>
          <View style={styles.choices}>
            <AuthProviderList
              form="sign-up"
              providers={providers}
              pending={pendingProvider}
              busy={busy}
              onApple={() => void startApple()}
              onProvider={(provider) => void startProvider(provider)}
            />
          </View>
          {hasVisibleProvider ? <EntryRule label="or" /> : null}
          <View {...emailReveal.blockProps}>
            <EntryField
              label="Email address"
              inputRef={emailReveal.inputProps.ref}
              onFocus={emailReveal.inputProps.onFocus}
              onBlur={emailReveal.inputProps.onBlur}
              placeholder="name@example.com"
              testID="mobile-sign-up-email"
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
              onSubmitText={(text) => void startEmail(text)}
            />
            {error ? <EntryError>{error}</EntryError> : null}
            <EntryButton
              testID="mobile-sign-up-continue"
              label="Continue"
              busy={busy}
              unready={!email.trim()}
              onPress={() => void startEmail()}
              style={styles.action}
            />
          </View>
        </>
      )}
      {accountExists && !verifying ? (
        <EntryLinkButton
          testID="mobile-sign-up-account-exists-sign-in"
          label="Log in instead"
          disabled={busy}
          onPress={onSignIn}
        />
      ) : null}
      {socialRecoveryAvailable ? (
        <EntryLinkButton
          testID="mobile-sign-up-native-recovery"
          label="Continue with another sign-up method"
          onPress={onNativeFallback}
        />
      ) : null}
      {!verifying ? (
        <>
          <EntryAgreement act="signing up" linkTestID="mobile-sign-up" style={styles.agreement} />
          {accountExists ? null : (
            <EntryLinkButton
              label="Log in"
              accessibilityLabel="Already have an account? Log in"
              lead="Already have an account?"
              disabled={busy}
              onPress={onSignIn}
              style={styles.switch}
            />
          )}
        </>
      ) : null}
    </EntryCard>
  );
}

const styles = StyleSheet.create({
  lead: { marginTop: 8 },
  choices: { marginTop: 24, gap: 10 },
  field: { marginTop: 24 },
  action: { marginTop: 20 },
  asides: { marginTop: 12 },
  agreement: { marginTop: 14 },
  switch: { marginTop: 8 },
});
