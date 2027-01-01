import { useState, useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ACCOUNT_AGE_REQUIRED_MESSAGE, ACCOUNT_AGE_REQUIREMENT_NOTICE } from '@agiworkforce/types';
import {
  EntryBody,
  EntryButton,
  EntryCard,
  EntryError,
  EntryField,
  EntryFieldGroup,
  EntryHeading,
  EntryNote,
  EntryPage,
} from '@/src/ui/entry';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { useAuthStore } from '@/src/features/auth/store';
import { ageDigits } from '@/src/features/auth/services/ageDigits';
import {
  AGE_GATE_SESSION_RESTORE_MAX_MS,
  confirmAgeGate,
  getAgeThreshold,
  isAgeGateConfirmed,
  isMinorMode,
} from '@/src/features/auth/services/ageGate';
import { logOutOrReport } from '@/src/features/accounts/confirmSignOut';
import { hasCloudAccountOwner } from '@/src/features/auth/services/cloudAccountSession';
import { assureAgeWithOs } from '@/src/features/age-assurance';
import { AgeRefused } from '@/src/features/auth/components/AgeRefused';
import {
  useAccountAgeConfirmed,
  useAdultEligibilityStore,
} from '@/src/features/auth/store/adultEligibilityStore';
import {
  AGE_GATE_PATH,
  CLOUD_SIGN_IN_RETURN_PATH,
  ONBOARDING_PATH,
} from '@/src/features/auth/services/rootRouting';
import {
  clearPostAuthIntent,
  peekPostAuthIntent,
  POST_AUTH_INTENT_PARAM,
} from '@/src/features/auth/services/postAuthIntent';
import { numberKeyboard } from '@/src/shared/utils/numberKeyboard';

const RETURN_PATHS = [CLOUD_SIGN_IN_RETURN_PATH] as const;
type ReturnPath = (typeof RETURN_PATHS)[number];

export function resolveReturnPath(raw: string | undefined): ReturnPath | null {
  return RETURN_PATHS.find((path) => path === raw) ?? null;
}

export default function AgeGateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ returnTo?: string }>();
  const [ageText, setAgeText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(isMinorMode);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const isClerkLoaded = useAuthStore((s) => s.isClerkLoaded);
  const userId = useAuthStore((s) => s.clerkUserId);
  const accountAgeConfirmed = useAccountAgeConfirmed(userId);
  const signOutAllAccounts = useAuthStore((s) => s.signOutAllAccounts);

  const threshold = getAgeThreshold();
  const canContinue = ageText.trim().length > 0;
  const returnTo = resolveReturnPath(params.returnTo);
  const accountCoversGate = FEATURES.auth && accountAgeConfirmed && isAgeGateConfirmed(true);
  const [restoreWindowOpen, setRestoreWindowOpen] = useState(true);
  const [mayHaveRestorableAccount] = useState(hasCloudAccountOwner);
  const restoringSession =
    FEATURES.auth &&
    !isClerkLoaded &&
    !isAgeGateConfirmed() &&
    mayHaveRestorableAccount &&
    restoreWindowOpen;

  useEffect(() => {
    if (!restoringSession) return;
    const timer = setTimeout(() => setRestoreWindowOpen(false), AGE_GATE_SESSION_RESTORE_MAX_MS);
    return () => clearTimeout(timer);
  }, [restoringSession]);

  const handleComplete = useCallback(() => {
    if (returnTo === CLOUD_SIGN_IN_RETURN_PATH) {
      const intent = peekPostAuthIntent();
      router.replace(
        intent
          ? { pathname: CLOUD_SIGN_IN_RETURN_PATH, params: { [POST_AUTH_INTENT_PARAM]: intent } }
          : CLOUD_SIGN_IN_RETURN_PATH,
      );
      return;
    }
    router.replace(accountCoversGate ? '/' : ONBOARDING_PATH);
  }, [accountCoversGate, returnTo, router]);

  const osCheckStarted = useRef(false);
  useEffect(() => {
    if (refused || restoringSession) return;
    if (accountCoversGate) {
      handleComplete();
      return;
    }
    if (osCheckStarted.current) return;
    osCheckStarted.current = true;
    void assureAgeWithOs().then((record) => {
      if (!record) return;
      if (record.isMinor) {
        setRefused(true);
        return;
      }
      void useAdultEligibilityStore.getState().reportDeviceGateAnswer(null);
      handleComplete();
    });
  }, [accountCoversGate, handleComplete, refused, restoringSession]);

  const handleContinue = (typed: string) => {
    if (!typed.trim()) {
      setError(ACCOUNT_AGE_REQUIRED_MESSAGE);
      return;
    }
    const parsed = parseInt(typed, 10);
    if (isNaN(parsed) || parsed < 1 || parsed > 120) {
      setError('Please enter a valid age.');
      return;
    }
    setError(null);
    const record = confirmAgeGate(parsed);
    if (record.isMinor) {
      setRefused(true);
      return;
    }
    void useAdultEligibilityStore.getState().reportDeviceGateAnswer(parsed);
    handleComplete();
  };

  const handleSignOut = useCallback(async () => {
    await logOutOrReport(signOutAllAccounts());
    clearPostAuthIntent();
    router.replace(AGE_GATE_PATH);
  }, [router, signOutAllAccounts]);

  const handleDeviceDataErased = useCallback(() => {
    setAgeText('');
    setError(null);
    setRefused(false);
    router.replace(AGE_GATE_PATH);
  }, [router]);

  if (refused) {
    return (
      <AgeRefused
        scope="device"
        threshold={threshold}
        signedIn={isClerkSignedIn}
        onSignOut={() => void handleSignOut()}
        onDeviceDataErased={handleDeviceDataErased}
      />
    );
  }

  if (accountCoversGate || restoringSession) {
    return (
      <EntryPage>
        <View style={styles.waiting}>
          <LoadingIndicator size="large" />
        </View>
      </EntryPage>
    );
  }

  return (
    <EntryPage testID="age-gate-root">
      <EntryCard>
        <EntryHeading testID="age-gate-title">Welcome to AGI</EntryHeading>
        <EntryBody testID="age-gate-subtitle" style={styles.lead}>
          {ACCOUNT_AGE_REQUIREMENT_NOTICE}
        </EntryBody>
        <EntryFieldGroup>
          <View style={styles.field}>
            <EntryField
              label="Your age"
              testID="age-gate-input"
              value={ageText}
              onChangeText={(text) => {
                setAgeText(ageDigits(text));
                setError(null);
              }}
              keyboardType={numberKeyboard('number-pad')}
              maxLength={3}
              returnKeyType="done"
              onSubmitText={(text) => handleContinue(ageDigits(text))}
              accessibilityLabel="Enter your age in years"
              invalid={error !== null}
            />
            {error ? <EntryError testID="age-gate-error">{error}</EntryError> : null}
          </View>
          <EntryButton
            testID="age-gate-continue-btn"
            label="Continue"
            unready={!canContinue}
            onPress={() => handleContinue(ageText)}
            style={styles.action}
          />
        </EntryFieldGroup>
        <EntryNote testID="age-gate-policy-note" style={styles.note}>
          AGI saves only whether you’re old enough, not your age.
        </EntryNote>
      </EntryCard>
    </EntryPage>
  );
}

const styles = StyleSheet.create({
  lead: { marginTop: 8 },
  field: { marginTop: 24 },
  action: { marginTop: 20 },
  note: { marginTop: 14 },
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
