import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@clerk/expo';
import { AuthView } from '@clerk/expo/native-components';
import { Check } from 'lucide-react-native';
import { useHardwareBack } from '@/src/shared/hooks/useHardwareBackDismiss';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { CLERK_NATIVE_AUTH_OPTIONS } from '@/src/integrations/clerk';
import {
  EntryAgreement,
  EntryBody,
  EntryButton,
  EntryCard,
  EntryError,
  EntryFrame,
  EntryHeading,
  EntryLinkButton,
  EntryPage,
  PRIVACY_POLICY_PATH,
  TERMS_OF_USE_PATH,
  entryType,
  useEntryColors,
} from '@/src/ui/entry';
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
  const colors = useEntryColors();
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
  const [agreementMissing, setAgreementMissing] = useState(false);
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
  const showsServiceForm = authMode === 'signUp' ? nativeSignUpFallback : nativeSignInFallback;
  const leaveServiceForm = () => {
    // Sign-up starts by itself with a handed-over email, so coming back must not hand it over again.
    setSignupEmail(undefined);
    setNativeSignUpFallback(false);
    setNativeSignInFallback(false);
  };
  useHardwareBack(FEATURES.auth, () => {
    if (showsServiceForm) leaveServiceForm();
    else if (authMode === 'signUp') setAuthMode('signIn');
    else handleDismiss();
  });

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
      const reviewing = termsStatus === 'required';
      return (
        <EntryPage>
          <EntryCard scrollTestID="mobile-terms-review">
            <EntryHeading>
              {reviewing ? 'Review the Terms for AGI Cloud' : 'AGI Cloud sign-in could not finish'}
            </EntryHeading>
            <EntryBody style={styles.lead}>
              {reviewing ? `Version dated ${termsVersion}. We record your agreement.` : termsError}
            </EntryBody>
            {reviewing && termsError ? (
              <EntryError testID="mobile-terms-changed">{termsError}</EntryError>
            ) : null}
            {reviewing ? (
              <>
                <PressableBox
                  testID="mobile-terms-checkbox"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: termsConfirmed }}
                  onPress={() => {
                    if (!userId || !termsVersion) return;
                    setAgreementMissing(false);
                    setTermsConfirmation(termsConfirmed ? null : { userId, version: termsVersion });
                  }}
                  style={styles.termsRow}
                >
                  <View
                    testID="mobile-terms-checkbox-box"
                    style={[
                      styles.termsBox,
                      {
                        borderColor: termsConfirmed ? colors.blue : colors.control,
                        backgroundColor: termsConfirmed ? colors.blue : colors.card,
                      },
                    ]}
                  >
                    {termsConfirmed ? (
                      <Check size={16} strokeWidth={3} color={colors.onBlue} />
                    ) : null}
                  </View>
                  <EntryBody style={[styles.termsText, { color: colors.ink }]}>
                    I agree to the Terms of Service, including the arbitration clause and
                    class-action waiver, and acknowledge the Privacy Policy.
                  </EntryBody>
                </PressableBox>
                <View style={styles.termsLinks}>
                  <EntryLinkButton
                    label="Read Terms"
                    accessibilityRole="link"
                    onPress={() => void openWebContentPage(TERMS_OF_USE_PATH)}
                  />
                  <EntryLinkButton
                    label="Read Privacy Policy"
                    accessibilityRole="link"
                    onPress={() => void openWebContentPage(PRIVACY_POLICY_PATH)}
                  />
                </View>
                {agreementMissing && !termsConfirmed ? (
                  <EntryError testID="mobile-terms-agreement-missing">
                    Tick the box above to agree.
                  </EntryError>
                ) : null}
                <EntryButton
                  testID="mobile-terms-accept"
                  label="Agree and continue"
                  unready={!termsConfirmed}
                  onPress={() => {
                    if (!userId) return;
                    if (!termsConfirmed) {
                      setAgreementMissing(true);
                      return;
                    }
                    const currentTerms = useTermsAcceptanceStore.getState();
                    if (
                      currentTerms.userId === userId &&
                      currentTerms.currentVersion === termsConfirmation?.version
                    ) {
                      void currentTerms.accept(userId);
                    }
                  }}
                  style={styles.termsAction}
                />
              </>
            ) : (
              <EntryButton
                testID="mobile-terms-retry"
                label="Try again"
                onPress={() => {
                  setTermsConfirmation(null);
                  if (userId) void useTermsAcceptanceStore.getState().verify(userId);
                }}
                style={styles.termsAction}
              />
            )}
            <EntryLinkButton
              label="Continue in Local Mode"
              onPress={handleDismiss}
              style={styles.aside}
            />
            {termsStatus === 'error' ? (
              <EntryLinkButton
                testID="mobile-terms-sign-out"
                label="Log out"
                onPress={handleSignOut}
              />
            ) : null}
          </EntryCard>
        </EntryPage>
      );
    }
    return (
      <EntryPage>
        <View style={styles.checking}>
          <LoadingIndicator testID="cloud-sign-in-completing" size="large" />
          <EntryBody>{userId ? 'Checking your AGI Cloud access…' : 'Finishing sign-in…'}</EntryBody>
          <EntryLinkButton
            testID="cloud-sign-in-completing-local"
            label="Continue in Local Mode"
            onPress={handleDismiss}
          />
        </View>
      </EntryPage>
    );
  }

  const sessionEnded = sessionEndedElsewhere || sessionLostHere;
  const notice =
    addingAccount || sessionEnded ? (
      <View style={styles.notice}>
        {addingAccount ? (
          <EntryBody testID="cloud-add-account-notice">
            Your other accounts stay signed in on this device.
          </EntryBody>
        ) : null}
        {sessionEnded ? (
          <EntryBody
            testID="cloud-session-ended-notice"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{ color: colors.ink }}
          >
            {t('auth:sessionEnded')}
            {sessionEndedElsewhere
              ? ` ${t('auth:unsentWorkKept', { days: KEPT_UNSENT_WORK_DAYS })}`
              : null}
          </EntryBody>
        ) : null}
      </View>
    ) : null;

  return (
    <EntryPage
      headerTestID="cloud-sign-in-header"
      back={
        showsServiceForm
          ? { testID: 'cloud-native-auth-back', label: 'Back', onPress: leaveServiceForm }
          : undefined
      }
      close={{
        testID: 'cloud-sign-in-dismiss',
        label: addingAccount ? 'Close add account' : 'Close Cloud sign in',
        hint: addingAccount
          ? 'Returns to Settings without changing accounts'
          : 'Returns to Local Mode',
        onPress: handleDismiss,
      }}
    >
      <View style={styles.fill} testID="cloud-sign-in-screen">
        {authMode === 'signIn' && !showsServiceForm ? (
          <MobileSignIn
            addingAccount={addingAccount}
            initialEmail={signInEmail}
            notice={notice}
            onNativeFallback={() => setNativeSignInFallback(true)}
            onSignUp={(email) => {
              setSignupEmail(email);
              setNativeSignUpFallback(false);
              setAuthMode('signUp');
            }}
          />
        ) : authMode === 'signUp' && !showsServiceForm ? (
          <MobileSignUp
            initialEmail={signupEmail}
            notice={notice}
            onNativeFallback={() => setNativeSignUpFallback(true)}
            onSignIn={() => {
              setNativeSignInFallback(false);
              setAuthMode('signIn');
            }}
          />
        ) : (
          <>
            {notice}
            <EntryFrame
              testID="cloud-native-auth-column"
              foot={
                <>
                  <EntryLinkButton
                    testID={`cloud-auth-${authMode === 'signIn' ? 'signUp' : 'signIn'}`}
                    lead={authMode === 'signIn' ? 'New to AGI?' : 'Already have an account?'}
                    label={authMode === 'signIn' ? 'Create an account' : 'Log in'}
                    onPress={() => {
                      leaveServiceForm();
                      setAuthMode(authMode === 'signIn' ? 'signUp' : 'signIn');
                    }}
                  />
                  <EntryAgreement linkTestID="cloud-native-auth" />
                </>
              }
            >
              <AuthView key={authMode} mode={authMode} isDismissible={false} />
            </EntryFrame>
          </>
        )}
      </View>
    </EntryPage>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lead: { marginTop: 8 },
  notice: { ...contentColumn('form'), gap: 8, paddingHorizontal: 20, paddingBottom: 16 },
  checking: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 },
  // The checkbox sits on the first line of the agreement, however many lines it wraps to.
  termsRow: {
    marginTop: 24,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  termsBox: {
    width: TERMS_CHECKBOX_SIZE,
    height: TERMS_CHECKBOX_SIZE,
    marginTop: (entryType.body.lineHeight - TERMS_CHECKBOX_SIZE) / 2,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsText: { flex: 1 },
  termsLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, marginTop: 8 },
  termsAction: { marginTop: 16 },
  aside: { marginTop: 12 },
});
