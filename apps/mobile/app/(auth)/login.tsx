import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@clerk/expo';
import { AuthView } from '@clerk/expo/native-components';
import { Check, X } from 'lucide-react-native';
import { AgiMark } from '@/components/ui/AgiMark';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { CLERK_NATIVE_AUTH_OPTIONS } from '@/src/integrations/clerk';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import {
  clearPostAuthIntent,
  parsePostAuthIntent,
  POST_AUTH_INTENT_PARAM,
  stagePostAuthIntent,
} from '@/src/features/auth/services/postAuthIntent';
import {
  completePendingPostAuthIntentForLoadedSession,
  resetPostAuthDestinationToLocal,
} from '@/src/features/auth/actions/postAuthIntent';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { useTierStore } from '@/src/features/billing/store';
import { useTermsAcceptanceStore } from '@/src/features/auth/store/termsAcceptanceStore';
import {
  adultEligibilityNeedsAnswer,
  isAdultEligibilityConfirmed,
  useAdultEligibilityStore,
} from '@/src/features/auth/store/adultEligibilityStore';
import { AccountAgeCheck } from '@/src/features/auth/components/AccountAgeCheck';
import { markAccountSetUpThisSession } from '@/src/features/onboarding/promptCoordinator';
import { useAuthStore } from '@/src/features/auth/store';
import {
  clearEndedSessionNotice,
  useEndedSessionNotice,
} from '@/src/features/auth/services/endedSession';
import { KEPT_UNSENT_WORK_DAYS } from '@/src/features/auth/services/keptUnsentWork';
import { isLoggedOutClerkSession } from '@/src/features/auth/services/clerkSessionRecord';
import { logOutOrReport } from '@/src/features/accounts/confirmSignOut';
import {
  activeDeviceAccount,
  activeDeviceSessionId,
  getDeviceAccountsClerk,
  readDeviceAccounts,
} from '@/src/features/accounts/deviceAccounts';
import { isAgeGateConfirmed } from '@/src/features/auth/services/ageGate';
import { MobileSignUp } from '@/src/features/auth/components/MobileSignUp';
import { MobileSignIn } from '@/src/features/auth/components/MobileSignIn';
import {
  ADD_ACCOUNT_PARAM,
  ADD_ACCOUNT_PARAM_VALUE,
  endCloudAccountAddition,
  isCloudAccountAdditionOpenFor,
} from '@/src/features/auth/services/accountAddition';

const TERMS_CHECKBOX_SIZE = 22;
// The checkbox sits on the first line of the agreement, however many lines it wraps to.
const TERMS_LINE_HEIGHT = 22;

export default function LoginScreen() {
  const { t } = useTranslation();
  const [authMode, setAuthMode] = useState<'signIn' | 'signUp'>('signIn');
  const [signupEmail, setSignupEmail] = useState<string>();
  const [nativeSignUpFallback, setNativeSignUpFallback] = useState(false);
  const [nativeSignInFallback, setNativeSignInFallback] = useState(false);
  const sessionEndedElsewhere = useEndedSessionNotice((state) => state.due);
  const [sessionLostHere, setSessionLostHere] = useState(false);
  const [signInEmail, setSignInEmail] = useState<string>();
  const heldSession = useRef(false);
  const leaving = useRef(false);
  const router = useRouter();
  const colors = useThemeColors();
  const clerkAuth = useAuth(CLERK_NATIVE_AUTH_OPTIONS);
  const { isLoaded, userId } = clerkAuth;
  const isSignedIn = clerkAuth.isSignedIn && !isLoggedOutClerkSession(clerkAuth.sessionId);
  const cloudUnlocked = useWaitlistStore((state) => state.cloudUnlocked);
  const subscriptionTier = useTierStore((state) => state.tier);
  const termsUserId = useTermsAcceptanceStore((state) => state.userId);
  const termsStatus = useTermsAcceptanceStore((state) => state.status);
  const termsVersion = useTermsAcceptanceStore((state) => state.currentVersion);
  const termsError = useTermsAcceptanceStore((state) => state.error);
  const eligibilityUserId = useAdultEligibilityStore((state) => state.userId);
  const eligibilityStatus = useAdultEligibilityStore((state) => state.status);
  const eligibility = { userId: eligibilityUserId, status: eligibilityStatus };
  const adultConfirmed = isAdultEligibilityConfirmed(eligibility, userId);
  const cloudAdmitted = termsUserId === userId && termsStatus === 'accepted' && adultConfirmed;
  const completionRef = useRef({ isSignedIn, cloudAdmitted, cloudUnlocked });
  completionRef.current = { isSignedIn, cloudAdmitted, cloudUnlocked };
  const [termsConfirmation, setTermsConfirmation] = useState<{
    userId: string;
    version: string;
  } | null>(null);
  const termsConfirmed =
    termsStatus === 'required' &&
    termsConfirmation?.userId === userId &&
    termsConfirmation?.version === termsVersion;
  const params = useLocalSearchParams<{
    postAuthIntent?: string | string[];
    addAccount?: string | string[];
  }>();
  const postAuthIntent = parsePostAuthIntent(params[POST_AUTH_INTENT_PARAM]);
  const [additionFromUserId] = useState<string | null>(() =>
    params[ADD_ACCOUNT_PARAM] === ADD_ACCOUNT_PARAM_VALUE &&
    isSignedIn &&
    userId &&
    isCloudAccountAdditionOpenFor(userId)
      ? userId
      : null,
  );
  const addingAccount = additionFromUserId !== null && userId === additionFromUserId;
  const additionRef = useRef({ additionFromUserId, userId });
  additionRef.current = { additionFromUserId, userId };

  useLayoutEffect(() => {
    if (additionFromUserId) return;
    if (postAuthIntent) {
      stagePostAuthIntent(postAuthIntent);
      completePendingPostAuthIntentForLoadedSession({
        isLoaded,
        isSignedIn: isSignedIn === true,
        userId,
        termsAccepted: cloudAdmitted,
        cloudUnlocked,
        subscriptionTier,
      });
      return;
    }
    clearPostAuthIntent();
    resetPostAuthDestinationToLocal();
  }, [
    additionFromUserId,
    cloudAdmitted,
    cloudUnlocked,
    isLoaded,
    isSignedIn,
    postAuthIntent,
    subscriptionTier,
    userId,
  ]);

  useEffect(() => {
    if (isSignedIn) markAccountSetUpThisSession();
  }, [isSignedIn]);

  // The forms start over as soon as one of them has signed the person in, so a
  // session that ends on the Terms or age question leads to sign-in and never
  // submits the finished sign-up a second time.
  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      if (heldSession.current && !leaving.current) setSessionLostHere(true);
      heldSession.current = false;
      return;
    }
    heldSession.current = true;
    clearEndedSessionNotice();
    setSessionLostHere(false);
    if (addingAccount) return;
    const email = activeDeviceAccount(readDeviceAccounts(getDeviceAccountsClerk()))?.email;
    setSignInEmail((known) => email ?? signupEmail ?? known);
    setAuthMode('signIn');
    setSignupEmail(undefined);
    setNativeSignInFallback(false);
    setNativeSignUpFallback(false);
  }, [addingAccount, isLoaded, isSignedIn, signupEmail, userId]);

  useEffect(() => clearEndedSessionNotice, []);

  useEffect(
    () => () => {
      const addition = additionRef.current;
      if (addition.additionFromUserId) {
        endCloudAccountAddition({ cancelled: addition.userId === addition.additionFromUserId });
        return;
      }
      if (!isAgeGateConfirmed()) return;
      const completion = completionRef.current;
      if (completion.isSignedIn && completion.cloudAdmitted && completion.cloudUnlocked) return;
      if (clearPostAuthIntent()) resetPostAuthDestinationToLocal();
    },
    [],
  );

  const handleDismiss = () => {
    leaving.current = true;
    if (addingAccount) {
      endCloudAccountAddition({ cancelled: true });
      if (router.canGoBack()) router.back();
      else router.replace('/(app)/settings');
      return;
    }
    clearPostAuthIntent();
    resetPostAuthDestinationToLocal();
    router.replace('/(app)');
  };

  const handleSignOut = () => {
    void logOutOrReport(useAuthStore.getState().signOut()).then((left) => {
      if (!left) return;
      // Another account of this device may have taken over, with its own way on staged.
      const clerk = getDeviceAccountsClerk();
      if (clerk && activeDeviceSessionId(clerk)) router.replace('/(app)');
      else handleDismiss();
    });
  };

  if (!FEATURES.auth) return <Redirect href="/(app)" />;
  if (isLoaded && isSignedIn && !addingAccount) {
    if (userId && adultEligibilityNeedsAnswer(eligibility, userId)) {
      return (
        <AccountAgeCheck
          userId={userId}
          onContinueLocal={handleDismiss}
          onSignOut={handleSignOut}
        />
      );
    }
    if (
      adultConfirmed &&
      termsUserId === userId &&
      (termsStatus === 'required' || termsStatus === 'error')
    ) {
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.surfaceBase }}>
          <ScrollView
            testID="mobile-terms-review"
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 24, flexGrow: 1 }}
          >
            <View style={{ ...contentColumn('form'), gap: 18 }}>
              <Text
                style={{ color: colors.textPrimary, fontSize: typeScale.title2, fontWeight: '700' }}
              >
                {termsStatus === 'required'
                  ? 'Review the Terms for AGI Cloud'
                  : 'AGI Cloud sign-in could not finish'}
              </Text>
              <Text
                style={{ color: colors.textSecondary, fontSize: typeScale.subhead, lineHeight: 21 }}
              >
                {termsStatus === 'required'
                  ? `Version dated ${termsVersion}. Your agreement will be recorded with your account.`
                  : termsError}
              </Text>
              {termsStatus === 'required' && termsError ? (
                <Text
                  testID="mobile-terms-changed"
                  accessibilityRole="alert"
                  style={{
                    color: colors.agentError,
                    fontSize: typeScale.subhead,
                    lineHeight: 21,
                  }}
                >
                  {termsError}
                </Text>
              ) : null}
              {termsStatus === 'required' ? (
                <>
                  <Pressable
                    testID="mobile-terms-checkbox"
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: termsConfirmed }}
                    onPress={() => {
                      if (!userId || !termsVersion) return;
                      setTermsConfirmation(
                        termsConfirmed ? null : { userId, version: termsVersion },
                      );
                    }}
                    style={{
                      minHeight: 48,
                      paddingVertical: 4,
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                      gap: 12,
                    }}
                  >
                    <View
                      testID="mobile-terms-checkbox-box"
                      style={{
                        width: TERMS_CHECKBOX_SIZE,
                        height: TERMS_CHECKBOX_SIZE,
                        marginTop: (TERMS_LINE_HEIGHT - TERMS_CHECKBOX_SIZE) / 2,
                        borderRadius: 6,
                        borderWidth: 1.5,
                        borderColor: termsConfirmed ? colors.teal : colors.textSecondary,
                        backgroundColor: termsConfirmed ? colors.teal : colors.transparent,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {termsConfirmed ? (
                        <Check size={16} strokeWidth={3} color={colors.surfaceBase} />
                      ) : null}
                    </View>
                    <Text
                      style={{
                        color: colors.textPrimary,
                        flex: 1,
                        fontSize: typeScale.body,
                        lineHeight: TERMS_LINE_HEIGHT,
                      }}
                    >
                      I agree to the Terms of Service, including the arbitration clause and
                      class-action waiver, and acknowledge the Privacy Policy.
                    </Text>
                  </Pressable>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
                    {(
                      [
                        ['Read Terms', '/terms'],
                        ['Read Privacy Policy', '/privacy'],
                      ] as const
                    ).map(([label, path]) => (
                      <Pressable
                        key={path}
                        accessibilityRole="link"
                        onPress={() => void openWebContentPage(path)}
                        style={{ minHeight: 44, justifyContent: 'center' }}
                      >
                        <Text
                          style={{
                            color: colors.textPrimary,
                            fontSize: typeScale.body,
                            textDecorationLine: 'underline',
                          }}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable
                    testID="mobile-terms-accept"
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !termsConfirmed }}
                    disabled={!termsConfirmed}
                    onPress={() => {
                      if (!userId || !termsConfirmed) return;
                      const currentTerms = useTermsAcceptanceStore.getState();
                      if (
                        currentTerms.userId === userId &&
                        currentTerms.currentVersion === termsConfirmation?.version
                      ) {
                        void currentTerms.accept(userId);
                      }
                    }}
                    style={{
                      minHeight: 48,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 12,
                      backgroundColor: colors.teal,
                      opacity: termsConfirmed ? 1 : 0.5,
                    }}
                  >
                    <Text style={{ color: colors.surfaceBase, fontWeight: '700' }}>
                      Agree and continue
                    </Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  testID="mobile-terms-retry"
                  accessibilityRole="button"
                  onPress={() => {
                    setTermsConfirmation(null);
                    if (userId) void useTermsAcceptanceStore.getState().verify(userId);
                  }}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <Text style={{ color: colors.teal, fontWeight: '700' }}>Retry</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={handleDismiss}
                style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: colors.textSecondary, fontSize: typeScale.body }}>
                  Continue in Local Mode
                </Text>
              </Pressable>
              {termsStatus === 'error' ? (
                <Pressable
                  testID="mobile-terms-sign-out"
                  accessibilityRole="button"
                  onPress={handleSignOut}
                  style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ color: colors.textSecondary }}>Log out</Text>
                </Pressable>
              ) : null}
            </View>
          </ScrollView>
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.surfaceBase }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 }}>
          <LoadingIndicator testID="cloud-sign-in-completing" size="large" />
          <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>
            {userId ? 'Checking your AGI Cloud access…' : 'Finishing sign-in…'}
          </Text>
          <Pressable
            testID="cloud-sign-in-completing-local"
            accessibilityRole="button"
            onPress={handleDismiss}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ color: colors.teal, fontWeight: '700' }}>Continue in Local Mode</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: colors.surfaceBase }}>
      <View
        testID="cloud-sign-in-header"
        style={{
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <AgiMark size={32} />
          <Text
            style={{ color: colors.textPrimary, fontSize: typeScale.callout, fontWeight: '700' }}
          >
            AGI Cloud
          </Text>
        </View>
        <Pressable
          testID="cloud-sign-in-dismiss"
          accessibilityRole="button"
          accessibilityLabel={addingAccount ? 'Close add account' : 'Close Cloud sign in'}
          accessibilityHint={
            addingAccount
              ? 'Returns to Settings without changing accounts'
              : 'Returns to Local Mode'
          }
          onPress={handleDismiss}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.72 : 1,
          })}
        >
          <X size={20} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
      </View>
      {addingAccount ? (
        <Text
          testID="cloud-add-account-notice"
          style={{
            color: colors.textSecondary,
            fontSize: typeScale.subhead,
            textAlign: 'center',
            paddingHorizontal: 24,
          }}
        >
          Your other accounts stay signed in on this device.
        </Text>
      ) : null}
      {sessionEndedElsewhere || sessionLostHere ? (
        <Text
          testID="cloud-session-ended-notice"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{
            color: colors.textPrimary,
            fontSize: typeScale.subhead,
            textAlign: 'center',
            paddingHorizontal: 24,
          }}
        >
          {t('auth:sessionEnded')}
          {sessionEndedElsewhere
            ? ` ${t('auth:unsentWorkKept', { days: KEPT_UNSENT_WORK_DAYS })}`
            : null}
        </Text>
      ) : null}
      <View style={{ flex: 1 }} testID="cloud-sign-in-screen">
        {authMode === 'signIn' && !nativeSignInFallback ? (
          <MobileSignIn
            addingAccount={addingAccount}
            initialEmail={signInEmail}
            onNativeFallback={() => setNativeSignInFallback(true)}
            onSignUp={(email) => {
              setSignupEmail(email);
              setNativeSignUpFallback(false);
              setAuthMode('signUp');
            }}
          />
        ) : authMode === 'signUp' && !nativeSignUpFallback ? (
          <MobileSignUp
            initialEmail={signupEmail}
            onNativeFallback={() => setNativeSignUpFallback(true)}
            onSignIn={() => {
              setNativeSignInFallback(false);
              setAuthMode('signIn');
            }}
          />
        ) : (
          <View testID="cloud-native-auth-column" style={{ flex: 1, ...contentColumn('form') }}>
            <AuthView key={authMode} mode={authMode} isDismissible={false} />
          </View>
        )}
      </View>
      {(authMode === 'signIn' && nativeSignInFallback) || nativeSignUpFallback ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: colors.textSecondary, fontSize: typeScale.subhead }}>
            {authMode === 'signIn' ? 'New to AGI?' : 'Already have an account?'}
          </Text>
          <Pressable
            testID={`cloud-auth-${authMode === 'signIn' ? 'signUp' : 'signIn'}`}
            accessibilityRole="button"
            onPress={() => {
              setNativeSignUpFallback(false);
              setNativeSignInFallback(false);
              setSignupEmail(undefined);
              setAuthMode(authMode === 'signIn' ? 'signUp' : 'signIn');
            }}
            style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}
          >
            <Text style={{ color: colors.teal, fontSize: typeScale.subhead, fontWeight: '600' }}>
              {authMode === 'signIn' ? 'Create an account' : 'Sign in'}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {authMode === 'signIn' || nativeSignUpFallback ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            paddingBottom: 8,
            paddingHorizontal: 20,
            gap: 12,
          }}
        >
          {(
            [
              ['Terms', '/terms'],
              ['Privacy', '/privacy'],
              ['Data use', '/data-use'],
              ['Acceptable use', '/acceptable-use'],
            ] as const
          ).map(([label, path]) => (
            <Pressable
              key={path}
              accessibilityRole="link"
              onPress={() => void openWebContentPage(path)}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: typeScale.caption,
                  textDecorationLine: 'underline',
                }}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
