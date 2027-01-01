import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useClerk, useSignIn } from '@clerk/expo';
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
  EntryOutlineButton,
  EntryPasswordReveal,
  EntryRule,
} from '@/src/ui/entry';
import {
  ACCOUNT_SUSPENDED_MESSAGE,
  authErrorMessage,
  isNativeAppleCancellation,
  suspensionAppealUrl,
} from './authErrorMessage';
import { openUntrustedUrlInAppBrowser } from '@/lib/safeOpenURL';
import {
  appleFlowWithoutSession,
  buildIncludesSignInWithApple,
  loginProvidersToRender,
} from '@/src/features/auth/services/loginProviders';
import {
  forgetRememberedAccount,
  readRememberedAccountForSignIn,
  REMEMBERED_EMAIL_METHOD,
  rememberAccount,
  type RememberedAccount,
  type RememberedAccountMethod,
} from '@/src/features/auth/services/rememberedAccount';
import { useHardwareBack } from '@/src/shared/hooks/useHardwareBackDismiss';
import { numberKeyboard } from '@/src/shared/utils/numberKeyboard';
import { AuthProviderList } from './AuthProviderList';
import { useAuthEmailFieldReveal } from './useAuthEmailFieldReveal';

WebBrowser.maybeCompleteAuthSession();

type SignInStep = 'email' | 'password' | 'code';

type CodeFactor = 'first' | 'second';

export function MobileSignIn({
  addingAccount = false,
  initialEmail,
  notice,
  onNativeFallback,
  onSignUp,
}: {
  addingAccount?: boolean;
  initialEmail?: string;
  notice?: ReactNode;
  onNativeFallback: () => void;
  onSignUp: (email?: string) => void;
}) {
  const clerk = useClerk();
  const { signIn, fetchStatus } = useSignIn();
  const signInRef = useRef(signIn);
  signInRef.current = signIn;
  const { startSSOFlow } = useSSO();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const appleSignInBuilt = Platform.OS === 'ios' && buildIncludesSignInWithApple();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const providers = loginProvidersToRender(
    resolveAuthProviders(process.env.EXPO_PUBLIC_AGI_AUTH_PROVIDERS),
    Platform.OS,
    appleSignInBuilt && appleAvailable,
  );
  const [step, setStep] = useState<SignInStep>('email');
  const [email, setEmail] = useState(initialEmail ?? '');
  const [admittedEmail, setAdmittedEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeFactor, setCodeFactor] = useState<CodeFactor>('first');
  const [codeRecipient, setCodeRecipient] = useState('');
  const [codeDeliveryFailed, setCodeDeliveryFailed] = useState(false);
  const [passwordShown, setPasswordShown] = useState(false);
  const [working, setWorking] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<AuthProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accountMissing, setAccountMissing] = useState(false);
  const [remembered, setRemembered] = useState<RememberedAccount | null>(null);
  const requestInFlight = useRef(false);
  const admittedEmailRef = useRef('');
  const busy = working || fetchStatus === 'fetching';
  const continueAsAccount =
    !addingAccount &&
    remembered &&
    (remembered.method === REMEMBERED_EMAIL_METHOD ||
      providers.some((provider) => provider.id === remembered.method))
      ? remembered
      : null;
  const emailCodeAvailable = signIn?.supportedFirstFactors.some(
    (factor) => factor.strategy === 'email_code',
  );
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

  useEffect(() => {
    let active = true;
    void readRememberedAccountForSignIn().then((account) => {
      if (active) setRemembered(account);
    });
    return () => {
      active = false;
    };
  }, []);

  const rememberSignedIn = async (method: RememberedAccountMethod, knownEmail?: string) => {
    const email = knownEmail ?? clerk.user?.primaryEmailAddress?.emailAddress;
    if (email) await rememberAccount({ email, method });
  };

  const perform = async (action: () => Promise<void>) => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setWorking(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(authErrorMessage(cause, 'sign-in'));
    } finally {
      requestInFlight.current = false;
      setWorking(false);
      setPendingProvider(null);
    }
  };

  const finalize = async () => {
    const result = await signInRef.current.finalize({
      navigate: ({ session }) => {
        if (session?.currentTask) onNativeFallback();
      },
    });
    if (result.error) {
      setError(authErrorMessage(result.error, 'sign-in'));
      return;
    }
    await rememberSignedIn(REMEMBERED_EMAIL_METHOD, admittedEmailRef.current);
  };

  const settleSSOResult = async (
    result: Awaited<ReturnType<typeof startSSOFlow>>,
    method: RememberedAccountMethod,
    knownEmail?: string,
  ) => {
    if (result.authSessionResult?.type === 'cancel' || result.authSessionResult?.type === 'dismiss')
      return;
    if (!result.authSessionResult && !result.createdSessionId) {
      setError('Sign-in is still loading. Please try again.');
      return;
    }
    if (
      result.createdSessionId ||
      result.signIn?.existingSession ||
      result.signUp?.existingSession
    ) {
      await rememberSignedIn(method, knownEmail);
      return;
    }
    if (result.authSessionResult?.type === 'success') onNativeFallback();
  };

  const startEnterpriseSso = async (identifier: string) => {
    const result = await withMobileSsoCallback((redirectUrl) =>
      startSSOFlow({
        strategy: 'enterprise_sso',
        identifier,
        redirectUrl,
      }),
    );
    await settleSSOResult(result, REMEMBERED_EMAIL_METHOD, identifier);
  };

  const resolveState = async (identifier: string) => {
    const current = signInRef.current;
    if (current.status === 'complete') {
      await finalize();
      return;
    }
    if (current.status !== 'needs_first_factor') {
      onNativeFallback();
      return;
    }
    if (current.supportedFirstFactors.some((factor) => factor.strategy === 'enterprise_sso')) {
      await startEnterpriseSso(identifier);
      return;
    }
    if (current.supportedFirstFactors.some((factor) => factor.strategy === 'password')) {
      setStep('password');
      return;
    }
    if (current.supportedFirstFactors.some((factor) => factor.strategy === 'email_code')) {
      await sendEmailCode('first');
      return;
    }
    onNativeFallback();
  };

  const continueAfterFirstFactor = async () => {
    const current = signInRef.current;
    if (current.status === 'complete') {
      await finalize();
      return;
    }
    const secondStepByEmail =
      (current.status === 'needs_second_factor' || current.status === 'needs_client_trust') &&
      current.supportedSecondFactors.some((factor) => factor.strategy === 'email_code');
    if (secondStepByEmail) {
      await sendEmailCode('second');
      return;
    }
    onNativeFallback();
  };

  const sendEmailCode = async (factor: CodeFactor) => {
    const current = signInRef.current;
    const emailFactor =
      factor === 'second'
        ? current.supportedSecondFactors.find((candidate) => candidate.strategy === 'email_code')
        : undefined;
    const sent =
      factor === 'first' ? await current.emailCode.sendCode() : await current.mfa.sendEmailCode();
    setCodeFactor(factor);
    setCodeRecipient(emailFactor?.strategy === 'email_code' ? emailFactor.safeIdentifier : '');
    setStep('code');
    setCode('');
    if (sent.error) {
      setCodeDeliveryFailed(true);
      setError(authErrorMessage(sent.error, 'send-code'));
      return;
    }
    setCodeDeliveryFailed(false);
  };

  const signInWithEmail = (typed: string, fromRememberedAccount = false) =>
    void perform(async () => {
      setAccountMissing(false);
      const identifier = typed.trim();
      if (!identifier) {
        setError('Enter your email address.');
        return;
      }
      if (!validateEmail(identifier)) {
        setError('Enter a valid email address.');
        return;
      }
      const result = await signInRef.current.create({ identifier });
      if (result.error) {
        const missing = classifyAuthError(result.error).kind === 'identifier_not_found';
        if (missing && !fromRememberedAccount) {
          onSignUp(identifier);
          return;
        }
        setAccountMissing(missing);
        setError(authErrorMessage(result.error, 'sign-in'));
        return;
      }
      setAdmittedEmail(identifier);
      admittedEmailRef.current = identifier;
      await resolveState(identifier);
    });

  const startEmail = (typed: string = email) => signInWithEmail(typed);

  const submitPassword = (typed: string = password) =>
    void perform(async () => {
      if (!typed) {
        setError('Enter your password.');
        return;
      }
      const result = await signInRef.current.password({ password: typed });
      if (result.error) {
        setError(authErrorMessage(result.error, 'sign-in'));
        return;
      }
      await continueAfterFirstFactor();
    });

  const submitCode = (entered: string = code) =>
    void perform(async () => {
      const value = entered.trim();
      if (!value) {
        setError('Enter the code from your email.');
        return;
      }
      const current = signInRef.current;
      const result =
        codeFactor === 'first'
          ? await current.emailCode.verifyCode({ code: value })
          : await current.mfa.verifyEmailCode({ code: value });
      if (result.error) {
        setError(authErrorMessage(result.error, 'sign-in'));
        return;
      }
      if (codeFactor === 'first') {
        await continueAfterFirstFactor();
        return;
      }
      if (signInRef.current.status === 'complete') await finalize();
      else onNativeFallback();
    });

  const resendCode = () =>
    void perform(async () => {
      await sendEmailCode(codeFactor);
    });

  const switchToEmailCode = () =>
    void perform(async () => {
      if (
        !signInRef.current.supportedFirstFactors.some((factor) => factor.strategy === 'email_code')
      )
        return;
      await sendEmailCode('first');
    });

  const startProvider = (provider: AuthProviderId) =>
    void perform(async () => {
      setPendingProvider(provider);
      const result = await withMobileSsoCallback((redirectUrl) =>
        startSSOFlow({
          strategy: `oauth_${provider}`,
          redirectUrl,
        }),
      );
      await settleSSOResult(result, provider);
    });

  const startApple = () =>
    void perform(async () => {
      if (!appleAvailable) return;
      setPendingProvider('apple');
      const before = { signIn: clerk.client?.signIn?.id, signUp: clerk.client?.signUp?.id };
      let result: Awaited<ReturnType<typeof startAppleAuthenticationFlow>>;
      try {
        result = await startAppleAuthenticationFlow();
      } catch (cause) {
        if (isNativeAppleCancellation(cause)) return;
        throw cause;
      }
      if (result.createdSessionId && result.setActive) {
        await result.setActive({
          session: result.createdSessionId,
          navigate: ({ session }) => {
            if (session?.currentTask) onNativeFallback();
          },
        });
        await rememberSignedIn('apple');
        return;
      }
      const outcome = appleFlowWithoutSession(result, before);
      if (outcome === 'not_loaded') setError('Sign-in is still loading. Please try again.');
      else if (outcome === 'incomplete') onNativeFallback();
    });

  const continueAs = (account: RememberedAccount) => {
    if (account.method === REMEMBERED_EMAIL_METHOD) {
      setEmail(account.email);
      signInWithEmail(account.email, true);
    } else if (account.method === 'apple') startApple();
    else startProvider(account.method);
  };

  const forgetAccount = () => {
    if (remembered && email.trim().toLowerCase() === remembered.email.toLowerCase()) setEmail('');
    setRemembered(null);
    void forgetRememberedAccount();
  };

  const changeEmail = () =>
    void perform(async () => {
      const result = await signInRef.current.reset();
      if (result.error) {
        setError(authErrorMessage(result.error, 'sign-in'));
        return;
      }
      setPassword('');
      setCode('');
      setCodeFactor('first');
      setCodeRecipient('');
      setCodeDeliveryFailed(false);
      setStep('email');
    });
  useHardwareBack(step !== 'email', changeEmail);

  const emailReveal = useAuthEmailFieldReveal();

  return (
    <EntryCard
      testID="mobile-custom-sign-in"
      scrollRef={emailReveal.scrollRef}
      scrollProps={emailReveal.scrollProps}
      notice={notice}
    >
      <EntryHeading>
        {step === 'email'
          ? addingAccount
            ? 'Add an account'
            : 'Log in or sign up'
          : step === 'password'
            ? 'Enter your password'
            : 'Check your email'}
      </EntryHeading>
      {step === 'email' ? (
        <>
          <View style={styles.choices}>
            <AuthProviderList
              form="sign-in"
              providers={providers}
              pending={pendingProvider}
              busy={busy}
              onApple={startApple}
              onProvider={startProvider}
            />
            {continueAsAccount ? (
              <EntryOutlineButton
                testID="mobile-sign-in-continue-as"
                label={`Continue as ${continueAsAccount.email}`}
                disabled={busy}
                onPress={() => continueAs(continueAsAccount)}
              />
            ) : null}
          </View>
          {continueAsAccount ? (
            <EntryLinkButton
              testID="mobile-sign-in-not-you"
              label="Not you?"
              accessibilityLabel={`Not you? Forget ${continueAsAccount.email} on this device`}
              disabled={busy}
              onPress={forgetAccount}
            />
          ) : null}
          {hasVisibleProvider || continueAsAccount ? <EntryRule label="or" /> : null}
          <View {...emailReveal.blockProps}>
            <EntryField
              label="Email address"
              inputRef={emailReveal.inputProps.ref}
              onFocus={emailReveal.inputProps.onFocus}
              onBlur={emailReveal.inputProps.onBlur}
              placeholder="name@example.com"
              testID="mobile-sign-in-email"
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setAccountMissing(false);
                setError(null);
              }}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitText={startEmail}
            />
            {error ? <EntryError>{error}</EntryError> : null}
            <EntryButton
              testID="mobile-sign-in-continue"
              label="Continue"
              busy={busy}
              unready={!email.trim()}
              onPress={() => startEmail()}
              style={styles.action}
            />
          </View>
        </>
      ) : (
        <>
          <EntryBody style={styles.lead}>
            {step === 'password'
              ? admittedEmail
              : codeDeliveryFailed
                ? `Couldn't send a code to ${codeRecipient || admittedEmail}. Try again.`
                : `Enter the code sent to ${codeRecipient || admittedEmail}.`}
          </EntryBody>
          {step === 'code' && codeDeliveryFailed ? null : (
            <View style={styles.field}>
              <EntryField
                key={step}
                label={step === 'password' ? 'Password' : 'Verification code'}
                autoFocus
                testID={step === 'password' ? 'mobile-sign-in-password' : 'mobile-sign-in-code'}
                placeholder={step === 'code' ? `${EMAIL_CODE_LENGTH}-digit code` : 'Your password'}
                value={step === 'password' ? password : code}
                onChangeText={
                  step === 'password'
                    ? (value) => {
                        setPassword(value);
                        setError(null);
                      }
                    : (value) => {
                        const digits = normalizeEmailCode(value);
                        setCode(digits);
                        setError(null);
                        if (isCompleteEmailCode(digits) && !busy) submitCode(digits);
                      }
                }
                secureTextEntry={step === 'password' && !passwordShown}
                keyboardType={step === 'code' ? numberKeyboard('number-pad') : 'default'}
                textContentType={step === 'code' ? 'oneTimeCode' : 'password'}
                autoComplete={step === 'code' ? 'one-time-code' : 'current-password'}
                autoCapitalize="none"
                autoCorrect={false}
                onSubmitText={
                  step === 'password'
                    ? submitPassword
                    : (text) => submitCode(normalizeEmailCode(text))
                }
                trailing={
                  step === 'password' ? (
                    <EntryPasswordReveal
                      testID="mobile-sign-in-show-password"
                      shown={passwordShown}
                      onToggle={() => setPasswordShown((shown) => !shown)}
                    />
                  ) : undefined
                }
              />
            </View>
          )}
          {error ? <EntryError>{error}</EntryError> : null}
          {step === 'code' && codeDeliveryFailed ? null : (
            <EntryButton
              testID={
                step === 'password'
                  ? 'mobile-sign-in-submit-password'
                  : 'mobile-sign-in-submit-code'
              }
              label="Continue"
              busy={busy}
              unready={!(step === 'password' ? password : code.trim())}
              onPress={() => (step === 'password' ? submitPassword() : submitCode())}
              style={styles.action}
            />
          )}
          <View style={styles.asides}>
            {step === 'code' ? (
              <EntryLinkButton label="Send a new code" disabled={busy} onPress={resendCode} />
            ) : null}
            {step === 'password' && emailCodeAvailable ? (
              <EntryLinkButton
                testID="mobile-sign-in-use-email-code"
                label="Use an email code instead"
                disabled={busy}
                onPress={switchToEmailCode}
              />
            ) : null}
            <EntryLinkButton label="Use a different email" disabled={busy} onPress={changeEmail} />
          </View>
        </>
      )}
      {error === ACCOUNT_SUSPENDED_MESSAGE ? (
        <EntryLinkButton
          testID="mobile-sign-in-appeal"
          label="Appeal this suspension"
          onPress={() => void openUntrustedUrlInAppBrowser(suspensionAppealUrl())}
        />
      ) : null}
      {accountMissing && step === 'email' ? (
        <EntryLinkButton
          testID="mobile-sign-in-account-missing-sign-up"
          label="Create an account instead"
          disabled={busy}
          onPress={() => onSignUp()}
        />
      ) : null}
      {step === 'email' ? (
        <EntryAgreement linkTestID="mobile-sign-in" style={styles.agreement} />
      ) : null}
      <EntryLinkButton
        testID="mobile-sign-in-native-options"
        label={step === 'password' ? 'Forgot password or try another way' : 'More sign-in options'}
        disabled={busy}
        onPress={onNativeFallback}
        style={step === 'email' ? styles.moreOptions : undefined}
      />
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
  moreOptions: { marginTop: 8 },
});
